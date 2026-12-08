use std::collections::HashMap;
use std::sync::Arc;
use std::time::{SystemTime, UNIX_EPOCH};

use localmesh_core::{
    ChaosConfig, NodeSnapshot, ProxyRouteConfig, TelemetryBuffer, TopologySnapshot,
};
use localmesh_docker::{
    candidate_runtime_endpoints, generate_compose_override, OverrideRouteSpec, RuntimeEndpoint,
};
use localmesh_proxy::ProxyManager;
use tauri::State;
use tokio::sync::{mpsc, Mutex};

struct AppState {
    proxy: Arc<Mutex<ProxyManager>>,
    telemetry: Arc<Mutex<TelemetryBuffer>>,
}

#[tauri::command]
async fn list_routes(state: State<'_, AppState>) -> Result<Vec<ProxyRouteConfig>, String> {
    let proxy = state.proxy.lock().await;
    Ok(proxy.list_routes())
}

#[tauri::command]
async fn add_route(
    state: State<'_, AppState>,
    route: ProxyRouteConfig,
) -> Result<String, String> {
    let mut proxy = state.proxy.lock().await;
    let bound = proxy
        .start_route(route)
        .await
        .map_err(|e| e.to_string())?;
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

    let now_ms = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);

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
fn preview_compose_override(network_name: String, routes: Vec<OverrideRouteSpec>) -> String {
    generate_compose_override(&network_name, &routes)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let (tx, mut rx) = mpsc::channel(2048);
    let telemetry = Arc::new(Mutex::new(TelemetryBuffer::default()));
    let telemetry_sink = Arc::clone(&telemetry);

    let proxy = Arc::new(Mutex::new(ProxyManager::new(tx)));

    tauri::Builder::default()
        .manage(AppState { proxy, telemetry })
        .setup(move |_| {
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
            preview_compose_override
        ])
        .run(tauri::generate_context!())
        .expect("error while running LocalMesh Tauri application");
}
