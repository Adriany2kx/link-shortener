# Replace managed identity with a local portfolio workspace

The creator chose a single-user skills demonstration with no authentication, accounts, or administrator interface. Both the API and frontend bind to loopback by default; the frontend proxies API requests on the same origin. Live links and analytics persist in PostgreSQL. Keep browser cross-origin write protections and reject non-local Host headers to reduce local-service abuse.

Existing link and analytics history is preserved by moving ownership to one internal workspace record. The legacy User table remains as the quota record to avoid destructive schema changes; it no longer represents authenticated identities. This replaces ADR-0003 for the current local application. Public deployment and remote traffic generation are outside this version and require a new access decision.
