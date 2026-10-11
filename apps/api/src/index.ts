import { z } from "zod";
import { db } from "./db.js";
import { readConfig } from "./config.js";
import { createApp } from "./app.js";
import { retainAnalytics } from "./analytics.js";
import { logError } from "./errors.js";
import { WORKSPACE_ID } from "./workspace.js";
import { existsSync } from "node:fs";
import path from "node:path";
const config = readConfig();
const port = z.coerce
  .number()
  .int()
  .min(1)
  .max(65535)
  .default(3000)
  .parse(process.env.PORT);
await db.$connect();
await db.user.upsert({
  where: { id: WORKSPACE_ID },
  create: { id: WORKSPACE_ID },
  update: {},
});
const webDirectory = path.resolve(import.meta.dirname, "../../web/dist");
const { app, drain } = createApp({
  db,
  config,
  ...(existsSync(webDirectory) ? { webDirectory } : {}),
});
const server = app.listen(port, config.bindHost, () => {
  console.info(JSON.stringify({ event: "server_started", port }));
});
const retention = setInterval(
  () => {
    void retainAnalytics(db).catch((error) =>
      logError("retention_failure", error),
    );
  },
  24 * 60 * 60 * 1000,
);
retention.unref();
void retainAnalytics(db).catch((error) => logError("retention_failure", error));
let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  clearInterval(retention);
  const deadline = setTimeout(() => {
    logError("shutdown_timeout", new Error());
    process.exit(1);
  }, 30_000);
  deadline.unref();
  await new Promise<void>((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
  await drain();
  await db.$disconnect();
  clearTimeout(deadline);
}
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => {
    void stop().catch((error) => {
      logError("shutdown_failure", error);
      process.exit(1);
    });
  });
