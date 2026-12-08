export interface GuideDoc {
  slug: string;
  title: string;
  query: string;
  summary: string;
  problem: string;
  solution: string[];
  snippet: string;
}

export interface CompareDoc {
  slug: string;
  competitor: string;
  title: string;
  price: string;
  summary: string;
  rows: Array<{ label: string; localmesh: string; competitor: string }>;
}

export const GUIDES: GuideDoc[] = [
  {
    slug: "visualize-docker-compose-network-traffic",
    title: "How to Visualize Docker Compose Network Traffic (Live, Without K8s)",
    query: "how to visualize docker compose network traffic",
    summary:
      "Static YAML diagrammers only show compose.yaml structure. See how LocalMesh attaches via docker.sock to render live req/s, p95 latency, and decoded SQL/Redis flows.",
    problem:
      "Tools like Compoviz or `docker compose alpha viz` render static boxes from YAML, while tailing 6 terminal windows hides N+1 SQL queries and slow downstream calls.",
    solution: [
      "LocalMesh watches Docker Desktop, OrbStack, or Colima via docker.sock / Windows named pipe.",
      "Click 'Attach Compose Stack' to generate a non-invasive compose.localmesh.override.yml routing service aliases through the user-space Rust proxy.",
      "Watch live packet pulses, p95 latencies, and error heatmaps render at 60 FPS without adding OpenTelemetry SDKs.",
    ],
    snippet: `docker compose -f compose.yaml -f compose.localmesh.override.yml up`,
  },
  {
    slug: "toxiproxy-gui-alternative",
    title: "Toxiproxy GUI Alternative: Visual Chaos Testing for Local Stacks",
    query: "toxiproxy GUI alternative",
    summary:
      "Shopify Toxiproxy is powerful for TCP chaos, but requires CLI commands, port rewiring, and offers zero payload visibility. Here is the visual upgrade.",
    problem:
      "Engineers using toxiproxy-cli frequently hit Docker bridge 127.0.0.1 vs container subnet confusion and cannot see which SQL query or HTTP path actually timed out.",
    solution: [
      "Click any live service edge on the LocalMesh map to open inline Latency, Jitter, Drop %, and Sever Link (K) sliders.",
      "No toxiproxy-cli commands or JSON API calls on port 8474 required.",
      "See decoded pgwire queries and RESP commands fail live as you drag the slider.",
    ],
    snippet: `# Instead of chaining toxiproxy-cli toxic add calls:\n# Click [api -> redis] -> drag Latency to +500ms -> watch fallback live`,
  },
  {
    slug: "cilium-hubble-without-kubernetes",
    title: "Cilium Hubble-Style Service Map Without Kubernetes",
    query: "cilium hubble without kubernetes",
    summary:
      "Love Hubble's live L3/L4/L7 topology in production, but develop locally in plain Docker Compose? Get the same clarity with zero kernel eBPF breakage.",
    problem:
      "Cilium Hubble requires a Kubernetes CNI, and pure eBPF sidecars often fail on macOS Docker Desktop or Windows WSL2 with CONFIG_BPF_SYSCALL or RLIMIT_MEMLOCK errors.",
    solution: [
      "LocalMesh runs a pure user-space Tokio async proxy with <0.5ms p99 overhead.",
      "Zero kernel modules, zero Minikube/Kind overhead, and full Apple Silicon + Windows 11 compatibility.",
    ],
    snippet: `brew install --cask localmesh   # macOS\nwinget install LocalMesh.App    # Windows`,
  },
  {
    slug: "inspect-postgres-queries-docker",
    title: "Inspect Live PostgreSQL Queries in Docker Without ORM Logging Noise",
    query: "inspect postgres queries in docker locally",
    summary:
      "Capture Simple ('Q') and Extended Prepared Statements ('P'/'B'/'E') directly off the pgwire v3 stream with exact microsecond durations.",
    problem:
      "Enabling verbose Postgres query logs floods stdout and misses exact client-perceived wire latency across connection pools.",
    solution: [
      "LocalMesh decodes pgwire v3 frames in Rust without slowing down Prisma, Drizzle, SQLAlchemy, or pgx.",
      "Filter slow queries (>100ms), inspect ErrorResponse SQLSTATE codes (e.g. 42P01), and 1-click Copy as SQL.",
    ],
    snippet: `Parse/Bind/Execute -> SELECT * FROM orders WHERE user_id = $1 (4.8ms)`,
  },
  {
    slug: "simulate-redis-latency-locally",
    title: "How to Simulate Redis Latency, Timeouts & Blackholes Locally",
    query: "simulate redis latency and timeout locally",
    summary:
      "Verify your app's cache fallback and circuit breakers before pushing to prod by injecting +500ms latency or severing Redis with one keystroke.",
    problem:
      "Most apps crash with unhandled 500s when Redis stalls in production because local Redis always responds in <1ms.",
    solution: [
      "Select the [api -> redis] edge in LocalMesh and dial Latency to +500ms or hit Sever Link (K).",
      "LocalMesh inspects pipelined RESP2/RESP3 commands and shows whether your API degrades gracefully.",
    ],
    snippet: `*2\\r\\n$3\\r\\nGET\\r\\n$14\\r\\nsession:usr_42\\r\\n  -->  [CHAOS +500ms / SEVERED]`,
  },
];

export const COMPARES: CompareDoc[] = [
  {
    slug: "localmesh-vs-toxiproxy",
    competitor: "Shopify Toxiproxy",
    title: "LocalMesh vs. Shopify Toxiproxy",
    price: "Free OSS (CLI) vs. $29 Launch Lifetime",
    summary:
      "Toxiproxy pioneered local TCP chaos, but leaves you in the terminal with blind TCP pipes. LocalMesh adds a 60 FPS service map and binary wire dissectors.",
    rows: [
      { label: "Interface", localmesh: "60 FPS Canvas Service Map + Sliders", competitor: "CLI + HTTP JSON API (:8474)" },
      { label: "Docker Compose Attach", localmesh: "1-Click compose override generator", competitor: "Manual container/IP wiring" },
      { label: "Wire Protocol Decoding", localmesh: "HTTP/1.1, pgwire v3, RESP2/RESP3", competitor: "None (opaque TCP bytes)" },
      { label: "Latency & Sever Toggles", localmesh: "Live slider + keyboard shortcut (K)", competitor: "Manual CLI commands" },
    ],
  },
  {
    slug: "localmesh-vs-aspire-dashboard",
    competitor: "Standalone Aspire Dashboard",
    title: "LocalMesh vs. Standalone Aspire Dashboard",
    price: "Free OTLP Viewer vs. $29 Launch Lifetime",
    summary:
      "Microsoft's Aspire Dashboard requires OpenTelemetry SDK instrumentation in every service—and disables its Graph view in standalone mode without a resource service.",
    rows: [
      { label: "SDK Instrumentation", localmesh: "Zero SDKs, zero code edits", competitor: "Requires OTel SDK per language/service" },
      { label: "Live Service Map", localmesh: "Instant pulsing topology on attach", competitor: "Unavailable in standalone mode without resource service" },
      { label: "Chaos Fault Injection", localmesh: "Built-in Latency, Jitter, Drop, TCP RST", competitor: "None" },
      { label: "Raw SQL / Redis Payloads", localmesh: "Full pgwire & RESP capture", competitor: "Depends on OTel span attributes" },
    ],
  },
  {
    slug: "localmesh-vs-proxyman",
    competitor: "Proxyman",
    title: "LocalMesh vs. Proxyman",
    price: "$89–$99 once vs. $29 Launch Lifetime",
    summary:
      "Proxyman is fantastic for mobile/browser HTTP MITM debugging, while LocalMesh is built specifically for backend Docker Compose topologies, Postgres, Redis, and TCP chaos.",
    rows: [
      { label: "Service-to-Service Graph", localmesh: "60 FPS Live Topology Map", competitor: "Request list / tree only" },
      { label: "Postgres & Redis Wire", localmesh: "Native pgwire v3 & RESP2/RESP3", competitor: "HTTP/HTTPS/WS/GraphQL only" },
      { label: "Inter-Container Chaos", localmesh: "Latency, Jitter, Drop %, Sever Link", competitor: "HTTP bandwidth/delay throttling only" },
      { label: "One-Time Price", localmesh: "$29 Launch / $39 Standard (3 devices)", competitor: "$89 Standard (1 device) / $99 Personal" },
    ],
  },
];
