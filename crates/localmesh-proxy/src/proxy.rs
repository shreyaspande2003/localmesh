use std::collections::HashMap;
use std::io;
use std::net::SocketAddr;
use std::sync::Arc;
use std::time::{Instant, SystemTime, UNIX_EPOCH};

use localmesh_core::{ChaosConfig, EventStatus, ProtocolKind, ProxyRouteConfig, WireEvent};
use localmesh_dissect::ConnectionDissector;
use thiserror::Error;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::{mpsc, watch, RwLock};
use tokio::task::JoinHandle;

use crate::chaos::{bandwidth_pause, sample_delay, should_drop};

#[derive(Debug, Error)]
pub enum ProxyError {
    #[error("route `{0}` already exists")]
    DuplicateRoute(String),
    #[error("route `{0}` not found")]
    RouteNotFound(String),
    #[error("failed to bind listener on {addr}: {source}")]
    BindFailed { addr: String, source: io::Error },
}

struct RunningRoute {
    config: ProxyRouteConfig,
    chaos: Arc<RwLock<ChaosConfig>>,
    shutdown_tx: watch::Sender<bool>,
    handle: JoinHandle<()>,
    bound_addr: SocketAddr,
}

/// Manages active Tokio TCP proxy listeners and live chaos rules per edge.
pub struct ProxyManager {
    routes: HashMap<String, RunningRoute>,
    telemetry_tx: mpsc::Sender<WireEvent>,
}

impl ProxyManager {
    pub fn new(telemetry_tx: mpsc::Sender<WireEvent>) -> Self {
        Self {
            routes: HashMap::new(),
            telemetry_tx,
        }
    }

    /// Start a new TCP proxy route. Use `:0` in `listen_addr` for ephemeral test ports.
    pub async fn start_route(
        &mut self,
        mut config: ProxyRouteConfig,
    ) -> Result<SocketAddr, ProxyError> {
        if self.routes.contains_key(&config.id) {
            return Err(ProxyError::DuplicateRoute(config.id));
        }

        let listener = TcpListener::bind(&config.listen_addr)
            .await
            .map_err(|source| ProxyError::BindFailed {
                addr: config.listen_addr.clone(),
                source,
            })?;
        let bound_addr = listener
            .local_addr()
            .map_err(|source| ProxyError::BindFailed {
                addr: config.listen_addr.clone(),
                source,
            })?;
        config.listen_addr = bound_addr.to_string();

        let chaos = Arc::new(RwLock::new(config.chaos.clone()));
        let (shutdown_tx, shutdown_rx) = watch::channel(false);

        let route_id = config.id.clone();
        let upstream_addr = config.upstream_addr.clone();
        let protocol = config.protocol;
        let chaos_ref = Arc::clone(&chaos);
        let tx = self.telemetry_tx.clone();

        let handle = tokio::spawn(async move {
            accept_loop(
                listener,
                route_id,
                upstream_addr,
                protocol,
                chaos_ref,
                tx,
                shutdown_rx,
            )
            .await;
        });

        self.routes.insert(
            config.id.clone(),
            RunningRoute {
                config,
                chaos,
                shutdown_tx,
                handle,
                bound_addr,
            },
        );

        Ok(bound_addr)
    }

    pub async fn update_chaos(
        &mut self,
        route_id: &str,
        new_chaos: ChaosConfig,
    ) -> Result<(), ProxyError> {
        let route = self
            .routes
            .get_mut(route_id)
            .ok_or_else(|| ProxyError::RouteNotFound(route_id.to_string()))?;
        route.config.chaos = new_chaos.clone();
        *route.chaos.write().await = new_chaos;
        Ok(())
    }

    pub async fn stop_route(&mut self, route_id: &str) -> Result<(), ProxyError> {
        let route = self
            .routes
            .remove(route_id)
            .ok_or_else(|| ProxyError::RouteNotFound(route_id.to_string()))?;
        let _ = route.shutdown_tx.send(true);
        route.handle.abort();
        Ok(())
    }

    pub fn list_routes(&self) -> Vec<ProxyRouteConfig> {
        self.routes.values().map(|r| r.config.clone()).collect()
    }

    pub fn bound_addr(&self, route_id: &str) -> Option<SocketAddr> {
        self.routes.get(route_id).map(|r| r.bound_addr)
    }
}

async fn accept_loop(
    listener: TcpListener,
    route_id: String,
    upstream_addr: String,
    protocol: ProtocolKind,
    chaos: Arc<RwLock<ChaosConfig>>,
    tx: mpsc::Sender<WireEvent>,
    mut shutdown_rx: watch::Receiver<bool>,
) {
    loop {
        tokio::select! {
            _ = shutdown_rx.changed() => {
                if *shutdown_rx.borrow() {
                    break;
                }
            }
            accepted = listener.accept() => {
                match accepted {
                    Ok((client, _peer)) => {
                        let route_id = route_id.clone();
                        let upstream_addr = upstream_addr.clone();
                        let chaos = Arc::clone(&chaos);
                        let tx = tx.clone();
                        tokio::spawn(async move {
                            let _ = handle_connection(client, &route_id, &upstream_addr, protocol, chaos, tx).await;
                        });
                    }
                    Err(_) => break,
                }
            }
        }
    }
}

async fn handle_connection(
    mut client: TcpStream,
    route_id: &str,
    upstream_addr: &str,
    protocol: ProtocolKind,
    chaos: Arc<RwLock<ChaosConfig>>,
    tx: mpsc::Sender<WireEvent>,
) -> io::Result<()> {
    let started = Instant::now();
    let chaos_snap = chaos.read().await.clone();

    if chaos_snap.enabled && (chaos_snap.sever_connection || should_drop(&chaos_snap)) {
        drop(client);
        let _ = tx.try_send(WireEvent {
            id: 0,
            edge_id: route_id.to_string(),
            protocol,
            timestamp_ms: now_unix_ms(),
            duration_us: started.elapsed().as_micros() as u64,
            summary: "Chaos TCP RST / severed link".to_string(),
            status: EventStatus::Error("Connection severed by LocalMesh chaos".to_string()),
            bytes_in: 0,
            bytes_out: 0,
            request_preview: String::new(),
            response_preview: String::new(),
        });
        return Ok(());
    }

    if let Some(delay) = sample_delay(&chaos_snap) {
        tokio::time::sleep(delay).await;
    }

    let mut upstream = TcpStream::connect(upstream_addr).await?;
    let (mut c_read, mut c_write) = client.split();
    let (mut u_read, mut u_write) = upstream.split();

    let dissector = Arc::new(std::sync::Mutex::new(ConnectionDissector::new(
        route_id.to_string(),
        protocol,
    )));

    let c2u = forward_half(
        &mut c_read,
        &mut u_write,
        &chaos,
        &dissector,
        &tx,
        started,
        true,
    );
    let u2c = forward_half(
        &mut u_read,
        &mut c_write,
        &chaos,
        &dissector,
        &tx,
        started,
        false,
    );

    let (bytes_in, bytes_out) = tokio::join!(c2u, u2c);
    let _ = (bytes_in.unwrap_or(0), bytes_out.unwrap_or(0));

    if let Ok(mutex) = Arc::try_unwrap(dissector) {
        if let Ok(d) = mutex.into_inner() {
            if let Some(ev) =
                d.finalize_summary(started.elapsed().as_micros() as u64, now_unix_ms())
            {
                let _ = tx.try_send(ev);
            }
        }
    }

    Ok(())
}

async fn forward_half<R, W>(
    reader: &mut R,
    writer: &mut W,
    chaos: &Arc<RwLock<ChaosConfig>>,
    dissector: &Arc<std::sync::Mutex<ConnectionDissector>>,
    tx: &mpsc::Sender<WireEvent>,
    started: Instant,
    client_to_upstream: bool,
) -> io::Result<usize>
where
    R: AsyncReadExt + Unpin,
    W: AsyncWriteExt + Unpin,
{
    let mut buf = [0u8; 16 * 1024];
    let mut total = 0usize;

    loop {
        let n = reader.read(&mut buf).await?;
        if n == 0 {
            let _ = writer.shutdown().await;
            break;
        }
        total += n;

        let snap = chaos.read().await.clone();
        if snap.enabled && snap.sever_connection {
            return Err(io::Error::new(
                io::ErrorKind::ConnectionReset,
                "severed mid-stream by LocalMesh chaos",
            ));
        }

        if let Some(delay) = sample_delay(&snap) {
            tokio::time::sleep(delay).await;
        }
        if let Some(pause) = bandwidth_pause(n, &snap) {
            tokio::time::sleep(pause).await;
        }

        let now_us = started.elapsed().as_micros() as u64;
        let now_ms = now_unix_ms();
        let emitted = if let Ok(mut d) = dissector.lock() {
            if client_to_upstream {
                d.tap_client_to_upstream(&buf[..n], now_us, now_ms)
            } else {
                d.tap_upstream_to_client(&buf[..n], now_us, now_ms)
            }
        } else {
            Vec::new()
        };
        for ev in emitted {
            // Non-blocking send: never stall developer traffic if the UI channel lags.
            let _ = tx.try_send(ev);
        }

        writer.write_all(&buf[..n]).await?;
    }

    Ok(total)
}

fn now_unix_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}
