import React, { useMemo, useState } from "react";
import { ArrowRight, Check, Download } from "lucide-react";
import { InteractiveMapDemo } from "./components/InteractiveMapDemo";
import { COMPARES, GUIDES } from "./data/seoContent";

type RouteView =
  | { kind: "home" }
  | { kind: "guides" }
  | { kind: "guide"; slug: string }
  | { kind: "compare" }
  | { kind: "compareDetail"; slug: string }
  | { kind: "terms" }
  | { kind: "privacy" };

const siteEnv = (import.meta as ImportMeta & {
  env: Record<string, string | undefined>;
}).env;
const checkoutCandidate = siteEnv.VITE_DODO_CHECKOUT_PRO?.trim();
const proCheckoutUrl = checkoutCandidate && /^https:\/\//i.test(checkoutCandidate) ? checkoutCandidate : undefined;

function parsePath(pathname: string): RouteView {
  if (pathname === "/guides") return { kind: "guides" };
  if (pathname.startsWith("/guides/")) {
    return { kind: "guide", slug: pathname.replace("/guides/", "") };
  }
  if (pathname === "/compare") return { kind: "compare" };
  if (pathname.startsWith("/compare/")) {
    return { kind: "compareDetail", slug: pathname.replace("/compare/", "") };
  }
  if (pathname === "/terms") return { kind: "terms" };
  if (pathname === "/privacy") return { kind: "privacy" };
  return { kind: "home" };
}

function detectOsLabel(): { label: string; ext: string } {
  if (typeof navigator === "undefined") {
    return { label: "Download macOS", ext: ".dmg" };
  }
  const ua = navigator.userAgent.toLowerCase();
  if (ua.includes("win")) {
    return { label: "Download Windows", ext: ".exe" };
  }
  if (ua.includes("linux")) {
    return { label: "Download Linux", ext: ".AppImage" };
  }
  return { label: "Download macOS", ext: ".dmg" };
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
              <h1>Inspect PostgreSQL, Redis, and HTTP traffic on local proxy routes.</h1>
              <p className="sub">
                LocalMesh is a Rust desktop proxy for macOS, Windows, and Linux. Route a local client
                through it to inspect supported wire traffic, view service edges, and inject latency,
                jitter, drops, bandwidth limits, or connection resets.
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
                  <span>LAUNCH PRO · $9 ONCE</span>
                </a>
              </div>

              <div className="cli-strip">
                <Download size={13} />
                <span>Installers and release notes are available on GitHub Releases.</span>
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
                    <td>Visual proxy-route map + decoded SQL/Redis/HTTP</td>
                  </tr>
                  <tr>
                    <td>Proxyman</td>
                    <td>$89–$99 once</td>
                    <td>HTTP/WS only; no Docker graph or Postgres/Redis</td>
                    <td>Local TCP proxy routes + wire inspection at $9 Launch</td>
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
            <div className="section-label">[ 03 / PRICING ]</div>
            <h2>LocalMesh Pro starts at $9 one time.</h2>
            <p className="muted">
              {proCheckoutUrl
                ? "Launch pricing is $9 once. Checkout is hosted by Dodo Payments."
                : "Launch pricing is $9 once. Checkout will be enabled when the payment link is configured."}
            </p>

            <div className="pricing-grid">
              <div className="price-card">
                <span className="tier">COMMUNITY // FREE</span>
                <div className="amount">$0</div>
                <ul>
                  <li><Check size={14} /> Simulated demo and local sample sandbox</li>
                  <li><Check size={14} /> HTTP/1.1 custom routes, up to 3 nodes</li>
                  <li><Check size={14} /> 1 active chaos rule at a time</li>
                </ul>
                <a className="btn-outline full" href="https://github.com/shreyaspande2003/localmesh-releases/releases/latest" target="_blank" rel="noreferrer">Download Free</a>
              </div>

              <div className="price-card featured">
                <span className="tier">LAUNCH PRO // ONE-TIME</span>
                <div className="amount">$9 <span>one-time</span></div>
                <ul>
                  <li><Check size={14} /> PostgreSQL, Redis, WebSocket, and raw TCP routes</li>
                  <li><Check size={14} /> Unlimited live nodes and multiple active chaos rules</li>
                  <li><Check size={14} /> Latency, jitter, drop, bandwidth, and sever controls</li>
                </ul>
                {proCheckoutUrl ? (
                  <a className="btn-cyan full" href={proCheckoutUrl}>Get Launch Pro · $9</a>
                ) : (
                  <button className="btn-cyan full" disabled title="Set VITE_DODO_CHECKOUT_PRO in Vercel to enable checkout">Checkout setup in progress</button>
                )}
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
                    <th>LocalMesh ($9 Launch)</th>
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

      {view.kind === "terms" && (
        <main className="subpage article">
          <h1>Terms of Service &amp; Licensing</h1>
          <p className="lead">Last updated: December 2026 · Contact: <a href="https://github.com/shreyaspande2003/localmesh/issues" target="_blank" rel="noreferrer">LocalMesh GitHub Issues</a></p>
          <ul>
            <li><strong>License:</strong> Launch Pro is priced at $9 one time. Review the license scope and terms during checkout.</li>
            <li><strong>Local Execution:</strong> LocalMesh runs locally on your machine. You are responsible for only proxying and testing services you own or are authorized to debug.</li>
            <li><strong>Payments:</strong> {proCheckoutUrl ? "Purchases use the hosted Dodo Payments checkout." : "No payment can be made through this site until checkout is configured."}</li>
          </ul>
        </main>
      )}

      {view.kind === "privacy" && (
        <main className="subpage article">
          <h1>Privacy Policy</h1>
          <p className="lead">100% local-first · Zero payload or telemetry collection.</p>
          <ul>
            <li><strong>Zero Wire Telemetry:</strong> LocalMesh never uploads SQL queries, Redis keys, HTTP headers, Docker configurations, or repo contents to any external server.</li>
            <li><strong>License Activation:</strong> Activation contacts Dodo Payments with the license key and this machine's hostname label. Local traffic payloads are not part of that request.</li>
          </ul>
        </main>
      )}

      <footer className="footer">
        <span>LOCALMESH · LOCAL-FIRST RUST &amp; TAURI WIRE INSTRUMENT</span>
        <div className="footer-links">
          <a href="/llms.txt">llms.txt</a>
          <a href="/sitemap.xml">sitemap.xml</a>
          <button onClick={() => navigate("/terms")}>Terms</button>
          <button onClick={() => navigate("/privacy")}>Privacy</button>
          <button onClick={() => navigate("/guides")}>Guides</button>
          <button onClick={() => navigate("/compare")}>Compare</button>
        </div>
      </footer>
    </div>
  );
};
