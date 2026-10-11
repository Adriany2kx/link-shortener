# Current design

The agreed project is a single-user, local-only portfolio application with no authentication in either layer. This replaces the former managed-identity/multi-user scope and the historical root PLAN.md. See frontend-plan.md and ADR-0004 for the decision and implementation sequence.

- React/TypeScript/Vite interface with Home, Links, and Analytics; restrained monochrome styling and self-hosted IBM Plex Sans.
- Express API, PostgreSQL/Prisma persistence, optional Docker, optional native PostgreSQL runtime with data under .local/postgres.
- Loopback listeners, local Host checks, configured local Origin checks, custom-header protection for writes, and same-origin API access.
- No Auth0, sign-in/signup, administrator endpoints, or identity tokens.
- A single internal workspace quota record. Migration preserves old links and analytics while consolidating their ownership; no historical records are erased.
- Inline link creation, optional expiry, generated codes, fixed destinations, copying, deletion confirmation, and retained history.
- Ten creations per minute and 100 active links in the shared workspace. Creation checks are transactionally serialised.
- Real analytics: UTC date ranges, previous-period comparisons, activity timeline and table, top links, country/device/browser/referrer breakdowns, daily-browser estimates and coverage, CSV export.
- Best-effort recording after issuing redirects; graceful shutdown drains pending writes and /api/metrics exposes errors. Raw IPs and user-agent strings are not retained.
- Detail retention 90 UTC days; daily aggregates remain. Daily browser estimates are per-link/day, not unique people across a period.
- Local-only synthetic seeder for an isolated empty shortener_demo database; the regular frontend uses real data.
- Explicit loading/empty/error states, semantic forms/tables, keyboard focus, reduced-motion treatment, responsive layouts, and automated accessibility checks.

The API can serve the built frontend at localhost:3000. Vite serves development UI at localhost:5173 and proxies requests. Docker publishes host ports only on loopback. Cloud deployment, remote load generation, public demo access, production monitoring, and backup recovery are not claimed as completed.
