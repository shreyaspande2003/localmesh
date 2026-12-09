use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum LicenseTier {
    Free,
    Pro,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct LicenseStatus {
    pub tier: LicenseTier,
    pub key_masked: Option<String>,
    pub instance_id: Option<String>,
    pub device_id: String,
    pub activated_at_ms: Option<u64>,
    pub offline_verified: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
struct StoredLicense {
    tier: LicenseTier,
    key_masked: String,
    instance_id: String,
    device_id: String,
    activated_at_ms: u64,
    integrity_tag: String,
}

/// Persists activated Pro license state locally so subsequent launches verify 100% offline.
pub struct LicenseStore {
    path: PathBuf,
    device_id: String,
}

impl LicenseStore {
    pub fn new(app_dir: PathBuf, device_id: String) -> Self {
        Self {
            path: app_dir.join("localmesh_license.json"),
            device_id,
        }
    }

    pub fn device_id(&self) -> &str {
        &self.device_id
    }

    pub fn load_status(&self) -> LicenseStatus {
        let Ok(raw) = std::fs::read_to_string(&self.path) else {
            return self.free_status();
        };
        let Ok(stored) = serde_json::from_str::<StoredLicense>(&raw) else {
            return self.free_status();
        };
        let expected = compute_integrity_tag(
            &stored.key_masked,
            &stored.instance_id,
            &self.device_id,
            stored.activated_at_ms,
        );
        if stored.device_id != self.device_id || stored.integrity_tag != expected {
            return self.free_status();
        }
        LicenseStatus {
            tier: stored.tier,
            key_masked: Some(stored.key_masked),
            instance_id: Some(stored.instance_id),
            device_id: self.device_id.clone(),
            activated_at_ms: Some(stored.activated_at_ms),
            offline_verified: true,
        }
    }

    pub fn save_pro(
        &self,
        raw_key: &str,
        instance_id: &str,
        activated_at_ms: u64,
    ) -> std::io::Result<LicenseStatus> {
        if let Some(parent) = self.path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        let masked = mask_key(raw_key);
        let integrity_tag =
            compute_integrity_tag(&masked, instance_id, &self.device_id, activated_at_ms);
        let stored = StoredLicense {
            tier: LicenseTier::Pro,
            key_masked: masked.clone(),
            instance_id: instance_id.to_string(),
            device_id: self.device_id.clone(),
            activated_at_ms,
            integrity_tag,
        };
        let json = serde_json::to_string_pretty(&stored)
            .map_err(|e| std::io::Error::new(std::io::ErrorKind::InvalidData, e))?;
        std::fs::write(&self.path, json)?;

        Ok(LicenseStatus {
            tier: LicenseTier::Pro,
            key_masked: Some(masked),
            instance_id: Some(instance_id.to_string()),
            device_id: self.device_id.clone(),
            activated_at_ms: Some(activated_at_ms),
            offline_verified: true,
        })
    }

    pub fn clear(&self) -> std::io::Result<LicenseStatus> {
        if Path::new(&self.path).exists() {
            std::fs::remove_file(&self.path)?;
        }
        Ok(self.free_status())
    }

    fn free_status(&self) -> LicenseStatus {
        LicenseStatus {
            tier: LicenseTier::Free,
            key_masked: None,
            instance_id: None,
            device_id: self.device_id.clone(),
            activated_at_ms: None,
            offline_verified: true,
        }
    }
}

pub fn mask_key(key: &str) -> String {
    let trimmed = key.trim();
    if trimmed.len() <= 8 {
        return "****".to_string();
    }
    let head = &trimmed[..4];
    let tail = &trimmed[trimmed.len() - 4..];
    format!("{head}-****-{tail}")
}

fn compute_integrity_tag(
    masked: &str,
    instance_id: &str,
    device_id: &str,
    activated_at_ms: u64,
) -> String {
    // Lightweight FNV-1a 64-bit integrity tag bound to device_id
    let input = format!("LM_V1|{masked}|{instance_id}|{device_id}|{activated_at_ms}");
    let mut hash: u64 = 0xcbf29ce484222325;
    for b in input.as_bytes() {
        hash ^= *b as u64;
        hash = hash.wrapping_mul(0x100000001b3);
    }
    format!("{hash:016x}")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn persists_and_verifies_offline_pro_license() {
        let tmp = std::env::temp_dir().join("localmesh_license_test");
        let _ = std::fs::remove_dir_all(&tmp);
        let store = LicenseStore::new(tmp.clone(), "dev-machine-01".into());
        assert_eq!(store.load_status().tier, LicenseTier::Free);

        let saved = store
            .save_pro("LM-PRO-1234-ABCD-9999", "inst_abc", 1_700_000_000)
            .unwrap();
        assert_eq!(saved.tier, LicenseTier::Pro);
        assert_eq!(saved.key_masked.as_deref(), Some("LM-P-****-9999"));

        let reloaded = store.load_status();
        assert_eq!(reloaded.tier, LicenseTier::Pro);
        assert!(reloaded.offline_verified);

        let cleared = store.clear().unwrap();
        assert_eq!(cleared.tier, LicenseTier::Free);
        let _ = std::fs::remove_dir_all(&tmp);
    }
}
