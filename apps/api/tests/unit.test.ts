import { describe, expect, it } from "vitest";
import { dateRange, csvCell, utcDay } from "../src/analytics.js";
import { readConfig } from "../src/config.js";
import { lookupCountry } from "../src/geo.js";
import { demoInput } from "../src/public-demo.js";
describe("public demo destinations", () => {
  it("restricts destinations and forces a short expiration", () => {
    const input = demoInput({ originalUrl: "https://github.com/example" });
    expect(input.expiresAt.getTime()).toBeLessThanOrEqual(Date.now() + 86400000);
    for (const originalUrl of ["https://evil.example", "http://github.com", "https://github.com.evil.example"])
      expect(() => demoInput({ originalUrl })).toThrow();
    expect(() => demoInput({ originalUrl: "https://github.com", expiresAt: new Date(Date.now() + 2 * 86400000) })).toThrow();
  });
});
describe("analytics boundaries", () => {
  it("uses UTC day boundaries and exclusive end dates", () => {
    expect(utcDay(new Date("2026-10-10T23:30:00-04:00")).toISOString()).toBe(
      "2026-10-11T00:00:00.000Z",
    );
    expect(
      dateRange({ from: "2026-10-01", to: "2026-10-02" }).to.toISOString(),
    ).toBe("2026-10-02T00:00:00.000Z");
    expect(() => dateRange({ from: "2026-10-02", to: "2026-10-01" })).toThrow();
    expect(() => dateRange({ from: "2020-01-01", to: "2026-10-01" })).toThrow();
  });
  it("escapes CSV quotes and prevents spreadsheet formula execution", () => {
    expect(csvCell('a"b')).toBe('"a""b"');
    for (const value of ["=SUM(1,2)", "+1", "-1", "@cmd", "  =1"])
      expect(csvCell(value)).toContain("'");
  });
  it("performs a real local country lookup without transmitting an IP externally", async () => {
    expect(await lookupCountry("8.8.8.8")).toBe("US");
    for (const ip of [
      "127.0.0.1",
      "10.1.2.3",
      "192.168.1.1",
      "172.16.0.1",
      "::1",
      "invalid",
    ])
      expect(await lookupCountry(ip)).toBe("unknown");
    expect(await lookupCountry("::ffff:8.8.8.8")).toBe("US");
  });
});
describe("configuration", () => {
  const env = {
    PUBLIC_BASE_URL: "http://localhost:3000",
    COOKIE_SECRET: "long-random-test-secret-more-than-32-chars",
  };
  it("accepts local development configuration", () => {
    expect(readConfig(env).publicBaseUrl).toBe("http://localhost:3000");
  });
  it("allows an explicit HTTPS public demo configuration", () => {
    expect(readConfig({ ...env, PUBLIC_DEMO: "true", PUBLIC_BASE_URL: "https://demo.example" }).publicBaseUrl).toBe("https://demo.example");
  });
  it("rejects non-local origins and short cookie secrets", () => {
    for (const extra of [
      { PUBLIC_BASE_URL: "https://public.example" },
      { COOKIE_SECRET: "short" },
      { PUBLIC_BASE_URL: "https://user:password@example.org" },
    ]) {
      expect(() => readConfig({ ...env, ...extra })).toThrow();
    }
  });
});
