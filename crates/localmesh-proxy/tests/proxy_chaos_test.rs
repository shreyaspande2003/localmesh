use std::time::Instant;

use localmesh_core::{ChaosConfig, ProtocolKind, ProxyRouteConfig};
use localmesh_proxy::ProxyManager;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::mpsc;

#[tokio::test]
async fn forwards_traffic_and_injects_chaos_latency_and_sever() {
    // 1. Spawn mock HTTP/1.1 upstream
    let upstream = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let upstream_addr = upstream.local_addr().unwrap();
    tokio::spawn(async move {
        while let Ok((mut sock, _)) = upstream.accept().await {
            tokio::spawn(async move {
                let mut buf = [0u8; 1024];
                if let Ok(n) = sock.read(&mut buf).await {
                    if n > 0 {
                        let _ = sock
                            .write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\nok")
                            .await;
                    }
                }
            });
        }
    });

    // 2. Start LocalMesh proxy route
    let (tx, mut rx) = mpsc::channel(64);
    let mut manager = ProxyManager::new(tx);
    let proxy_addr = manager
        .start_route(ProxyRouteConfig {
            id: "api->echo".into(),
            source_label: "api".into(),
            target_label: "echo".into(),
            listen_addr: "127.0.0.1:0".into(),
            upstream_addr: upstream_addr.to_string(),
            protocol: ProtocolKind::Http1,
            chaos: ChaosConfig::default(),
        })
        .await
        .unwrap();

    // 3. Verify normal forwarding and live HTTP/1.1 dissection
    let mut client = TcpStream::connect(proxy_addr).await.unwrap();
    client
        .write_all(b"GET /health HTTP/1.1\r\n\r\n")
        .await
        .unwrap();
    let mut resp = [0u8; 64];
    let n = client.read(&mut resp).await.unwrap();
    assert_eq!(
        &resp[..n],
        b"HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\nok"
    );
    drop(client);

    let ev = rx.recv().await.expect("expected wire telemetry event");
    assert_eq!(ev.edge_id, "api->echo");
    assert_eq!(ev.summary, "GET /health HTTP/1.1 -> 200");

    // 4. Enable +120ms latency chaos and confirm measurable delay
    manager
        .update_chaos(
            "api->echo",
            ChaosConfig {
                enabled: true,
                latency_ms: 120,
                ..ChaosConfig::default()
            },
        )
        .await
        .unwrap();

    let t0 = Instant::now();
    let mut client2 = TcpStream::connect(proxy_addr).await.unwrap();
    client2.write_all(b"ping").await.unwrap();
    let mut resp2 = [0u8; 16];
    let _ = client2.read(&mut resp2).await.unwrap();
    assert!(t0.elapsed().as_millis() >= 100);
    drop(client2);

    // 5. Enable sever_connection and verify immediate EOF/reset
    manager
        .update_chaos(
            "api->echo",
            ChaosConfig {
                enabled: true,
                sever_connection: true,
                ..ChaosConfig::default()
            },
        )
        .await
        .unwrap();

    let mut client3 = TcpStream::connect(proxy_addr).await.unwrap();
    let mut buf3 = [0u8; 16];
    let res = client3.read(&mut buf3).await;
    assert!(res.is_err() || res.unwrap() == 0);
}
