import { readFileSync } from "node:fs";
import express from "express";
import { beforeAll, beforeEach, afterAll, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { PrismaClient } from "@prisma/client";
import { createApp } from "../src/app.js";
import { WORKSPACE_ID } from "../src/workspace.js";
import { createLink as createStoredLink } from "../src/links.js";
import { recordRedirect, retainAnalytics } from "../src/analytics.js";
const url = process.env.TEST_DATABASE_URL;
if (!url || new URL(url).pathname !== "/shortener_test")
  throw new Error("Use a dedicated shortener_test database");
const db = new PrismaClient({ datasources: { db: { url } } });
const config = {
  publicBaseUrl: "http://localhost:3000",
  webOrigin: "http://localhost:5173",
  cookieSecret: "test-secret-of-at-least-thirty-two-characters",
  bindHost: "127.0.0.1",
};
const { app, drain } = createApp({ db, config, countryLookup: () => "GB" });
const create = (input: Record<string, unknown> = {}) =>
  request(app)
    .post("/api/links")
    .set("X-Workspace-Request", "1")
    .send({ originalUrl: "https://example.org/a?x=1", ...input });
beforeAll(async () => {
  await db.$connect();
});
beforeEach(async () => {
  await drain();
  await db.adminAction.deleteMany();
  await db.dailyStat.deleteMany();
  await db.dailyVisitor.deleteMany();
  await db.redirectEvent.deleteMany();
  await db.link.deleteMany();
  await db.user.deleteMany();
  await db.user.create({ data: { id: WORKSPACE_ID } });
});
afterAll(async () => {
  await drain();
  await db.$disconnect();
});
describe("single local workspace", () => {
  it("enforces the daily public-demo quota transactionally", async () => {
    await db.link.createMany({ data: Array.from({ length: 100 }, (_, i) => ({ ownerId: WORKSPACE_ID, slug: `demo-limit-${i}`, originalUrl: "https://example.org" })) });
    await expect(createStoredLink(db, WORKSPACE_ID, { originalUrl: "https://example.org" }, undefined, true)).rejects.toMatchObject({ status: 429 });
  });
  it("creates and lists links with no authentication, then redirects", async () => {
    const result = await create();
    expect(result.status).toBe(201);
    expect(result.body.ownerId).toBe(WORKSPACE_ID);
    expect((await request(app).get("/api/links")).body.total).toBe(1);
    const response = await request(app).get(`/r/${result.body.slug}`);
    expect(response.status).toBe(302);
    expect(response.headers.location).toBe("https://example.org/a?x=1");
    await drain();
    expect(await db.redirectEvent.count()).toBe(1);
  });
  it("validates destinations and rejects raw control characters", async () => {
    for (const originalUrl of [
      "javascript:alert(1)",
      "ftp://example.org",
      "not a URL",
      "https://user:pass@example.org",
      "https://example.org/\r\nInjected: yes",
    ])
      expect((await create({ originalUrl })).status).toBe(400);
    expect((await create({ customSlug: "mine" })).status).toBe(400);
  });
  it("rejects past expiry and stops expired links without recording", async () => {
    expect((await create({ expiresAt: "2020-01-01T00:00:00Z" })).status).toBe(
      400,
    );
    const result = await create();
    await db.link.update({
      where: { id: result.body.id },
      data: { expiresAt: new Date() },
    });
    expect((await request(app).get(`/r/${result.body.slug}`)).status).toBe(410);
    await drain();
    expect(await db.redirectEvent.count()).toBe(0);
  });
  it("preserves history and codes after deletion", async () => {
    const result = await create();
    await request(app).get(`/r/${result.body.slug}`);
    await drain();
    expect(
      (
        await request(app)
          .delete(`/api/links/${result.body.id}`)
          .set("X-Workspace-Request", "1")
      ).status,
    ).toBe(204);
    expect((await request(app).get(`/r/${result.body.slug}`)).status).toBe(404);
    expect(await db.link.count()).toBe(1);
    expect(await db.redirectEvent.count()).toBe(1);
    expect(
      (await request(app).get(`/api/links/${result.body.id}/stats`)).body.totals
        .redirects,
    ).toBe(1);
  });
  it("returns 404 for missing resources and validates pagination", async () => {
    expect((await request(app).get("/r/unknown")).status).toBe(404);
    expect((await request(app).get("/api/links/missing")).status).toBe(404);
    expect((await request(app).get("/api/links?limit=101")).status).toBe(400);
  });
  it("enforces the creation limit under concurrency", async () => {
    const results = await Promise.all(
      Array.from({ length: 12 }, () => create()),
    );
    expect(results.filter((r) => r.status === 201)).toHaveLength(10);
    expect(results.filter((r) => r.status === 429)).toHaveLength(2);
    expect(await db.link.count()).toBe(10);
  });
  it("enforces active-link limits and excludes deleted links", async () => {
    await db.link.createMany({
      data: Array.from({ length: 100 }, (_, i) => ({
        ownerId: WORKSPACE_ID,
        slug: `seed-${i}`,
        originalUrl: "https://example.org",
      })),
    });
    expect((await create()).status).toBe(409);
    await db.link.update({
      where: { slug: "seed-1" },
      data: { deletedAt: new Date() },
    });
    expect((await create()).status).toBe(201);
  });
  it("retries code collisions without consuming a creation", async () => {
    const result = await create();
    let attempts = 0;
    const link = await createStoredLink(
      db,
      WORKSPACE_ID,
      { originalUrl: "https://example.org/second" },
      () => (++attempts === 1 ? result.body.slug : "fresh-code"),
    );
    expect(link.slug).toBe("fresh-code");
    expect(
      (await db.user.findUniqueOrThrow({ where: { id: WORKSPACE_ID } }))
        .creations,
    ).toBe(2);
  });
});
describe("analytics", () => {
  it("counts returning cookies and retains hostname only", async () => {
    const result = await create();
    const agent = request.agent(app);
    for (let i = 0; i < 3; i++) {
      await agent
        .get(`/r/${result.body.slug}`)
        .set("Referer", "https://news.example/story?secret=hidden")
        .set(
          "User-Agent",
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        );
      await drain();
    }
    const stat = await db.dailyStat.findFirstOrThrow({
      where: { dimension: "total" },
    });
    expect(stat.redirects).toBe(3);
    expect(stat.cookieRedirects).toBe(2);
    expect(stat.uniqueBrowsers).toBe(1);
    const event = await db.redirectEvent.findFirstOrThrow();
    expect(event.referrer).toBe("news.example");
    expect(event.country).toBe("GB");
    expect(event).not.toHaveProperty("ip");
  });
  it("records concurrent increments atomically", async () => {
    const result = await create();
    await Promise.all(
      Array.from({ length: 20 }, () =>
        request(app)
          .get(`/r/${result.body.slug}`)
          .set("Cookie", "visitor=12345678-1234-4234-8234-123456789abc"),
      ),
    );
    await drain();
    const stat = await db.dailyStat.findFirstOrThrow({
      where: { dimension: "total" },
    });
    expect(stat.redirects).toBe(20);
    expect(stat.uniqueBrowsers).toBe(1);
  });
  it("serves summaries, top links, comparisons, and CSV without tokens", async () => {
    const result = await create();
    await request(app).get(`/r/${result.body.slug}`);
    await drain();
    const stats = await request(app).get("/api/analytics");
    expect(stats.body.totals.redirects).toBe(1);
    expect(stats.body.previous.redirects).toBe(0);
    expect(stats.body.topLinks[0].linkId).toBe(result.body.id);
    expect((await request(app).get("/api/analytics/export")).text).toContain(
      result.body.id,
    );
    expect((await request(app).get("/api/analytics?from=invalid")).status).toBe(
      400,
    );
  });
  it("redirects even if recording fails, and exposes operational errors", async () => {
    const result = await create();
    await db.$executeRawUnsafe(
      'ALTER TABLE "RedirectEvent" ADD CONSTRAINT "test_fail_event" CHECK (false) NOT VALID',
    );
    try {
      expect((await request(app).get(`/r/${result.body.slug}`)).status).toBe(
        302,
      );
      await drain();
      expect(
        (await request(app).get("/api/metrics")).body.analyticsRecordingErrors,
      ).toBeGreaterThan(0);
    } finally {
      await db.$executeRawUnsafe(
        'ALTER TABLE "RedirectEvent" DROP CONSTRAINT "test_fail_event"',
      );
    }
  });
  it("purges details after ninety days but keeps historical aggregates", async () => {
    const result = await create();
    const data = {
      country: "GB",
      device: "desktop",
      browser: "Firefox",
      referrer: "unknown",
      visitor: "12345678-1234-4234-8234-123456789abc",
    };
    await recordRedirect(
      db,
      result.body.id,
      data,
      config.cookieSecret,
      new Date("2026-06-01T12:00:00Z"),
    );
    await recordRedirect(
      db,
      result.body.id,
      data,
      config.cookieSecret,
      new Date("2026-10-09T12:00:00Z"),
    );
    const retained = await retainAnalytics(
      db,
      new Date("2026-10-10T12:00:00Z"),
    );
    expect(retained.events).toBe(1);
    expect(retained.visitors).toBe(1);
    expect(
      (
        await db.dailyStat.aggregate({
          where: { dimension: "total" },
          _sum: { redirects: true },
        })
      )._sum.redirects,
    ).toBe(2);
  });
  it("reports daily browser sums honestly across dates", async () => {
    const result = await create();
    const data = {
      country: "GB",
      device: "mobile",
      browser: "Safari",
      referrer: "unknown",
      visitor: "12345678-1234-4234-8234-123456789abc",
    };
    for (const day of ["2026-10-01", "2026-10-02"])
      await recordRedirect(
        db,
        result.body.id,
        data,
        config.cookieSecret,
        new Date(`${day}T12:00:00Z`),
      );
    const stats = await request(app).get(
      "/api/analytics?from=2026-10-01&to=2026-10-03",
    );
    expect(stats.body.totals.dailyUniqueBrowserSum).toBe(2);
    expect(stats.body.timeline).toHaveLength(2);
    expect(stats.body.notes.join(" ")).toContain("not distinct people");
  });
});

describe("preservation migration", () => {
  it("retains old links and analytics when merging into the local workspace", async () => {
    await db.user.create({ data: { id: "legacy-user" } });
    const old = await db.link.create({
      data: {
        ownerId: "legacy-user",
        slug: "legacy-code",
        originalUrl: "https://example.org/history",
      },
    });
    await recordRedirect(
      db,
      old.id,
      {
        country: "GB",
        browser: "Firefox",
        device: "desktop",
        referrer: "unknown",
        visitor: undefined,
      },
      config.cookieSecret,
    );
    const sql = readFileSync(
      new URL(
        "../prisma/migrations/20261011010000_single_workspace/migration.sql",
        import.meta.url,
      ),
      "utf8",
    );
    for (const statement of sql.split(";").filter((text) => text.trim()))
      await db.$executeRawUnsafe(statement);
    const merged = await db.link.findUniqueOrThrow({ where: { id: old.id } });
    expect(merged.ownerId).toBe(WORKSPACE_ID);
    expect(merged.slug).toBe("legacy-code");
    expect(await db.redirectEvent.count()).toBe(1);
    expect(
      (await request(app).get(`/api/links/${old.id}/stats`)).body.totals
        .redirects,
    ).toBe(1);
  });
});

describe("Vercel entry point", () => {
  it("serves the public demo, keeps management private and records the visitor's country", async () => {
    Object.assign(process.env, { DATABASE_URL: url, PUBLIC_DEMO: "true", PUBLIC_BASE_URL: "https://demo.example", WEB_ORIGIN: "https://demo.example", COOKIE_SECRET: config.cookieSecret });
    const { default: handler } = await import("../src/vercel.js");
    const demo = express().use((req, res) => { void handler(req, res); });
    const made = await request(demo).post("/api/links").set("X-Forwarded-Host", "demo.example").set("X-Workspace-Request", "1").send({ originalUrl: "https://example.org" });
    expect(made.status).toBe(201);
    expect(made.body.shortUrl).toBe(`https://demo.example/r/${made.body.slug}`);
    expect((await request(demo).get("/api/links").set("X-Forwarded-Host", "demo.example")).status).toBe(403);
    expect((await request(demo).get(`/r/${made.body.slug}`).set("X-Forwarded-Host", "other.example")).status).toBe(403);
    expect((await request(demo).get(`/r/${made.body.slug}`).set("X-Forwarded-Host", "demo.example").set("X-Vercel-IP-Country", "FR")).status).toBe(302);
    await vi.waitFor(async () => expect((await db.redirectEvent.findFirst())?.country).toBe("FR"));
  });
});
