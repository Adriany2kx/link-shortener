# Frontend design and implementation plan

Status: implemented and locally verified, 11 October 2026. See verification.md for evidence and limits.

## Confirmed scope

- Single-user portfolio workspace for the creator and prospective employers.
- Open directly into the application: no login, signup, account switcher, or administrator UI.
- Polished and restrained black-and-white design, neutral greys, clear typography, minimal motion.
- WCAG 2.2 AA target, verified through browser testing and manual keyboard checks rather than claimed from a visual mockup.
- Link creation with optional expiration, copying, deletion, and historical analysis.
- Analytics include UTC date filters, previous-period comparisons, timelines, top links, country/device/browser/referrer breakdowns, browser-estimate caveats, and CSV export.
- Design directly in code; the creator explicitly cancelled Figma usage. React, TypeScript, and Vite under apps/web.
- No authentication in either layer. Real local-only API, PostgreSQL persistence, and one workspace. Bind API and frontend to loopback; protect writes against cross-origin requests.

## Settled decisions and implementation order

1. Update API tests for anonymous local access and blocked remote/cross-origin requests; remove Auth0 and admin routes, preserve records in a data-preserving ownership migration file.
2. Add apps/web with Home, Links, and Analytics top navigation. Keep backend dev command available as dev:api and add dev:web.
3. Build a landing-first URL form with optional expiration, plus link management on Links, copying feedback, deletion confirmation, and pagination. Keep deleted links visible as history.
4. Build date-filtered analytics, comparisons, accessible chart/table views, breakdowns, top links, and CSV export using real API data. Show explicit empty/loading/error states.
5. Test link creation, redirects and recorded analytics, deletion, expiry validation, keyboard navigation, mobile reflow, and automated accessibility. Run workspace type checks, tests, builds, and dependency audit.

Files: apps/api/src/{app,config,index}.ts and tests; a preservation migration; apps/web/src/{App,api,types}.ts(x) and styles.css; browser tests; package manifests, Docker/Compose, CI, README, and traffic-tool handoff. No cloud deployment or simulated visitor tool is included. WCAG 2.2 AA is the design target, not a conformance claim.



## Simplification and motion pass

Removed sidebar, logo treatment, slogans, and technical footer. Home opens directly to the creation form and immediate copy result. Detailed metrics remain under Analytics, and optional controls use progressive disclosure. Magic UI MCP was registered and queried for the fade pattern; existing CSS provides restrained feedback motion, fully disabled for reduced-motion preferences.
