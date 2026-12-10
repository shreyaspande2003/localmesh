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
      "Scan Compose services for published host ports, then route selected localhost traffic through LocalMesh to inspect supported protocols and latency.",
    problem:
      "A Compose file describes services and port mappings, but does not show the traffic your application sends through a proxy or how long those calls take.",
    solution: [
      "Publish the service port in Compose and start the service as usual.",
      "Load compose.yaml in LocalMesh to find service names and published ports, then create a local proxy route.",
      "Point the client you are debugging at the LocalMesh listen port; only traffic using that route appears in the map.",
    ],
    snippet: `ports:\n  - \"5432:5432\"\n\n# Configure the client to use LocalMesh's displayed proxy port.`,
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
      "Click any configured proxy route on the LocalMesh map to adjust Latency, Jitter, Drop %, Bandwidth, and Sever Link (K).",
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
      "LocalMesh runs a user-space Tokio TCP proxy and does not require kernel eBPF support.",
      "No kernel modules or Kubernetes cluster are needed for a route configured through the local proxy.",
    ],
    snippet: `# Start a route in LocalMesh, then configure your client to use its localhost listen address.`,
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
    price: "Free OSS (CLI) vs. $9 LocalMesh Launch",
    summary:
      "Toxiproxy provides configurable TCP chaos from the CLI/API. LocalMesh adds a visual map for configured routes and protocol-aware event previews.",
    rows: [
      { label: "Interface", localmesh: "Canvas service map + fault controls", competitor: "CLI + HTTP JSON API (:8474)" },
      { label: "Compose workflow", localmesh: "Scan published ports and configure a local proxy route", competitor: "Manual container/IP wiring" },
      { label: "Wire Protocol Decoding", localmesh: "HTTP/1.1, pgwire v3, RESP2/RESP3", competitor: "None (opaque TCP bytes)" },
      { label: "Latency & Sever Toggles", localmesh: "Live slider + keyboard shortcut (K)", competitor: "Manual CLI commands" },
    ],
  },
  {
    slug: "localmesh-vs-aspire-dashboard",
    competitor: "Standalone Aspire Dashboard",
    title: "LocalMesh vs. Standalone Aspire Dashboard",
    price: "Free OTLP Viewer vs. $9 LocalMesh Launch",
    summary:
      "Microsoft's Aspire Dashboard requires OpenTelemetry SDK instrumentation in every service—and disables its Graph view in standalone mode without a resource service.",
    rows: [
      { label: "SDK Instrumentation", localmesh: "No SDK required for configured proxy routes", competitor: "Requires OTel SDK per language/service" },
      { label: "Service Map", localmesh: "Map of routes configured through the proxy", competitor: "Unavailable in standalone mode without resource service" },
      { label: "Chaos Fault Injection", localmesh: "Latency, jitter, drop, bandwidth, TCP reset on proxy routes", competitor: "None" },
      { label: "Raw SQL / Redis Payloads", localmesh: "Full pgwire & RESP capture", competitor: "Depends on OTel span attributes" },
    ],
  },
  {
    slug: "localmesh-vs-proxyman",
    competitor: "Proxyman",
    title: "LocalMesh vs. Proxyman",
    price: "$89–$99 once vs. $9 LocalMesh Launch",
    summary:
      "Proxyman is fantastic for mobile/browser HTTP MITM debugging, while LocalMesh is built specifically for backend Docker Compose topologies, Postgres, Redis, and TCP chaos.",
    rows: [
      { label: "Service-to-Service Graph", localmesh: "Topology of configured local proxy routes", competitor: "Request list / tree only" },
      { label: "Postgres & Redis Wire", localmesh: "Native pgwire v3 & RESP2/RESP3", competitor: "HTTP/HTTPS/WS/GraphQL only" },
      { label: "Per-Route Chaos", localmesh: "Latency, jitter, drop %, bandwidth, sever link", competitor: "HTTP bandwidth/delay throttling only" },
      { label: "One-Time Price", localmesh: "$9 Launch Pro", competitor: "$89 Standard (1 device) / $99 Personal" },
    ],
  },
];
