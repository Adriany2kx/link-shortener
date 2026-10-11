---
status: superseded by ADR-0004
---

# Use managed identity with API authorization

Auth0 handles signup and credentials, while Express verifies access tokens and enforces link ownership, suspension, and administrator permissions. Auth0 fits the independent PostgreSQL/Prisma backend; Supabase Auth was considered but its database integration is not needed for this architecture. Auth0 roles are trusted only through configured namespaced claims, creating a documented dependency on the supplied post-login Action.
