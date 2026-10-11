# Local setup

Use Node.js 22 and Docker, or the included native PostgreSQL runtime. Copy `.env.example` to `.env`; replace the password and cookie secret with random values and keep DATABASE_URL/POSTGRES_PASSWORD consistent.

With Docker: `docker compose up --build -d --wait`. Open http://127.0.0.1:3000. Data persists in the Docker volume; never delete it casually.

For native development:

```powershell
npm ci
npm run db:generate
npm run db:local     # Keep running in a separate terminal.
npm run db:migrate
npm run dev:api      # Separate terminal, port 3000.
npm run dev:web      # Separate terminal, port 5173.
```

The native data lives in `.local/postgres`. Both database options use port 55432: run only one. Local management needs no login. Writes require `X-Workspace-Request: 1`; only loopback hosts and configured origins are accepted.

## Application flow

![Application request flow](diagrams/system.svg)

Express serves the built React app, validates creation, and looks up slugs through Prisma/PostgreSQL. Active links issue 302; expired links return 410; missing/deleted links return 404. Analytics record after the response and can lag or be lost on failure. Deletion preserves history.

`GET /health` checks the database. `/api/metrics` exposes process counters, pending analytics and uptime. `/api/links` supports POST/list; `/api/links/:id` supports details/DELETE; `/api/links/:id/stats` and `/api/analytics` provide analysis. Public hosting restricts these routes; see [AWS](aws.md).

Detailed events and daily browser hashes are retained for 90 UTC days; aggregates remain. A redirect count means an issued response, not confirmed arrival. Daily browser estimates are not distinct people across a period. Raw IPs and full referrers are not stored. Run retention manually with `npm run analytics:retain`.

## Backup

```powershell
New-Item -ItemType Directory -Force backups
docker compose exec -T db pg_dump -U shortener -d shortener -Fc --file=/tmp/shortener.dump
docker compose cp db:/tmp/shortener.dump backups/shortener.dump
```

Restore into a separate database and verify data and redirects before using it. Do not copy a live PostgreSQL data directory as a backup. [Testing](testing.md) includes the isolated recovery drill.
