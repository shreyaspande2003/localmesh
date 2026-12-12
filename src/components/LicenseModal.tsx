import React, { useState } from "react";
import { KeyRound, ShieldCheck, X } from "lucide-react";

export interface LicenseStatus {
  tier: "free" | "pro";
  key_masked: string | null;
  instance_id: string | null;
  device_id: string;
  activated_at_ms: number | null;
  offline_verified: boolean;
}

interface Props {
  license: LicenseStatus;
  onClose: () => void;
  onActivate: (key: string) => Promise<void>;
  onDeactivate: () => Promise<void>;
}

export const LicenseModal: React.FC<Props> = ({
  license,
  onClose,
  onActivate,
  onDeactivate,
}) => {
  const [keyInput, setKeyInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await onActivate(keyInput);
      setKeyInput("");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleDeactivate = async () => {
    setError(null);
    setBusy(true);
    try {
      await onDeactivate();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop">
      <div className="modal-card">
        <div className="modal-header">
          <h3>LOCALMESH LICENSE // {license.tier === "pro" ? "PRO ACTIVE" : "FREE TIER"}</h3>
          <button className="icon-btn" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <div className="modal-form">
          <div className="license-box">
            <div className="license-row">
              <span>DEVICE ID</span>
              <code>{license.device_id}</code>
            </div>
            <div className="license-row">
              <span>STATUS</span>
              <code className={license.tier === "pro" ? "cyan-text" : ""}>
                {license.tier === "pro"
                  ? `PRO (${license.key_masked ?? "ACTIVE"}) · CACHED LOCALLY`
                  : "FREE (HTTP · 3 LIVE NODES · 1 ACTIVE FAULT)"}
              </code>
            </div>
          </div>

          {license.tier === "pro" && error && <div className="error-banner" role="alert">{error}</div>}

          {license.tier === "free" ? (
            <form onSubmit={handleActivate} className="modal-form">
              <label>
                Dodo Payments License Key
                <input
                  placeholder="LM-PRO-XXXX-XXXX-XXXX"
                  value={keyInput}
                  onChange={(e) => setKeyInput(e.target.value)}
                  required
                />
              </label>
              {error && <div className="error-banner">{error}</div>}
              <div className="modal-actions">
                <a
                  className="btn-ghost"
                  href="https://localmesh.vercel.app/#pricing"
                  target="_blank"
                  rel="noreferrer"
                >
                  Buy Launch Pro ($19)
                </a>
                <button type="submit" className="btn-primary" disabled={busy}>
                  <KeyRound size={13} />
                  <span>{busy ? "Activating..." : "Activate Pro"}</span>
                </button>
              </div>
            </form>
          ) : (
            <div className="modal-actions">
              <span className="offline-note">
                <ShieldCheck size={13} /> Cached on this device; clearing it does not release a Dodo activation slot.
              </span>
              <button
                type="button"
                className="btn-ghost"
                onClick={() => void handleDeactivate()}
                disabled={busy}
              >
                Clear Local License
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
