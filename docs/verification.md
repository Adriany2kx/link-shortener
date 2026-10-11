# Verification record

Current scope: single-user, local-only frontend and API with no authentication. Verified on 11 October 2026.

- 24 API tests passed against the separate shortener_test PostgreSQL 18 database.
- Data-preserving migration test confirmed that legacy link IDs, codes, and redirect analytics survive consolidation into one workspace.
- Loopback Host checks, cross-origin rejection, and write-header checks passed; account and admin endpoints return 404.
- Six browser tests passed against the built frontend served by Express, including a real PostgreSQL-backed create/redirect/analytics/delete flow and real CSV download.
- Browser coverage includes copying, past-expiration validation, deletion confirmation, initial Cancel focus, forward dialog focus containment, Escape cancellation, skip-link keyboard focus, and mobile reflow at 375 and 320 CSS pixels.
- Automated axe checks found zero violations for the tested Home, Links, Analytics, populated chart, and deletion-dialog states using WCAG 2.2 AA tags. This is not a conformance certification; screen-reader and broader assistive-technology testing remain unverified.
- Workspace TypeScript checks and API/frontend production builds passed.
- Dependency audit reported zero vulnerabilities after adding the frontend and local database runtime.
- Native PostgreSQL is running on loopback port 55432 with data in .local/postgres. The API runs on loopback port 3000; Vite runs on port 5173. Built UI is available at http://127.0.0.1:3000.
- Desktop and mobile real-data screenshots were visually inspected. Browser-check fixtures are soft-deleted and their small analytics history remains visible by design.

Not verified: Docker image execution, container restart persistence, native crash/restart recovery, logical backup/restore, hosted GitHub CI execution, cloud deployment, remote load tests, or capacity under load. Compose's loopback configuration is retained; Docker Desktop previously failed during inference-service startup. Frontend work was completed directly in code after the creator cancelled Figma usage.

The README, current design, glossary, ADR-0004, frontend plan, and traffic-tool handoff reflect the simplified local application. Historical PLAN.md and superseded authentication ADR remain as historical records.

## Landing and restrained motion verification

The landing page, immediate short-link result, removed sidebar/footer/logo treatment, and plain top navigation passed regression checks. Desktop and mobile landing screenshots were inspected. Magic UI MCP registration and its live getRegistryItem query were verified. Browser checks confirm that result/dialog feedback uses opacity only and reduced-motion disables animations and transitions. No frontend animation runtime dependency was added.
