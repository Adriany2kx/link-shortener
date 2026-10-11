# Link Shortener

A portfolio project for creating short links and understanding their activity. Local development offers one complete workspace without login. The AWS public demo exposes limited creation and redirects; management and analytics stay private through SSH.

[Open the live demo](https://shortener.13-49-44-57.sslip.io). Demo destinations are restricted and links expire within 24 hours.

The interface uses a restrained black-and-white palette, self-hosted IBM Plex Sans, clear forms, and accessible chart/table alternatives. Home, Links, and Analytics are separate views. The landing page focuses on creating and copying a short link. All displayed data comes from the local PostgreSQL database; there are no invented live metrics.

## Architecture and AWS hosting plan

See [architecture diagrams](docs/architecture.md) and [AWS provisioning and deployment](docs/aws.md). Terraform provisions EC2 in Stockholm, with encrypted storage and restricted SSH. Caddy serves HTTPS; PostgreSQL and the API stay private on the host.

## Run locally

Use Node.js 22. Copy `.env.example` to `.env`, replace the example database password and cookie secret with random values, and make the password in DATABASE_URL match POSTGRES_PASSWORD. Existing local .env values are preserved when upgrading.

```powershell
npm ci
npm run db:generate
```

Choose one database runtime. Docker is supported:

```powershell
docker compose up -d --wait db
```

If Docker Desktop is unavailable, start the included local PostgreSQL runtime in a separate terminal:

```powershell
npm run db:local
```

The native runtime binds to loopback, creates `shortener` and the separate `shortener_test` database, and keeps data in `.local/postgres`. Do not delete this directory if you want to keep your data. Stop it with Ctrl+C; it can be restarted with the same command. Use only one database runtime on port 55432 at a time.

Then run:

```powershell
npm run db:migrate
npm run dev:api
# In another terminal:
npm run dev:web
```

Open **http://127.0.0.1:5173**. The API uses port 3000. The frontend proxies API and redirect requests to it. Both localhost and 127.0.0.1 are accepted at the configured local origins.

For the built app, Express also serves the frontend from the same origin:

```powershell
npm run build
# With the database running:
npm run dev:api
```

Open **http://127.0.0.1:3000**. With a working Docker engine, `docker compose up --build -d --wait` builds and serves both layers at localhost:3000 and keeps PostgreSQL in a persistent volume. Docker build and isolated container execution pass in Linux CI.

## Three simple views

- **Home:** URL form, optional expiration, and immediate short-link copying. No dashboard metrics load until you open a management view.
- **Links:** inline destination/optional-expiration form, short-link copying, status, pagination, per-link statistics, and deletion confirmation.
- **Analytics:** summary counts, previous-period comparisons, top links, UTC date filters, daily timeline and data table, category breakdowns, cookie coverage, and CSV export.

Loading, empty, validation, connection-error, and clipboard-error states are explicit. Deletion stops redirects but retains history. Destinations remain fixed after creation. Expired links return 410; deleted, disabled, and missing links return 404. There is no account setup journey.

## The system in one diagram

```mermaid
flowchart LR
    U[Local browser] --> W[React frontend]
    W -->|Same-origin requests| API[Express API]
    API -->|Links and analytics| DB[(PostgreSQL)]
    V[Local visitor] -->|GET /r/code| API
```

**Why these pieces exist.** React presents one workspace. Express validates requests and applies link rules. PostgreSQL persists links and analytics. In development Vite proxies requests; in the built app Express serves the frontend. Docker is optional packaging, not a requirement for the native development runtime.

**What can fail.** Database failure affects redirects and API readiness. An unavailable API produces a visible frontend error rather than sample numbers. There is no high-availability or autoscaling setup.

**How it is checked.** API tests cover request boundaries, validation, expiration, retained history, collisions, limits, concurrency, and analytics. Browser tests cover interaction, keyboard access, mobile reflow, real API integration, and automated accessibility.

## Following a link

```mermaid
sequenceDiagram
    participant Visitor
    participant API
    participant DB as PostgreSQL
    Visitor->>API: GET /r/code
    API->>DB: Find destination and availability
    DB-->>API: Link
    alt Deleted, disabled, or missing
        API-->>Visitor: 404
    else Expired
        API-->>Visitor: 410
    else Active
        API-->>Visitor: 302 + Location
        API->>DB: Record event and daily aggregates
    end
```

**Why it works this way.** Redirects need no authentication. Analytics start after the response finishes so a recording failure does not block the visitor. Detailed events, daily counts, and daily-browser hashes update together in a transaction.

**What can fail.** Recording is best effort. A crash or database error after the 302 can lose analytics. Graceful shutdown drains pending writes, and `/api/metrics` exposes recording errors. Refresh the interface after following a link; analytics can briefly lag.

**What a count means.** A recorded redirect is an issued 302, not proof of arrival at the destination. Bots and repeat requests count. The UI labels that distinction.

## Local access boundary

The default API and frontend listeners bind to 127.0.0.1. API requests reject non-local Host headers and unexpected browser origins. Writes require `X-Workspace-Request: 1` to block ordinary cross-origin form submissions. There is no CORS grant, authentication token, or client-side secret. These are local-service protections, not authentication for a public server.

Docker explicitly binds the API inside its container to 0.0.0.0, while publishing the host port only on 127.0.0.1. The public deployment uses Caddy's restricted routes and explicit public-demo mode. Operator management uses authenticated SSH forwarding; never share the full workspace through a public tunnel.

The migration consolidates old link ownership into one workspace and preserves link IDs, codes, and analytics. The legacy User table remains as an internal quota record; it is not an account system. Former admin and `/api/me` routes are removed.

## Turning events into analysis

```mermaid
flowchart LR
    R[Issued redirect] --> E[Detailed event]
    R --> H[Per-link/day browser hash]
    E --> D[Daily aggregate counts]
    H --> D
    D --> UI[Charts, tables, comparisons, CSV]
    E --> P[Details removed after 90 UTC days]
    H --> P
```

Only referrer hostname and derived country/device/browser categories are retained. Raw IPs, full referrer URLs, and raw user-agent strings are not stored. Country lookup is local; private/reserved addresses and IPv6 report unknown. Location data is approximate.

A first-party HttpOnly, SameSite=Lax cookie identifies returning browsers. The first cookie-setting request counts as a redirect but not a unique-browser estimate. Hashes are separated by link and UTC day. `dailyUniqueBrowserSum` sums these estimates; it is not distinct people across the period. Cookie coverage makes missing-cookie uncertainty visible.

Details and daily visitor hashes are kept for 90 UTC days; aggregate counts and breakdowns remain. Retention runs on startup and daily, or with `npm run analytics:retain`. Analytics ranges use UTC dates and an exclusive end date, covering at most 366 days. The default includes today and the previous 29 days.

## API reference

| Method | Path | Purpose |
|---|---|---|
| GET | `/health` | Database readiness |
| GET | `/r/:slug` | Redirect |
| POST | `/api/links` | Create `{originalUrl, expiresAt?}` |
| GET | `/api/links` | Workspace links, including retained history |
| GET | `/api/links/:id` | Link details |
| DELETE | `/api/links/:id` | Disable link while preserving history |
| GET | `/api/links/:id/stats` | Per-link analytics |
| GET | `/api/analytics` | Workspace analytics |
| GET | `/api/analytics/export` | Daily CSV |
| GET | `/api/metrics` | Per-process operational counters |

Local development endpoints are unauthenticated. Public deployment exposes only creation and redirects; management endpoints are blocked. POST and DELETE require the workspace header, which is not authentication. Local creation allows ten links per minute and 100 active links; public mode adds the limits documented in [AWS operations](docs/aws.md). Destinations must have no embedded credentials or raw control characters. Bodies are limited to 8 KiB. List parameters: limit 1-100, offset 0-100000. Analytics: `from=YYYY-MM-DD&to=YYYY-MM-DD`.

## Verification

The API suite clears application records only in a database named shortener_test. It refuses other database names. On the native runtime, use the same local credentials and port from DATABASE_URL but replace the database name with shortener_test. Docker's test profile instead uses the fixed test credentials and port 55433.

```powershell
docker compose --profile test up -d --wait test-db
$env:DATABASE_URL = 'postgresql://shortener:test-only-password@localhost:55433/shortener_test'
$env:TEST_DATABASE_URL = $env:DATABASE_URL
npm exec -w apps/api -- prisma migrate deploy
npm test
npm run typecheck
npm run build
npm exec -w apps/web -- playwright install chromium
npm run test:web
npm audit --audit-level=moderate
```

To include the real integration browser check, run the local API, set `$env:LIVE_API = '1'`, and run `npm run test:web`. Set `$env:APP_URL = 'http://127.0.0.1:3000'` to check the built frontend served by Express instead of the Vite server. The real browser check creates and soft-deletes its own fixture, leaving its small history visible.

Automated axe checks target WCAG 2.2 AA, supplemented by keyboard, responsive, focus, and visual checks. Passing these checks does not certify full WCAG conformance; assistive-technology testing remains a separate step.

## Load testing and future plans

The companion Python traffic CLI runs separately from this server. See [integration and API contract](docs/load-testing.md) and [future scaling experiments](docs/scaling.md) for workload definitions and the proposed 100, 1,000 and 10,000 concurrent-user levels. No capacity claim is made for those levels yet. Caching, separate analytics workers, replicas and eventual sharding will be evaluated against measured bottlenecks.

Capacity tests use an isolated lab or reviewed test deployment. The public portfolio's protective limits make it unsuitable for saturation testing; quota rejection is reported separately from server overload.

## DevOps local lab

See [the local lab runbook](docs/local-lab.md) for Terraform provisioning, health monitoring, a controlled outage, backup restoration and evidence. The initial [Linux CI run](https://github.com/Adriany2kx/link-shortener/actions/runs/38101835728) passed both application checks and the recovery drill. See [operations](docs/operations.md) for logging and backup details.
