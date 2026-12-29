import { waitUntil } from "@vercel/functions";
import type { Request, Response } from "express";
import { retainAnalytics } from "./analytics.js";
import { createApp } from "./app.js";
import { readConfig } from "./config.js";
import { db } from "./db.js";
import { logError } from "./errors.js";
import { WORKSPACE_ID } from "./workspace.js";

const { app, drain } = createApp({
  db,
  config: readConfig(),
  countryLookup: (_ip, req) => req.get("x-vercel-ip-country") ?? "unknown",
});
// Vercel's proxy sets the client address and host, and overwrites any sent by the client.
app.set("trust proxy", 1);

const ready = db.user.upsert({
  where: { id: WORKSPACE_ID },
  create: { id: WORKSPACE_ID },
  update: {},
});
ready.catch((error: unknown) => logError("workspace_setup_failure", error));
// There is no long-running process here, so old analytics are cleared when an instance starts.
waitUntil(
  ready.then(() => retainAnalytics(db)).catch((error: unknown) => logError("retention_failure", error)),
);

export default async function handler(req: Request, res: Response): Promise<void> {
  await ready;
  // Analytics are recorded after the redirect is sent, so keep the instance awake for them.
  waitUntil(new Promise<void>((resolve) => { res.once("close", resolve); }).then(drain));
  app(req, res);
}
