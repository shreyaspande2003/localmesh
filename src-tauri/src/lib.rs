use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Arc;
use std::time::{SystemTime, UNIX_EPOCH};

use localmesh_core::{
    ChaosConfig, LicenseStatus, LicenseStore, NodeSnapshot, ProtocolKind, ProxyRouteConfig,
    TelemetryBuffer, TopologySnapshot,
};
use localmesh_docker::{
    candidate_runtime_endpoints, generate_compose_override, parse_compose_services,
    write_compose_override, DiscoveredComposeService, OverrideRouteSpec, RuntimeEndpoint,
};
use localmesh_proxy::ProxyManager;
use serde::{Deserialize, Serialize};
use tauri::{Manager, State};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::{mpsc, Mutex};

struct AppState {
    proxy: Arc<Mutex<ProxyManager>>,
    telemetry: Arc<Mutex<TelemetryBuffer>>,
    license: Arc<LicenseStore>,
}

#[derive(Serialize)]
struct DodoActivateReq<'a> {
    license_key: &'a str,
    name: &'a str,
}

#[derive(Deserialize)]
struct DodoActivateResp {
    id: Option<String>,
    instance_id: Option<String>,
}

#[tauri::command]
async fn list_routes(state: State<'_, AppState>) -> Result<Vec<ProxyRouteConfig>, String> {
    let proxy = state.proxy.lock().await;
    Ok(proxy.list_routes())
}

#[tauri::command]
async fn add_route(state: State<'_, AppState>, route: ProxyRouteConfig) -> Result<String, String> {
    let mut proxy = state.proxy.lock().await;
    let bound = proxy.start_route(route).await.map_err(|e| e.to_string())?;
    Ok(bound.to_string())
}

#[tauri::command]
async fn remove_route(state: State<'_, AppState>, route_id: String) -> Result<(), String> {
    let mut proxy = state.proxy.lock().await;
    proxy.stop_route(&route_id).await.map_err(|e| e.to_string())
}

#[tauri::command]
async fn update_chaos(
    state: State<'_, AppState>,
    route_id: String,
    chaos: ChaosConfig,
) -> Result<(), String> {
    let mut proxy = state.proxy.lock().await;
    proxy
        .update_chaos(&route_id, chaos)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn get_snapshot(state: State<'_, AppState>) -> Result<TopologySnapshot, String> {
    let routes = {
        let proxy = state.proxy.lock().await;
        proxy.list_routes()
    };

    let now_ms = now_unix_ms();
    let telemetry = state.telemetry.lock().await;
    let edges = telemetry.compute_edge_snapshots(&routes, now_ms, 10_000);
    let recent_events = telemetry.recent(250);

    let mut nodes_map: HashMap<String, NodeSnapshot> = HashMap::new();
    for route in &routes {
        nodes_map
            .entry(route.source_label.clone())
            .or_insert_with(|| NodeSnapshot {
                id: route.source_label.clone(),
                label: route.source_label.clone(),
                protocol: route.protocol,
                addr: route.listen_addr.clone(),
            });
        nodes_map
            .entry(route.target_label.clone())
            .or_insert_with(|| NodeSnapshot {
                id: route.target_label.clone(),
                label: route.target_label.clone(),
                protocol: route.protocol,
                addr: route.upstream_addr.clone(),
            });
    }

    Ok(TopologySnapshot {
        nodes: nodes_map.into_values().collect(),
        edges,
        recent_events,
    })
}

#[tauri::command]
fn list_runtime_endpoints() -> Vec<RuntimeEndpoint> {
    candidate_runtime_endpoints()
}

#[tauri::command]
fn inspect_compose_yaml(yaml: String) -> Vec<DiscoveredComposeService> {
    parse_compose_services(&yaml)
}

#[tauri::command]
fn preview_compose_override(network_name: String, routes: Vec<OverrideRouteSpec>) -> String {
    generate_compose_override(&network_name, &routes)
}

#[tauri::command]
fn save_compose_override(
    project_dir: String,
    network_name: String,
    routes: Vec<OverrideRouteSpec>,
) -> Result<String, String> {
    let path = write_compose_override(&PathBuf::from(project_dir), &network_name, &routes)
        .map_err(|e| e.to_string())?;
    Ok(path.to_string_lossy().into_owned())
}

#[tauri::command]
fn get_license_status(state: State<'_, AppState>) -> LicenseStatus {
    state.license.load_status()
}

#[tauri::command]
async fn activate_license(
    state: State<'_, AppState>,
    license_key: String,
) -> Result<LicenseStatus, String> {
    let trimmed = license_key.trim();
    if trimmed.is_empty() {
        return Err("License key cannot be empty".into());
    }

    let client = reqwest::Client::new();
    let resp = client
        .post("https://live.dodopayments.com/licenses/activate")
        .json(&DodoActivateReq {
            license_key: trimmed,
            name: state.license.device_id(),
        })
        .send()
        .await
        .map_err(|e| format!("Network error contacting Dodo Payments: {e}"))?;

    if !resp.status().is_success() {
        let code = resp.status();
        let body = resp.text().await.unwrap_or_default();
        return Err(format!("Activation failed ({code}): {body}"));
    }

    let parsed = resp
        .json::<DodoActivateResp>()
        .await
        .map_err(|e| format!("Invalid activation response: {e}"))?;
    let instance_id = parsed
        .instance_id
        .or(parsed.id)
        .unwrap_or_else(|| "dodo-active".to_string());

    state
        .license
        .save_pro(trimmed, &instance_id, now_unix_ms())
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn deactivate_license(state: State<'_, AppState>) -> Result<LicenseStatus, String> {
    state.license.clear().map_err(|e| e.to_string())
}

/// Spawns a local in-process HTTP + Redis sandbox routed through the real Tokio proxy
/// so Live Proxy mode can be tested end-to-end without Docker installed.
#[tauri::command]
async fn start_local_sandbox(state: State<'_, AppState>) -> Result<Vec<String>, String> {
    // 1. Spawn mock HTTP/1.1 API upstream
    let http_up = TcpListener::bind("127.0.0.1:0")
        .await
        .map_err(|e| e.to_string())?;
    let http_up_addr = http_up.local_addr().map_err(|e| e.to_string())?;
    tokio::spawn(async move {
        while let Ok((mut sock, _)) = http_up.accept().await {
            tokio::spawn(async move {
                let mut buf = [0u8; 2048];
                while let Ok(n) = sock.read(&mut buf).await {
                    if n == 0 {
                        break;
                    }
                    let _ = sock
                        .write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 11\r\n\r\n{\"ok\":true}")
                        .await;
                }
            });
        }
    });

    // 2. Spawn mock Redis RESP upstream
    let redis_up = TcpListener::bind("127.0.0.1:0")
        .await
        .map_err(|e| e.to_string())?;
    let redis_up_addr = redis_up.local_addr().map_err(|e| e.to_string())?;
    tokio::spawn(async move {
        while let Ok((mut sock, _)) = redis_up.accept().await {
            tokio::spawn(async move {
                let mut buf = [0u8; 1024];
                while let Ok(n) = sock.read(&mut buf).await {
                    if n == 0 {
                        break;
                    }
                    let _ = sock.write_all(b"+PONG\r\n").await;
                }
            });
        }
    });

    let mut proxy = state.proxy.lock().await;
    let mut started_routes = Vec::new();

    if proxy.bound_addr("local-web->sandbox-api").is_none() {
        let addr = proxy
            .start_route(ProxyRouteConfig {
                id: "local-web->sandbox-api".into(),
                source_label: "local-web".into(),
                target_label: "sandbox-api".into(),
                listen_addr: "127.0.0.1:0".into(),
                upstream_addr: http_up_addr.to_string(),
                protocol: ProtocolKind::Http1,
                chaos: ChaosConfig::default(),
            })
            .await
            .map_err(|e| e.to_string())?;
        started_routes.push(addr.to_string());
    }

    if proxy.bound_addr("sandbox-api->sandbox-redis").is_none() {
        let addr = proxy
            .start_route(ProxyRouteConfig {
                id: "sandbox-api->sandbox-redis".into(),
                source_label: "sandbox-api".into(),
                target_label: "sandbox-redis".into(),
                listen_addr: "127.0.0.1:0".into(),
                upstream_addr: redis_up_addr.to_string(),
                protocol: ProtocolKind::Redis,
                chaos: ChaosConfig::default(),
            })
            .await
            .map_err(|e| e.to_string())?;
        started_routes.push(addr.to_string());
    }

    // Fire periodic background probe traffic through the real proxy listeners
    if let Some(http_proxy) = proxy.bound_addr("local-web->sandbox-api") {
        let redis_proxy = proxy.bound_addr("sandbox-api->sandbox-redis");
        tokio::spawn(async move {
            for _ in 0..40 {
                if let Ok(mut s) = TcpStream::connect(http_proxy).await {
                    let _ = s
                        .write_all(b"GET /api/orders HTTP/1.1\r\nHost: localhost\r\n\r\n")
                        .await;
                    let mut tmp = [0u8; 256];
                    let _ = s.read(&mut tmp).await;
                }
                if let Some(r_addr) = redis_proxy {
                    if let Ok(mut s) = TcpStream::connect(r_addr).await {
                        let _ = s.write_all(b"*1\r\n$4\r\nPING\r\n").await;
                        let mut tmp = [0u8; 64];
                        let _ = s.read(&mut tmp).await;
                    }
                }
                tokio::time::sleep(std::time::Duration::from_millis(650)).await;
            }
        });
    }

    Ok(started_routes)
}

fn now_unix_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let (tx, mut rx) = mpsc::channel(2048);
    let telemetry = Arc::new(Mutex::new(TelemetryBuffer::default()));
    let telemetry_sink = Arc::clone(&telemetry);
    let proxy = Arc::new(Mutex::new(ProxyManager::new(tx)));

    tauri::Builder::default()
        .setup(move |app| {
            let app_dir = app
                .path()
                .app_data_dir()
                .unwrap_or_else(|_| std::env::temp_dir().join("localmesh"));
            let host_name = std::env::var("COMPUTERNAME")
                .or_else(|_| std::env::var("HOSTNAME"))
                .unwrap_or_else(|_| "local-workstation".to_string());
            let license = Arc::new(LicenseStore::new(app_dir, host_name));

            app.manage(AppState {
                proxy,
                telemetry,
                license,
            });

            tauri::async_runtime::spawn(async move {
                while let Some(event) = rx.recv().await {
                    let mut buf = telemetry_sink.lock().await;
                    buf.push(event);
                }
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            list_routes,
            add_route,
            remove_route,
            update_chaos,
            get_snapshot,
            list_runtime_endpoints,
            inspect_compose_yaml,
            preview_compose_override,
            save_compose_override,
            get_license_status,
            activate_license,
            deactivate_license,
            start_local_sandbox
        ])
        .run(tauri::generate_context!())
        .expect("error while running LocalMesh Tauri application");
}
