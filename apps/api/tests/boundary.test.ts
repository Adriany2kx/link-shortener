import { describe, it, expect } from "vitest";
import request from "supertest";
import { PrismaClient } from "@prisma/client";
import { createApp } from "../src/app.js";
const db = new PrismaClient();
const config = {
  issuer: "https://test.auth0.com/",
  audience: "test",
  namespace: "https://test/claims",
  publicBaseUrl: "http://localhost:3000",
  webOrigin: "http://localhost:5173",
  cookieSecret: "a-long-test-secret-with-32-characters",
  bindHost: "127.0.0.1",
};
const { app } = createApp({ db, config });
describe("public demo boundary", () => {
  const { app: demo } = createApp({ db, config: { ...config, publicDemo: true, publicBaseUrl: "https://demo.example", webOrigin: "https://demo.example" } });
  it("keeps management private even with the workspace header", async () => {
    for (const path of ["/api/links", "/api/analytics", "/api/metrics", "/health"])
      expect((await request(demo).get(path).set("Host", "demo.example").set("X-Workspace-Request", "1")).status).toBe(403);
    expect((await request(demo).delete("/api/links/id").set("Host", "demo.example").set("X-Workspace-Request", "1")).status).toBe(403);
  });
  it("limits creation attempts without accessing storage", async () => {
    for (let attempt = 0; attempt < 3; attempt++)
      expect((await request(demo).post("/api/links").set("Host", "demo.example").set("X-Workspace-Request", "1").send({ originalUrl: "https://evil.example" })).status).toBe(400);
    expect((await request(demo).post("/api/links").set("Host", "demo.example").set("X-Workspace-Request", "1").send({ originalUrl: "https://example.org" })).status).toBe(429);
  });
});
describe("local workspace boundary", () => {
  it("rejects non-local Host headers before touching storage", async () => {
    expect(
      (await request(app).get("/api/links").set("Host", "evil.example")).status,
    ).toBe(403);
  });
  it("rejects cross-origin reads and writes", async () => {
    expect(
      (
        await request(app)
          .get("/api/analytics")
          .set("Origin", "https://evil.example")
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .delete("/api/links/id")
          .set("Origin", "https://evil.example")
          .set("X-Workspace-Request", "1")
      ).status,
    ).toBe(403);
  });
  it("requires a custom header on writes to block browser form submissions", async () => {
    expect(
      (
        await request(app)
          .post("/api/links")
          .send({ originalUrl: "https://example.org" })
      ).status,
    ).toBe(403);
  });
  it("has no account or administrator endpoints", async () => {
    expect((await request(app).get("/api/admin/users")).status).toBe(404);
    expect((await request(app).get("/api/me")).status).toBe(404);
  });
});
