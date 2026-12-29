import express, { type Request, type ErrorRequestHandler } from "express";
import { Prisma, type PrismaClient } from "@prisma/client";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { parse } from "cookie";
import { UAParser } from "ua-parser-js";
import { lookupCountry } from "./geo.js";
import { z } from "zod";

import type { Config } from "./config.js";
import { WORKSPACE_ID } from "./workspace.js";
import { demoInput } from "./public-demo.js";
import { HttpError, logError } from "./errors.js";
import { createLink, ownedLink, linkInput } from "./links.js";
import {
  dateRange,
  summarize,
  exportStats,
  recordRedirect,
} from "./analytics.js";
interface Options {
  db: PrismaClient;
  config: Config;
  countryLookup?: (ip: string, req: Request) => string | Promise<string>;
  webDirectory?: string;
}
const pageInput = z.object({
  offset: z.coerce.number().int().min(0).max(100_000).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
function param(req: Request, name: string) {
  return z.string().min(1).max(255).parse(req.params[name]);
}
function referrerHost(value: string | undefined) {
  if (!value || value.length > 2048) return "unknown";
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol)
      ? url.hostname.slice(0, 253)
      : "unknown";
  } catch {
    return "unknown";
  }
}
export function createApp({
  db,
  config,
  countryLookup = lookupCountry,
  webDirectory,
}: Options) {
  const app = express();

  const allowedOrigins = new Set(
    [config.publicBaseUrl, config.webOrigin].flatMap((value) => {
      const url = new URL(value);
      const origins = [url.origin];
      for (const host of ["localhost", "127.0.0.1"]) {
        url.hostname = host;
        origins.push(url.origin);
      }
      return origins;
    }),
  );
  const pending = new Set<Promise<void>>();
  const startedAt = Date.now();
  const metrics = {
    requests: 0,
    errors: 0,
    redirectsIssued: 0,
    analyticsRecordingErrors: 0,
    countryLookupErrors: 0,
  };
  app.disable("x-powered-by");
  app.set("trust proxy", false);
  let requestWindow = Date.now();
  let publicRequests = 0;
  let creationWindow = Date.now();
  const creationsByIp = new Map<string, number>();
  app.use((req, res, next) => {
    const requestId = randomUUID();
    const start = performance.now();
    metrics.requests++;
    res.set({
      "X-Request-Id": requestId,
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "no-referrer",
      "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
      "Cache-Control": "no-store",
    });
    if (config.publicBaseUrl.startsWith("https:"))
      res.set("Strict-Transport-Security", "max-age=31536000");
    res.on("finish", () => {
      console.info(
        JSON.stringify({
          level: "info",
          event: "http_request",
          requestId,
          method: req.method,
          status: res.statusCode,
          durationMs: Math.round((performance.now() - start) * 100) / 100,
        }),
      );
    });
    next();
  });
  app.use((req, _res, next) => {
    const publicHost = config.publicDemo && req.hostname === new URL(config.publicBaseUrl).hostname;
    if (publicHost) {
      if (Date.now() - requestWindow >= 60000) { requestWindow = Date.now(); publicRequests = 0; }
      if (++publicRequests > 120) throw new HttpError(429, "DEMO_TRAFFIC", "Demo traffic limit reached. Try in a minute.");
      if (req.method === "POST" && req.path === "/api/links") {
        if (Date.now() - creationWindow >= 3600000) { creationWindow = Date.now(); creationsByIp.clear(); }
        const ip = req.get("x-real-ip") ?? req.ip ?? "unknown";
        const count = creationsByIp.get(ip) ?? 0;
        if (count >= 3 || creationsByIp.size >= 500) throw new HttpError(429, "DEMO_TRAFFIC", "Demo limit: 3 creation attempts per hour.");
        creationsByIp.set(ip, count + 1);
      }
    }
    if (publicHost && req.path.startsWith("/api/") && !(req.method === "POST" && req.path === "/api/links"))
      throw new HttpError(403, "PRIVATE_MANAGEMENT", "Management is private");
    if (publicHost && req.path === "/health")
      throw new HttpError(403, "PRIVATE_MANAGEMENT", "Management is private");
    if (!publicHost && !["localhost", "127.0.0.1", "[::1]"].includes(req.hostname))
      throw new HttpError(403, "LOCAL_ONLY", "This workspace is local only");
    const origin = req.get("origin");
    if (origin && !allowedOrigins.has(origin))
      throw new HttpError(
        403,
        "CROSS_ORIGIN",
        "Cross-origin requests are not allowed",
      );
    if (
      !["GET", "HEAD", "OPTIONS"].includes(req.method) &&
      req.get("x-workspace-request") !== "1"
    )
      throw new HttpError(
        403,
        "WORKSPACE_HEADER",
        "Workspace request header required",
      );
    next();
  });
  app.use(express.json({ limit: "8kb" }));
  app.get("/health", async (_req, res) => {
    try {
      await db.$queryRaw`SELECT 1`;
      res.json({ status: "ok" });
    } catch (error) {
      logError("health_database_failure", error);
      res.status(503).json({ status: "unavailable" });
    }
  });
  app.get("/r/:slug", async (req, res) => {
    const slug = z
      .string()
      .regex(/^[A-Za-z0-9_-]{1,64}$/)
      .parse(req.params.slug);
    const link = await db.link.findUnique({ where: { slug } });
    if (!link || link.deletedAt || link.disabled)
      throw new HttpError(404, "NOT_FOUND", "Link not found");
    if (link.expiresAt && link.expiresAt <= new Date())
      throw new HttpError(410, "EXPIRED", "This link has expired");
    const cookies = parse(req.get("cookie") ?? "");
    const parsedVisitor = z.uuid().safeParse(cookies.visitor);
    const visitor = parsedVisitor.success ? parsedVisitor.data : undefined;
    if (!visitor)
      res.cookie("visitor", randomUUID(), {
        httpOnly: true,
        secure: config.publicBaseUrl.startsWith("https:"),
        sameSite: "lax",
        maxAge: 90 * 86_400_000,
        path: "/r",
      });
    const userAgent = new UAParser(
      (req.get("user-agent") ?? "").slice(0, 512),
    ).getResult();
    const referrer = referrerHost(req.get("referer"));
    const ip = req.ip ?? "";
    const timestamp = new Date();
    res.once("finish", () => {
      if (res.statusCode !== 302) return;
      metrics.redirectsIssued++;
      const task = (async () => {
        let country = "unknown";
        try {
          const found = await countryLookup(ip, req);
          if (/^[A-Z]{2}$/.test(found)) country = found;
        } catch (error) {
          metrics.countryLookupErrors++;
          logError("country_lookup_failure", error);
        }
        await recordRedirect(
          db,
          link.id,
          {
            country,
            device: userAgent.device.type ?? "desktop",
            browser: userAgent.browser.name ?? "unknown",
            referrer,
            visitor,
          },
          config.cookieSecret,
          timestamp,
        );
      })().catch((error) => {
        metrics.analyticsRecordingErrors++;
        logError("analytics_recording_failure", error);
      });
      pending.add(task);
      void task.finally(() => pending.delete(task));
    });
    res.status(302).set("Location", link.originalUrl).end();
  });
  app.post("/api/links", async (req, res) => {
    const parsed = linkInput.parse(req.body);
    const link = await createLink(db, WORKSPACE_ID, config.publicDemo ? demoInput(parsed) : parsed, undefined, config.publicDemo);
    res
      .status(201)
      .json({ ...link, shortUrl: `${config.publicBaseUrl}/r/${link.slug}` });
  });
  app.get("/api/links", async (req, res) => {
    const page = pageInput.parse(req.query);
    const where = { ownerId: WORKSPACE_ID };
    const [links, total] = await Promise.all([
      db.link.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: page.offset,
        take: page.limit,
      }),
      db.link.count({ where }),
    ]);
    res.json({ links, total, ...page });
  });
  app.get("/api/links/:id", async (req, res) => {
    res.json(await ownedLink(db, param(req, "id"), WORKSPACE_ID));
  });
  app.delete("/api/links/:id", async (req, res) => {
    const link = await ownedLink(db, param(req, "id"), WORKSPACE_ID);
    await db.link.updateMany({
      where: { id: link.id, deletedAt: null },
      data: { deletedAt: new Date() },
    });
    res.status(204).end();
  });
  app.get("/api/links/:id/stats", async (req, res) => {
    const link = await ownedLink(db, param(req, "id"), WORKSPACE_ID);
    const range = dateRange(req.query);
    res.json(await summarize(db, { linkId: link.id }, range.from, range.to));
  });
  app.get("/api/analytics", async (req, res) => {
    const range = dateRange(req.query);
    res.json(
      await summarize(
        db,
        { link: { ownerId: WORKSPACE_ID } },
        range.from,
        range.to,
      ),
    );
  });
  app.get("/api/analytics/export", async (req, res) => {
    const range = dateRange(req.query);
    res
      .type("text/csv")
      .set(
        "Content-Disposition",
        'attachment; filename="redirect-analytics.csv"',
      )
      .send(
        await exportStats(
          db,
          { link: { ownerId: WORKSPACE_ID } },
          range.from,
          range.to,
        ),
      );
  });
  app.get("/api/metrics", (_req, res) => {
    res.json({
      ...metrics,
      uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000),
      pendingAnalytics: pending.size,
    });
  });
  if (webDirectory) {
    app.use((req, res, next) => {
      if (!req.path.startsWith("/api") && !req.path.startsWith("/r/"))
        res.set(
          "Content-Security-Policy",
          "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
        );
      next();
    });
    app.use(express.static(webDirectory));
    app.get("/{*path}", (req, res, next) => {
      if (req.path.startsWith("/api") || req.path.startsWith("/r/")) {
        next();
        return;
      }
      res.sendFile(path.join(webDirectory, "index.html"));
    });
  }
  app.use((_req, _res, next) => {
    next(new HttpError(404, "NOT_FOUND", "Route not found"));
  });
  const errorHandler: ErrorRequestHandler = (
    error: unknown,
    _req,
    res,
    _next,
  ) => {
    if (error instanceof HttpError) {
      if (error.status === 429) res.set("Retry-After", "60");
      res
        .status(error.status)
        .json({ error: { code: error.code, message: error.message } });
      return;
    }
    if (error instanceof z.ZodError || error instanceof SyntaxError) {
      res
        .status(400)
        .json({
          error: { code: "INVALID_INPUT", message: "Invalid request input" },
        });
      return;
    }
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2025"
    ) {
      res
        .status(404)
        .json({ error: { code: "NOT_FOUND", message: "Resource not found" } });
      return;
    }
    if (
      error &&
      typeof error === "object" &&
      "type" in error &&
      error.type === "entity.too.large"
    ) {
      res
        .status(413)
        .json({
          error: {
            code: "BODY_TOO_LARGE",
            message: "Request body exceeds 8kb",
          },
        });
      return;
    }
    metrics.errors++;
    logError("request_failure", error);
    res
      .status(500)
      .json({
        error: {
          code: "INTERNAL_ERROR",
          message: "An unexpected error occurred",
        },
      });
  };
  app.use(errorHandler);
  async function drain() {
    while (pending.size) await Promise.all([...pending]);
  }
  return { app, drain };
}
