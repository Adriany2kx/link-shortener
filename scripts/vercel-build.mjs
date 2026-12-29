import { execSync } from "node:child_process";

const run = (command, env = {}) => execSync(command, { stdio: "inherit", env: { ...process.env, ...env } });

run("npm run db:generate");
// Migrations need a direct connection. Previews share the database, so only production changes it.
if (process.env.VERCEL_ENV === "production")
  run("npm run db:migrate -w apps/api", { DATABASE_URL: process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL });
run("npm run build -w apps/api");
run("npm run build -w apps/web", { VITE_PUBLIC_DEMO: "true" });
