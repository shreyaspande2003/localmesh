import React, { useMemo, useState } from "react";
import { ArrowRight, Check, Download, ShieldAlert, Terminal, Zap } from "lucide-react";
import { InteractiveMapDemo } from "./components/InteractiveMapDemo";
import { COMPARES, GUIDES } from "./data/seoContent";

type RouteView =
  | { kind: "home" }
  | { kind: "guides" }
  | { kind: "guide"; slug: string }
  | { kind: "compare" }
  | { kind: "compareDetail"; slug: string }
  | { kind: "referral" }
  | { kind: "terms" }
  | { kind: "privacy" }
  | { kind: "refund" };

function parsePath(pathname: string): RouteView {
  if (pathname === "/guides") return { kind: "guides" };
  if (pathname.startsWith("/guides/")) {
    return { kind: "guide", slug: pathname.replace("/guides/", "") };
  }
  if (pathname === "/compare") return { kind: "compare" };
  if (pathname.startsWith("/compare/")) {
    return { kind: "compareDetail", slug: pathname.replace("/compare/", "") };
  }
  if (pathname === "/referral") return { kind: "referral" };
  if (pathname === "/terms") return { kind: "terms" };
  if (pathname === "/privacy") return { kind: "privacy" };
  if (pathname === "/refund") return { kind: "refund" };
  return { kind: "home" };
}

function detectOsLabel(): { label: string; ext: string; pkgCmd: string } {
  if (typeof navigator === "undefined") {
    return { label: "Download macOS", ext: ".dmg", pkgCmd: "brew install --cask localmesh" };
  }
  const ua = navigator.userAgent.toLowerCase();
  if (ua.includes("win")) {
    return { label: "Download Windows", ext: ".exe", pkgCmd: "winget install LocalMesh.App" };
  }
  if (ua.includes("linux")) {
    return { label: "Download Linux", ext: ".AppImage", pkgCmd: "curl -fsSL https://localmesh.dev/install.sh | sh" };
  }
  return { label: "Download macOS", ext: ".dmg", pkgCmd: "brew install --cask localmesh" };
}

export const App: React.FC = () => {
  const [path, setPath] = useState<string>(() =>
    typeof window !== "undefined" ? window.location.pathname : "/"
  );
  const os = useMemo(() => detectOsLabel(), []);
  const view = parsePath(path);

  const navigate = (next: string) => {
    window.history.pushState({}, "", next);
    setPath(next);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <div className="site">
      <nav className="nav">
        <button className="logo" onClick={() => navigate("/")}>
          <span className="logo-box">LM</span>
          <span>LOCALMESH</span>
        </button>

        <div className="nav-links">
          <a href="#probe" onClick={() => navigate("/")}>01 / PROBE</a>
          <a href="#matrix" onClick={() => navigate("/")}>02 / MATRIX</a>
          <a href="#pricing" onClick={() => navigate("/")}>03 / LICENSE</a>
          <button onClick={() => navigate("/guides")}>GUIDES</button>
          <button onClick={() => navigate("/compare")}>COMPARE</button>
        </div>

        <a
          className="cta-sm"
          href="https://github.com/shreyaspande2003/localmesh-releases/releases/latest"
          target="_blank"
          rel="noreferrer"
        >
          <Download size={13} />
          <span>{os.label}</span>
        </a>
      </nav>

      {view.kind === "home" && (
        <main>
          <section id="probe" className="hero-split">
            <div className="hero-copy">
              <div className="spec-tag">WIRE-LEVEL TOPOLOGY · ZERO OPENTELEMETRY SDK · NO EBPF</div>
              <h1>See every SQL, Redis, and HTTP frame inside Docker Compose.</h1>
              <p className="sub">
                LocalMesh runs a sub-millisecond Rust user-space proxy across macOS, Windows WSL2,
                and Linux—giving you a live 60 FPS service map and 1-click Toxiproxy-grade chaos
                sliders with zero code edits.
              </p>

              <div className="hero-ctas">
                <a
                  className="btn-cyan"
                  href="https://github.com/shreyaspande2003/localmesh-releases/releases/latest"
                  target="_blank"
                  rel="noreferrer"
                >
                  <Download size={15} />
                  <span>{os.label} ({os.ext})</span>
                </a>
                <a className="btn-outline" href="#pricing">
                  <span>LAUNCH PRO · $29 ONCE</span>
                </a>
              </div>

              <div className="cli-strip">
                <Terminal size={13} />
                <code>{os.pkgCmd}</code>
              </div>
            </div>

            <div className="hero-probe">
              <InteractiveMapDemo />
            </div>
          </section>

          <section id="matrix" className="section">
            <div className="section-label">[ 02 / COMPETITIVE ARCHITECTURE ]</div>
            <h2>Why user-space Rust beats CLI chaos proxies &amp; SDK dashboards</h2>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Instrument</th>
                    <th>Pricing</th>
                    <th>Primary Bottleneck</th>
                    <th>LocalMesh Advantage</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>Standalone Aspire</td>
                    <td>Free</td>
                    <td>Requires OTel SDK per service; no standalone graph</td>
                    <td>Zero SDKs—wire-level capture out of the box</td>
                  </tr>
                  <tr>
                    <td>Shopify Toxiproxy</td>
                    <td>Free OSS</td>
                    <td>CLI/API only; zero topology map; blind TCP bytes</td>
                    <td>Visual 60 FPS sliders + decoded SQL/Redis/HTTP</td>
                  </tr>
                  <tr>
                    <td>Proxyman</td>
                    <td>$89–$99 once</td>
                    <td>HTTP/WS only; no Docker graph or Postgres/Redis</td>
                    <td>Full backend stack + TCP chaos at $29 Launch</td>
                  </tr>
                  <tr>
                    <td>OrbStack</td>
                    <td>$0 / $10 mo</td>
                    <td>No traffic topology or wire-protocol inspection</td>
                    <td>Pairs cleanly via ~/.orbstack/run/docker.sock</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          <section id="pricing" className="section">
            <div className="section-label">[ 03 / PERPETUAL LICENSING ]</div>
            <h2>Pay once. Own your local debugging rig forever.</h2>
            <p className="muted">
              Processed globally via Dodo Payments (Apple Pay, Google Pay, cards · 14-day refund).
            </p>

            <div className="pricing-grid">
              <div className="price-card">
                <span className="tier">COMMUNITY // FREE</span>
                <div className="amount">$0</div>
                <ul>
                  <li><Check size={14} /> Live 60 FPS topology (up to 3 nodes)</li>
                  <li><Check size={14} /> HTTP/1.1 wire inspection</li>
                  <li><Check size={14} /> 1 active Chaos rule + Demo Stack</li>
                </ul>
                <button className="btn-outline full">Download Free</button>
              </div>

              <div className="price-card featured">
                <span className="tier">LAUNCH PRO // 3 DEVICES</span>
                <div className="amount">
                  $29 <span>one-time</span>
                </div>
                <ul>
                  <li><Check size={14} /> Unlimited nodes &amp; Compose auto-override</li>
                  <li><Check size={14} /> PostgreSQL (pgwire) &amp; Redis (RESP) dissectors</li>
                  <li><Check size={14} /> Full Chaos suite + V1.5 gRPC/Protobuf included</li>
                </ul>
                <button className="btn-cyan full">Get Launch Pro · $29</button>
              </div>

              <div className="price-card">
                <span className="tier">TEAM PACK // 5 SEATS</span>
                <div className="amount">
                  $149 <span>one-time</span>
                </div>
                <ul>
                  <li><Check size={14} /> 5 transferable Pro seats (Mac, Win, Linux)</li>
                  <li><Check size={14} /> Expense-ready VAT/GST invoice via Dodo</li>
                  <li><Check size={14} /> Priority GitHub issue triage</li>
                </ul>
                <button className="btn-outline full">Buy Team Pack · $149</button>
              </div>
            </div>
          </section>
        </main>
      )}

      {view.kind === "guides" && (
        <main className="subpage">
          <div className="section-label">[ GUIDES ]</div>
          <h1>Developer Guides</h1>
          <div className="card-grid">
            {GUIDES.map((g) => (
              <button key={g.slug} className="doc-card" onClick={() => navigate(`/guides/${g.slug}`)}>
                <span className="query-pill">{g.query}</span>
                <h3>{g.title}</h3>
                <p>{g.summary}</p>
                <span className="read-more">READ GUIDE <ArrowRight size={13} /></span>
              </button>
            ))}
          </div>
        </main>
      )}

      {view.kind === "guide" && (() => {
        const doc = GUIDES.find((g) => g.slug === view.slug) ?? GUIDES[0];
        return (
          <main className="subpage article">
            <button className="back-link" onClick={() => navigate("/guides")}>← ALL GUIDES</button>
            <h1>{doc.title}</h1>
            <p className="lead">{doc.summary}</p>
            <h3>Why existing workflows hurt</h3>
            <p>{doc.problem}</p>
            <h3>The zero-SDK LocalMesh workflow</h3>
            <ul>{doc.solution.map((s) => <li key={s}>{s}</li>)}</ul>
            <pre className="code-block">{doc.snippet}</pre>
          </main>
        );
      })()}

      {view.kind === "compare" && (
        <main className="subpage">
          <div className="section-label">[ COMPARE ]</div>
          <h1>LocalMesh Comparisons</h1>
          <div className="card-grid">
            {COMPARES.map((c) => (
              <button key={c.slug} className="doc-card" onClick={() => navigate(`/compare/${c.slug}`)}>
                <span className="query-pill">{c.price}</span>
                <h3>{c.title}</h3>
                <p>{c.summary}</p>
                <span className="read-more">VIEW MATRIX <ArrowRight size={13} /></span>
              </button>
            ))}
          </div>
        </main>
      )}

      {view.kind === "compareDetail" && (() => {
        const doc = COMPARES.find((c) => c.slug === view.slug) ?? COMPARES[0];
        return (
          <main className="subpage article">
            <button className="back-link" onClick={() => navigate("/compare")}>← ALL COMPARISONS</button>
            <h1>{doc.title}</h1>
            <p className="lead">{doc.summary}</p>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Capability</th>
                    <th>LocalMesh ($29 Launch)</th>
                    <th>{doc.competitor}</th>
                  </tr>
                </thead>
                <tbody>
                  {doc.rows.map((r) => (
                    <tr key={r.label}>
                      <td>{r.label}</td>
                      <td>{r.localmesh}</td>
                      <td>{r.competitor}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </main>
        );
      })()}

      {view.kind === "referral" && (
        <main className="subpage article">
          <h1>Community Referral Program</h1>
          <p className="lead">
            Share a real clip of LocalMesh debugging your Compose or localhost stack and unlock Pro.
          </p>
          <ul>
            <li><Zap size={14} /> <strong>Free Pro Lifetime Key:</strong> Reddit walkthrough reaching 15+ upvotes.</li>
            <li><ShieldAlert size={14} /> <strong>50% Off Launch Pro:</strong> 12s X/YouTube Short reaching 1,500+ views.</li>
          </ul>
        </main>
      )}

      {view.kind === "terms" && (
        <main className="subpage article">
          <h1>Terms of Service &amp; Licensing</h1>
          <p className="lead">Last updated: December 2026 · Contact: support@localmesh.dev</p>
          <ul>
            <li><strong>Perpetual License:</strong> A Pro Launch ($29) or Pro Standard ($39) license grants lifetime use of LocalMesh v1.x on up to 3 personal or work devices. Team Pack ($149) covers 5 transferable seats.</li>
            <li><strong>Local Execution:</strong> LocalMesh runs locally on your machine. You are responsible for only proxying and testing services you own or are authorized to debug.</li>
            <li><strong>Merchant of Record:</strong> Online orders and tax compliance are processed by Dodo Payments.</li>
          </ul>
        </main>
      )}

      {view.kind === "privacy" && (
        <main className="subpage article">
          <h1>Privacy Policy</h1>
          <p className="lead">100% local-first · Zero payload or telemetry collection.</p>
          <ul>
            <li><strong>Zero Wire Telemetry:</strong> LocalMesh never uploads SQL queries, Redis keys, HTTP headers, Docker configurations, or repo contents to any external server.</li>
            <li><strong>Offline License Caching:</strong> During one-time Pro activation, only your license key and a hashed machine identifier are sent to Dodo Payments; subsequent launches verify offline.</li>
          </ul>
        </main>
      )}

      {view.kind === "refund" && (
        <main className="subpage article">
          <h1>14-Day Money-Back Guarantee</h1>
          <p className="lead">Try LocalMesh risk-free across macOS, Windows, and Linux.</p>
          <p>
            If LocalMesh Pro does not work cleanly with your local Docker Compose or localhost workflow, email{" "}
            <code>support@localmesh.dev</code> with your Dodo Payments order ID within 14 days of purchase for a full refund—no hoops.
          </p>
        </main>
      )}

      <footer className="footer">
        <span>LOCALMESH · 100% OFFLINE RUST &amp; TAURI WIRE INSTRUMENT</span>
        <div className="footer-links">
          <a href="/llms.txt">llms.txt</a>
          <a href="/sitemap.xml">sitemap.xml</a>
          <button onClick={() => navigate("/terms")}>Terms</button>
          <button onClick={() => navigate("/privacy")}>Privacy</button>
          <button onClick={() => navigate("/refund")}>Refunds</button>
          <button onClick={() => navigate("/referral")}>Referral</button>
          <button onClick={() => navigate("/guides")}>Guides</button>
          <button onClick={() => navigate("/compare")}>Compare</button>
        </div>
      </footer>
    </div>
  );
};
