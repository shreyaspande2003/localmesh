use std::path::Path;

use serde::{Deserialize, Serialize};

/// Known local container daemon socket/pipe endpoints across macOS, Linux, and Windows.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct RuntimeEndpoint {
    pub runtime: &'static str,
    pub uri: &'static str,
    pub detected: bool,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct DiscoveredComposeService {
    pub name: String,
    pub ports: Vec<String>,
    pub inferred_protocol: &'static str,
}

pub fn candidate_runtime_endpoints() -> Vec<RuntimeEndpoint> {
    let home = std::env::var("HOME")
        .or_else(|_| std::env::var("USERPROFILE"))
        .unwrap_or_default();

    let raw = [
        ("Docker Desktop (Unix)", "/var/run/docker.sock"),
        ("OrbStack (macOS)", "~/.orbstack/run/docker.sock"),
        ("Colima (macOS)", "~/.colima/default/docker.sock"),
        ("Docker Desktop (Windows)", "//./pipe/docker_engine"),
    ];

    raw.into_iter()
        .map(|(runtime, uri)| {
            let expanded = if let Some(rest) = uri.strip_prefix("~/") {
                format!("{home}/{rest}")
            } else {
                uri.to_string()
            };
            let detected = Path::new(&expanded).exists();
            RuntimeEndpoint {
                runtime,
                uri,
                detected,
            }
        })
        .collect()
}

/// Lightweight parser extracting top-level `services:` names and `ports:` mappings
/// from a `compose.yaml` / `docker-compose.yml` file without external YAML deps.
pub fn parse_compose_services(yaml: &str) -> Vec<DiscoveredComposeService> {
    let mut services = Vec::new();
    let mut in_services = false;
    let mut current_name: Option<String> = None;
    let mut current_ports: Vec<String> = Vec::new();
    let mut in_ports = false;

    for raw_line in yaml.lines() {
        let trimmed_end = raw_line.trim_end();
        let trimmed = trimmed_end.trim();
        if trimmed.is_empty() || trimmed.starts_with('#') {
            continue;
        }

        let indent = raw_line.len() - raw_line.trim_start().len();

        if indent == 0 {
            if let Some(name) = current_name.take() {
                services.push(build_service(name, std::mem::take(&mut current_ports)));
            }
            in_services = trimmed.starts_with("services:");
            in_ports = false;
            continue;
        }

        if !in_services {
            continue;
        }

        if indent == 2 && trimmed.ends_with(':') {
            if let Some(name) = current_name.take() {
                services.push(build_service(name, std::mem::take(&mut current_ports)));
            }
            current_name = Some(trimmed.trim_end_matches(':').to_string());
            in_ports = false;
            continue;
        }

        if indent == 4 && trimmed.starts_with("ports:") {
            in_ports = true;
            continue;
        }

        if indent <= 4 && !trimmed.starts_with('-') {
            in_ports = false;
        }

        if in_ports && trimmed.starts_with('-') {
            let port_spec = trimmed
                .trim_start_matches('-')
                .trim()
                .trim_matches('"')
                .trim_matches('\'')
                .to_string();
            if !port_spec.is_empty() {
                current_ports.push(port_spec);
            }
        }
    }

    if let Some(name) = current_name.take() {
        services.push(build_service(name, current_ports));
    }

    services
}

fn build_service(name: String, ports: Vec<String>) -> DiscoveredComposeService {
    let lower = name.to_lowercase();
    let inferred_protocol = if lower.contains("postgres") || lower == "pg" || lower.contains("db") {
        "postgres"
    } else if lower.contains("redis") || lower.contains("cache") {
        "redis"
    } else {
        "http1"
    };
    DiscoveredComposeService {
        name,
        ports,
        inferred_protocol,
    }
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

pub fn write_compose_override(
    project_dir: &Path,
    network_name: &str,
    routes: &[OverrideRouteSpec],
) -> std::io::Result<std::path::PathBuf> {
    let content = generate_compose_override(network_name, routes);
    let dest = project_dir.join("compose.localmesh.override.yml");
    std::fs::write(&dest, content)?;
    Ok(dest)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_compose_services_and_ports() {
        let yaml = r#"
services:
  api:
    image: node:22-alpine
    ports:
      - "8080:8080"
  postgres:
    image: postgres:17-alpine
    ports:
      - "5432:5432"
  redis:
    image: redis:7-alpine
    ports:
      - "6379:6379"
"#;
        let parsed = parse_compose_services(yaml);
        assert_eq!(parsed.len(), 3);
        assert_eq!(parsed[0].name, "api");
        assert_eq!(parsed[0].inferred_protocol, "http1");
        assert_eq!(parsed[1].name, "postgres");
        assert_eq!(parsed[1].inferred_protocol, "postgres");
        assert_eq!(parsed[2].name, "redis");
        assert_eq!(parsed[2].inferred_protocol, "redis");
    }
}
