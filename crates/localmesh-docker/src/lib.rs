use serde::{Deserialize, Serialize};

/// Known local container daemon socket/pipe endpoints across macOS, Linux, and Windows.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct RuntimeEndpoint {
    pub runtime: &'static str,
    pub uri: &'static str,
}

pub fn candidate_runtime_endpoints() -> Vec<RuntimeEndpoint> {
    vec![
        RuntimeEndpoint {
            runtime: "Docker Desktop (Unix)",
            uri: "/var/run/docker.sock",
        },
        RuntimeEndpoint {
            runtime: "OrbStack (macOS)",
            uri: "~/.orbstack/run/docker.sock",
        },
        RuntimeEndpoint {
            runtime: "Colima (macOS)",
            uri: "~/.colima/default/docker.sock",
        },
        RuntimeEndpoint {
            runtime: "Docker Desktop (Windows)",
            uri: "//./pipe/docker_engine",
        },
    ]
}

/// Service port mapping used to emit a non-invasive Compose override file.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct OverrideRouteSpec {
    pub service_name: String,
    pub alias_port: u16,
    pub listen_port: u16,
}

/// Generate a non-invasive `compose.localmesh.override.yml` snippet routing selected
/// service network aliases through the LocalMesh sidecar without editing app code.
pub fn generate_compose_override(network_name: &str, routes: &[OverrideRouteSpec]) -> String {
    let mut out = String::from("services:\n  localmesh-proxy:\n    image: ghcr.io/localmesh/sidecar:latest\n    networks:\n");
    out.push_str(&format!("      {network_name}:\n        aliases:\n"));
    for r in routes {
        out.push_str(&format!("          - {}-mesh\n", r.service_name));
    }
    out.push_str("    ports:\n");
    for r in routes {
        out.push_str(&format!("      - \"{}:{}\"\n", r.listen_port, r.alias_port));
    }
    out
}
