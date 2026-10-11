import assert from "node:assert/strict";
import path from "node:path";
import fs from "node:fs";
import EmbeddedPostgres from "embedded-postgres";

const target = new URL(process.env.DATABASE_URL ?? "");
assert.ok(
  ["localhost", "127.0.0.1"].includes(target.hostname),
  "Local database startup requires a loopback DATABASE_URL",
);
assert.equal(
  target.pathname,
  "/shortener",
  "Local runtime uses the shortener database",
);
assert.ok(
  target.username && target.password,
  "Configure the database user and password in .env",
);
const directory = path.resolve(".local/postgres");
const pg = new EmbeddedPostgres({
  databaseDir: directory,
  user: decodeURIComponent(target.username),
  password: decodeURIComponent(target.password),
  port: Number(target.port || 5432),
  persistent: true,
  postgresFlags: ["-h", "127.0.0.1"],
  onLog: () => {},
  onError: (error) => console.error(String(error)),
});
if (!fs.existsSync(path.join(directory, "PG_VERSION"))) await pg.initialise();
await pg.start();
for (const database of ["shortener", "shortener_test"]) {
  try {
    await pg.createDatabase(database);
  } catch (error) {
    if (
      !error ||
      typeof error !== "object" ||
      !("code" in error) ||
      error.code !== "42P04"
    )
      throw error;
  }
}
console.info(
  `Local PostgreSQL ready on ${target.hostname}:${target.port || 5432}; persistent data: .local/postgres`,
);
const keepAlive = setInterval(() => {}, 60_000);
let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  clearInterval(keepAlive);
  await pg.stop();
}
process.on("SIGINT", () => {
  void stop();
});
process.on("SIGTERM", () => {
  void stop();
});
