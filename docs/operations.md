# Operations

## Local runtime

The API and frontend bind to loopback. Use either Docker's PostgreSQL service or npm run db:local, which uses persistent .local/postgres data. They share the configured database port and must not run simultaneously. Keep .env, .local, backups, and browser-test artifacts out of Git and Docker build contexts.

GET /health reports database readiness. GET /api/metrics exposes process uptime, request/error counts, issued redirects, analytics recording errors, country lookup errors, and pending recordings. There is no administrator credential. Logs include request ID, method, status, and duration without destination URLs, IPs, or headers.

The API drains analytics during graceful shutdown, with a 30-second deadline. Recording can still be lost on forced termination or database failure. Retention runs on startup and daily, with a database advisory lock preventing overlapping cleanup transactions.

## Backup and recovery

Back up PostgreSQL data, not just builds. The following logical backup/restore procedure is for Docker and remains unverified in this environment. Restore into a separate database instead of overwriting live data.

```powershell
New-Item -ItemType Directory -Force backups
docker compose exec -T db pg_dump -U shortener -d shortener --file=/tmp/shortener-backup.sql
docker compose cp db:/tmp/shortener-backup.sql backups/shortener-backup.sql
docker compose exec -T db createdb -U shortener shortener_restore
docker compose exec -T db psql -v ON_ERROR_STOP=1 -U shortener -d shortener_restore --file=/tmp/shortener-backup.sql
docker compose exec -T db psql -U shortener -d shortener_restore -c 'SELECT COUNT(*) FROM "Link";'
```

Compare restored links, migration history, and daily aggregates, then exercise a restored link with a separately configured local API. The native runtime's data directory is not a substitute for a consistent live backup: do not copy its files while PostgreSQL is running and call that verified recovery.

## Deployment boundary

This version has no authentication and is approved for local use only. Keep API, frontend, and database ports on loopback. Docker sets BIND_HOST=0.0.0.0 only inside its container and publishes the host port on 127.0.0.1. Local Host/Origin/header checks are not an authentication scheme for a public server.

A public portfolio demo, remote load generator, tunnel, or AWS deployment needs a new access model and isolated data decision. There is no verified cloud deployment, autoscaling, durable queue, or capacity measurement. Docker Desktop previously failed during inference-service startup; native PostgreSQL supplies the tested local runtime. Container execution and the isolated backup-recovery drill passed in Linux CI. See aws.md for private operator deployment; public access remains disabled.
