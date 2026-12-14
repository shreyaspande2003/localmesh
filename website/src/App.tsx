import React, { useMemo, useState } from "react";
import {
  ArrowRight,
  Check,
  ChevronDown,
  Database,
  Download,
  Globe,
  Layers,
  ShieldCheck,
  Terminal,
  Zap,
} from "lucide-react";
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
const proCheckoutUrl =
  checkoutCandidate && /^https:\/\//i.test(checkoutCandidate) ? checkoutCandidate : undefined;

const STACK_ITEMS = [
  "Docker Compose",
  "OrbStack",
  "Colima",
  "Windows WSL2",
  "PostgreSQL 17",
  "Redis 7",
  "Prisma",
  "Drizzle",
  "SQLAlchemy",
  "pgx",
  "ioredis",
  "Node.js",
  "FastAPI",
  "Go",
  "Rust",
  "HTTP/1.1",
  "WebSockets",
];

const PROTOCOL_TABS = [
  {
    id: "pgwire",
    label: "PGWIRE v3",
    title: "Live PostgreSQL queries without ORM log spam",
    desc: "Decodes Startup, Simple ('Q'), and Extended Prepared Statements ('P'/'B'/'E') plus SQLSTATE ErrorResponse frames with exact microsecond durations.",
    code: `// Edge: api -> postgres:5432  [4.8ms · 80B in / 43B out]
Parse/Bind/Execute:
  SELECT id, email, plan FROM users WHERE id = $1

Server Reply:
  DataRow (1 row) -> CommandComplete SELECT 1`,
  },
  {
    id: "resp",
    label: "RESP2 / RESP3",
    title: "Pipelined Redis commands paired in FIFO order",
    desc: "Tracks multi-command pipelines per connection, flags -ERR replies, and highlights commands slower than 10ms.",
    code: `// Edge: api -> redis:6379  [1.1ms · 32B in / 42B out]
Client:
  *2\\r\\n$3\\r\\nGET\\r\\n$14\\r\\nsession:usr_42\\r\\n

Server:
  $42\\r\\n{"uid":42,"tier":"pro"}\\r\\n`,
  },
  {
    id: "http",
    label: "HTTP/1.1 & WS",
    title: "Keep-alive HTTP inspection + 1-click Copy as cURL",
    desc: "Extracts method, path, status code, Content-Length body previews (capped at 16 KB), and flags 5xx errors and >100ms calls.",
    code: `// Edge: frontend -> api:8080  [16.4ms · 200 OK]
POST /api/v1/checkout HTTP/1.1
{"cart_id":"c_91a","total":4900}

HTTP/1.1 201 Created  ->  {"status":"paid"}`,
  },
  {
    id: "chaos",
    label: "CHAOS PROBE",
    title: "Visual fault injection without toxiproxy-cli",
    desc: "Dial fixed latency, random jitter, probabilistic drops, bandwidth caps, or press K to sever a TCP link and verify your fallback live.",
    code: `// Fault Switchboard on [api -> redis]
LATENCY:   +500ms  (±50ms jitter)
DROP RATE: 25%     (TCP RST)
SHORTCUT:  Press [K] to sever / restore link instantly`,
  },
];

const FAQS = [
  {
    q: "Why a user-space Rust proxy instead of eBPF?",
    a: "Pure eBPF agents frequently hit CONFIG_BPF_SYSCALL, RLIMIT_MEMLOCK, or ARM64 issues on Docker Desktop for Mac and Windows WSL2. A user-space Tokio async proxy runs reliably everywhere with <0.5ms overhead.",
  },
  {
    q: "Do I need OpenTelemetry SDKs or code changes?",
    a: "No. Point any local client or Compose published port at a LocalMesh route and it decodes HTTP/1.1, PostgreSQL (pgwire v3), and Redis (RESP2/RESP3) directly off the wire.",
  },
  {
    q: "Does my traffic or SQL ever leave my machine?",
    a: "Never. LocalMesh runs 100% locally with zero payload telemetry or cloud uploads. Only your license key and a hashed machine ID are sent during one-time Pro activation.",
  },
  {
    q: "Why $19 one-time instead of a monthly subscription?",
    a: "Developers already pay too many monthly SaaS bills for local utilities. Launch Pro is $19 once (early-bird; later $29 Standard) across 3 devices.",
  },
  {
    q: "Does it work on OrbStack, Colima, and bare localhost?",
    a: "Yes. LocalMesh checks standard Docker Desktop (Unix & Windows named pipe), OrbStack, and Colima sockets, and works with any bare localhost TCP service.",
  },
  {
    q: "Is there a free version to test first?",
    a: "Yes. Community Free includes the interactive Demo Stack, the 1-click Local Sandbox (no Docker required), HTTP/1.1 proxy routes up to 3 nodes, and 1 active chaos rule.",
  },
];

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

const RELEASE_BASE = "https://github.com/shreyaspande2003/localmesh-releases/releases/download/v0.1.6";
const RELEASES_LATEST = "https://github.com/shreyaspande2003/localmesh-releases/releases/latest";
const DL_WIN = `${RELEASE_BASE}/LocalMesh_0.1.3_x64-setup.exe`;
const DL_MAC_ARM = `${RELEASE_BASE}/LocalMesh_0.1.3_aarch64.dmg`;
const DL_MAC_INTEL = `${RELEASE_BASE}/LocalMesh_0.1.3_x64.dmg`;
const DL_LINUX = `${RELEASE_BASE}/LocalMesh_0.1.3_amd64.AppImage`;

function detectOsLabel(): { label: string; ext: string; url: string } {
  if (typeof navigator === "undefined") {
    return { label: "Download macOS", ext: ".dmg", url: DL_MAC_ARM };
  }
  const ua = navigator.userAgent.toLowerCase();
  if (ua.includes("win")) {
    return { label: "Download Windows", ext: ".exe", url: DL_WIN };
  }
  if (ua.includes("linux")) {
    return { label: "Download Linux", ext: ".AppImage", url: DL_LINUX };
  }
  return { label: "Download macOS", ext: ".dmg", url: DL_MAC_ARM };
}

export const App: React.FC = () => {
  const [path, setPath] = useState<string>(() =>
    typeof window !== "undefined" ? window.location.pathname : "/"
  );
  const [activeTab, setActiveTab] = useState(0);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const os = useMemo(() => detectOsLabel(), []);
  const view = parsePath(path);

  const navigate = (next: string) => {
    window.history.pushState({}, "", next);
    setPath(next);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const tab = PROTOCOL_TABS[activeTab];

  return (
    <div className="site">
      <nav className="nav">
        <button className="logo" onClick={() => navigate("/")}>
          <img src="/logo-icon.png" alt="LocalMesh" className="logo-img" />
          <span>LOCALMESH</span>
        </button>

        <div className="nav-links">
          <a href="#probe" onClick={() => navigate("/")}>01 / PROBE</a>
          <a href="#decoder" onClick={() => navigate("/")}>02 / PROTOCOLS</a>
          <a href="#pricing" onClick={() => navigate("/")}>03 / LICENSE</a>
          <button onClick={() => navigate("/guides")}>GUIDES</button>
          <button onClick={() => navigate("/compare")}>COMPARE</button>
        </div>

        <a
          className="cta-sm"
          href={os.url}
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
              <div className="beta-pill">PUBLIC BETA · v0.1.6 · FREE WHILE IN PRE-LAUNCH</div>
              <div className="spec-tag">WIRE-LEVEL TOPOLOGY · ZERO OPENTELEMETRY SDK · NO EBPF</div>
              <h1>Inspect PostgreSQL, Redis, and HTTP traffic on local proxy routes.</h1>
              <p className="sub">
                A Rust &amp; Tauri desktop instrument for macOS, Windows, and Linux. Route local
                clients or Compose ports through LocalMesh to read decoded wire frames and inject
                latency, jitter, drops, bandwidth limits, or TCP resets in one click.
              </p>

              <div className="hero-ctas">
                <a
                  className="btn-cyan"
                  href={os.url}
                  rel="noreferrer"
                >
                  <Download size={15} />
                  <span>{os.label} ({os.ext})</span>
                </a>
                <a className="btn-outline" href="#pricing">
                  <span>{proCheckoutUrl ? "LAUNCH PRO · $19 ONCE" : "EARLY-BIRD $19 (SOON)"}</span>
                </a>
              </div>

              <div className="os-alt-links" aria-label="Direct installer downloads">
                <span>Direct builds:</span>
                <a href={DL_WIN}>Windows .exe</a>
                <span>·</span>
                <a href={DL_MAC_ARM}>macOS Silicon .dmg</a>
                <span>·</span>
                <a href={DL_MAC_INTEL}>macOS Intel .dmg</a>
                <span>·</span>
                <a href={DL_LINUX}>Linux .AppImage</a>
                <span>·</span>
                <a href={RELEASES_LATEST} target="_blank" rel="noreferrer">All builds</a>
              </div>

              <div className="hero-pills">
                <span><ShieldCheck size={12} /> 100% Local &amp; Offline</span>
                <span><Zap size={12} /> &lt;4 MB Native Installer</span>
                <span><Terminal size={12} /> Built-in Local Sandbox</span>
              </div>
            </div>

            <div className="hero-probe">
              <div className="probe-glow" />
              <InteractiveMapDemo />
            </div>
          </section>

          {/* Marquee Strip */}
          <div className="marquee-wrap" aria-label="Supported developer stacks">
            <div className="marquee-track">
              {[...STACK_ITEMS, ...STACK_ITEMS].map((item, idx) => (
                <span key={`${item}-${idx}`} className="marquee-item">
                  {item}
                </span>
              ))}
            </div>
          </div>

          {/* Animated Product Walkthrough */}
          <section className="section demo-showcase">
            <div className="section-label">[ 02 / 8-SECOND WALKTHROUGH ]</div>
            <h2>Watch a healthy bus turn amber and sever live in one click.</h2>
            <div className="demo-frame">
              <div className="demo-frame-bar">
                <span className="demo-dots">
                  <i />
                  <i />
                  <i />
                </span>
                <span>LocalMesh Desktop · Click trace → +500ms Chaos → Sever Link [K]</span>
                <span className="demo-live-pill">LOOPING DEMO</span>
              </div>
              <img
                src="/localmesh-demo.webp"
                alt="Animated walkthrough of LocalMesh selecting api to redis, injecting +500ms latency chaos, and severing the TCP link."
                className="demo-media"
                loading="lazy"
              />
            </div>
          </section>

          {/* Before vs After Decoder */}
          <section id="decoder" className="section">
            <div className="section-label">[ 03 / BEFORE VS. AFTER ]</div>
            <h2>Stop grepping 6 scrolling terminal windows for one slow query.</h2>
            <div className="compare-split">
              <div className="split-card raw">
                <div className="split-head">
                  <span>WITHOUT LOCALMESH // DOCKER STDOUT</span>
                  <span className="pill-err">NO TIMING · NO CHAOS</span>
                </div>
                <pre>{`postgres-1  | 2026-12-12 18:10:02 LOG: execute <unnamed>: SELECT...
api-1       | Error: read ECONNRESET
redis-1     | 1:M 12 Dec 2026 18:10:02.114 * DB saved
api-1       | GET /api/orders 500 512.4ms
worker-1    | retrying job #4412 (attempt 3)...
postgres-1  | FATAL: remaining connection slots are reserved`}</pre>
              </div>

              <div className="split-card decoded">
                <div className="split-head">
                  <span>WITH LOCALMESH // DECODED WIRE STREAM</span>
                  <span className="pill-cyan">EXACT µs · 1-CLICK FAULTS</span>
                </div>
                <div className="decoded-rows">
                  <div className="d-row ok">
                    <span>api → postgres</span>
                    <code>SELECT id, email FROM users WHERE id = $1</code>
                    <b>4.8ms</b>
                  </div>
                  <div className="d-row ok">
                    <span>api → redis</span>
                    <code>GET session:usr_42</code>
                    <b>1.1ms</b>
                  </div>
                  <div className="d-row warn">
                    <span>api → redis [CHAOS]</span>
                    <code>+500ms injected latency · histogram spike</code>
                    <b>501.2ms</b>
                  </div>
                  <div className="d-row err">
                    <span>api → postgres [RST]</span>
                    <code>ERROR [42P01]: relation does not exist</code>
                    <b>ERR</b>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Interactive Protocol Explorer */}
          <section className="section">
            <div className="section-label">[ 04 / PROTOCOL DISSECTORS ]</div>
            <h2>Built on stateful Rust wire parsers, not blind TCP pipes.</h2>
            <div className="tab-strip">
              {PROTOCOL_TABS.map((t, idx) => (
                <button
                  key={t.id}
                  className={idx === activeTab ? "active" : ""}
                  onClick={() => setActiveTab(idx)}
                >
                  {t.id === "pgwire" && <Database size={12} />}
                  {t.id === "resp" && <Layers size={12} />}
                  {t.id === "http" && <Globe size={12} />}
                  {t.id === "chaos" && <Zap size={12} />}
                  <span>{t.label}</span>
                </button>
              ))}
            </div>
            <div className="explorer-card">
              <div className="explorer-copy">
                <h3>{tab.title}</h3>
                <p>{tab.desc}</p>
              </div>
              <pre className="explorer-code">{tab.code}</pre>
            </div>
          </section>

          {/* Competitive Matrix */}
          <section id="matrix" className="section">
            <div className="section-label">[ 05 / COMPETITIVE ARCHITECTURE ]</div>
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
                    <td>Local TCP proxy routes + wire inspection at $19 Launch</td>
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

          {/* Pricing */}
          <section id="pricing" className="section">
            <div className="section-label">[ 06 / PERPETUAL LICENSING ]</div>
            <h2>Launch Pro is $19 one-time. Own it forever.</h2>
            <p className="muted">
              {proCheckoutUrl
                ? "Early-bird launch price ($19 once, later $29 Standard). Checkout hosted by Dodo Payments."
                : "Currently in Public Beta — download v0.1.6 free today. Online checkout for Launch Pro ($19 once) opens after beta."}
            </p>

            <div className="pricing-grid">
              <div className="price-card">
                <span className="tier">COMMUNITY // FREE</span>
                <div className="amount">$0</div>
                <ul>
                  <li><Check size={14} /> Interactive Demo Stack &amp; Local Sandbox</li>
                  <li><Check size={14} /> HTTP/1.1 custom routes (up to 3 live nodes)</li>
                  <li><Check size={14} /> 1 active chaos rule at a time</li>
                </ul>
                <a className="btn-outline full" href={os.url} rel="noreferrer">
                  {os.label} ({os.ext})
                </a>
              </div>

              <div className="price-card featured">
                <span className="price-badge">{proCheckoutUrl ? "RECOMMENDED" : "PRE-LAUNCH"}</span>
                <span className="tier">LAUNCH PRO // 3 DEVICES</span>
                <div className="amount">
                  $19 <span>one-time</span>
                </div>
                <div className="price-anchor">
                  {proCheckoutUrl
                    ? "Later $29 Standard · No subscription"
                    : "Coming soon · Free to try during Beta"}
                </div>
                <ul>
                  <li><Check size={14} /> PostgreSQL, Redis, WebSocket &amp; raw TCP routes</li>
                  <li><Check size={14} /> Unlimited live nodes &amp; simultaneous chaos rules</li>
                  <li><Check size={14} /> Latency, jitter, drop, bandwidth &amp; sever controls</li>
                </ul>
                {proCheckoutUrl ? (
                  <a className="btn-cyan full" href={proCheckoutUrl}>
                    Get Launch Pro · $19
                  </a>
                ) : (
                  <a className="btn-cyan full" href={os.url} rel="noreferrer">
                    Download Beta Free ({os.ext})
                  </a>
                )}
              </div>

              <div className="price-card">
                <span className="tier">TEAM PACK // 5 SEATS</span>
                <div className="amount">
                  $99 <span>one-time</span>
                </div>
                <div className="price-anchor">$19.80 / seat · Expense-ready invoice</div>
                <ul>
                  <li><Check size={14} /> 5 transferable Pro seats (Mac, Win, Linux)</li>
                  <li><Check size={14} /> VAT/GST invoice via Dodo Payments</li>
                  <li><Check size={14} /> Priority bug triage &amp; feature input</li>
                </ul>
                <button className="btn-outline full" disabled={!proCheckoutUrl}>
                  {proCheckoutUrl ? "Buy Team Pack · $99" : "Opens After Public Beta"}
                </button>
              </div>
            </div>
          </section>

          {/* FAQ Accordion */}
          <section className="section">
            <div className="section-label">[ 07 / FAQ ]</div>
            <h2>Common engineering questions</h2>
            <div className="faq-list">
              {FAQS.map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <button
                    key={item.q}
                    className={`faq-item ${isOpen ? "open" : ""}`}
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                  >
                    <div className="faq-q">
                      <span>{item.q}</span>
                      <ChevronDown size={15} className="faq-chev" />
                    </div>
                    {isOpen && <p className="faq-a">{item.a}</p>}
                  </button>
                );
              })}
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
                    <th>LocalMesh ($19 Launch)</th>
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
          <p className="lead">Last updated: December 2026</p>
          <ul>
            <li><strong>Perpetual License:</strong> Launch Pro ($19 one-time; later $29 Standard) covers up to 3 devices across v1.x. Team Pack ($99) covers 5 transferable seats.</li>
            <li><strong>Local Execution:</strong> Only proxy and test services you own or are authorized to debug.</li>
          </ul>
        </main>
      )}

      {view.kind === "privacy" && (
        <main className="subpage article">
          <h1>Privacy Policy</h1>
          <p className="lead">100% local-first · Zero wire payload telemetry.</p>
          <ul>
            <li>LocalMesh never uploads SQL queries, Redis commands, HTTP bodies, or Compose files to any external server.</li>
            <li>During one-time Pro activation, only your license key and device identifier are sent to Dodo Payments; subsequent launches verify locally.</li>
          </ul>
        </main>
      )}

      <footer className="footer-grid">
        <div className="footer-brand">
          <div className="footer-logo">
            <img src="/logo-icon.png" alt="LocalMesh" className="logo-img" />
            <span>LOCALMESH</span>
          </div>
          <p>
            100% offline Rust &amp; Tauri v2 wire-level service map, protocol dissector, and chaos
            instrument for macOS, Windows, and Linux.
          </p>
        </div>

        <div className="footer-col">
          <h4>Product</h4>
          <a href="#probe" onClick={() => navigate("/")}>Interactive Probe</a>
          <a href="#decoder" onClick={() => navigate("/")}>Protocol Dissectors</a>
          <a href="#pricing" onClick={() => navigate("/")}>Pricing ($19 Launch)</a>
          <a
            href="https://github.com/shreyaspande2003/localmesh-releases/releases/latest"
            target="_blank"
            rel="noreferrer"
          >
            Download Latest
          </a>
        </div>

        <div className="footer-col">
          <h4>Resources</h4>
          <button onClick={() => navigate("/guides")}>Developer Guides</button>
          <button onClick={() => navigate("/compare")}>Comparisons</button>
          <a href="/llms.txt">llms.txt</a>
          <a href="/sitemap.xml">sitemap.xml</a>
        </div>

        <div className="footer-col">
          <h4>Legal</h4>
          <button onClick={() => navigate("/terms")}>Terms of Service</button>
          <button onClick={() => navigate("/privacy")}>Privacy Policy</button>
          <span className="footer-note">Zero payload telemetry</span>
        </div>
      </footer>
      <div className="footer-bottom">
        <span>© {new Date().getFullYear()} LocalMesh · Built with Rust, Tokio &amp; Tauri v2</span>
      </div>
    </div>
  );
};
