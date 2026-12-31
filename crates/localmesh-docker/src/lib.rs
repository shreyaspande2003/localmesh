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

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct DiscoveredLocalPort {
    pub port: u16,
    pub addr: String,
    pub label: String,
    pub inferred_protocol: &'static str,
    pub pid: Option<u32>,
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

pub fn infer_port_service(port: u16) -> (&'static str, &'static str) {
    match port {
        5432 | 5433 => ("postgres", "postgres"),
        6379 | 6380 => ("redis", "redis"),
        3000 | 3001 | 5173 | 5175 => ("web-dev", "http1"),
        8000 | 8080 | 8081 | 4000 | 5000 | 9000 => ("api", "http1"),
        _ => ("local-svc", "http1"),
    }
}

/// Parses `netstat -ano -p tcp` output (Windows) for active listening TCP ports.
pub fn parse_windows_netstat(output: &str) -> Vec<DiscoveredLocalPort> {
    let mut seen = std::collections::BTreeSet::new();
    let mut out = Vec::new();
    for line in output.lines() {
        let parts: Vec<&str> = line.split_whitespace().collect();
        if parts.len() < 5 || !parts[0].eq_ignore_ascii_case("TCP") {
            continue;
        }
        if !parts[3].eq_ignore_ascii_case("LISTENING") {
            continue;
        }
        let Some((_, port_str)) = parts[1].rsplit_once(':') else {
            continue;
        };
        let Ok(port) = port_str.parse::<u16>() else {
            continue;
        };
        // Skip OS ephemeral/system RPC ports above 49151 unless commonly used dev port
        if port == 0 || port >= 49152 || matches!(port, 135 | 445) {
            continue;
        }
        if !seen.insert(port) {
            continue;
        }
        let pid = parts[4].parse::<u32>().ok();
        let (base_name, inferred_protocol) = infer_port_service(port);
        out.push(DiscoveredLocalPort {
            port,
            addr: format!("127.0.0.1:{port}"),
            label: format!("{base_name}-{port}"),
            inferred_protocol,
            pid,
        });
    }
    out
}

/// Parses `lsof -iTCP -sTCP:LISTEN -nP` output (macOS / Linux) for active listening TCP ports.
pub fn parse_unix_lsof(output: &str) -> Vec<DiscoveredLocalPort> {
    let mut seen = std::collections::BTreeSet::new();
    let mut out = Vec::new();
    for line in output.lines().skip(1) {
        let parts: Vec<&str> = line.split_whitespace().collect();
        if parts.len() < 9 {
            continue;
        }
        let proc_name = parts[0].to_lowercase();
        let pid = parts[1].parse::<u32>().ok();
        let addr_col = parts.iter().rev().find(|s| s.contains(':'));
        let Some(addr_str) = addr_col else {
            continue;
        };
        let clean = addr_str.trim_end_matches("(LISTEN)").trim();
        let Some((_, port_str)) = clean.rsplit_once(':') else {
            continue;
        };
        let Ok(port) = port_str.parse::<u16>() else {
            continue;
        };
        if port == 0 || port >= 49152 || !seen.insert(port) {
            continue;
        }
        let (base_name, inferred_protocol) = infer_port_service(port);
        let label = if proc_name.is_empty() {
            format!("{base_name}-{port}")
        } else {
            format!("{proc_name}-{port}")
        };
        out.push(DiscoveredLocalPort {
            port,
            addr: format!("127.0.0.1:{port}"),
            label,
            inferred_protocol,
            pid,
        });
    }
    out
}

/// Scans active localhost listening TCP ports so devs can attach a proxy route in 1 click.
pub fn scan_local_ports() -> Vec<DiscoveredLocalPort> {
    #[cfg(target_os = "windows")]
    {
        if let Ok(out) = std::process::Command::new("netstat")
            .args(["-ano", "-p", "tcp"])
            .output()
        {
            let text = String::from_utf8_lossy(&out.stdout);
            return parse_windows_netstat(&text);
        }
        Vec::new()
    }
    #[cfg(not(target_os = "windows"))]
    {
        if let Ok(out) = std::process::Command::new("lsof")
            .args(["-iTCP", "-sTCP:LISTEN", "-nP"])
            .output()
        {
            let text = String::from_utf8_lossy(&out.stdout);
            return parse_unix_lsof(&text);
        }
        Vec::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_windows_netstat_ports() {
        let sample = "\
  TCP    0.0.0.0:135            0.0.0.0:0              LISTENING       1100
  TCP    127.0.0.1:5432         0.0.0.0:0              LISTENING       4412
  TCP    0.0.0.0:8080           0.0.0.0:0              LISTENING       8810
  TCP    127.0.0.1:50123        0.0.0.0:0              LISTENING       9001
";
        let ports = parse_windows_netstat(sample);
        assert_eq!(ports.len(), 2);
        assert_eq!(ports[0].port, 5432);
        assert_eq!(ports[0].inferred_protocol, "postgres");
        assert_eq!(ports[1].port, 8080);
        assert_eq!(ports[1].inferred_protocol, "http1");
    }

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
