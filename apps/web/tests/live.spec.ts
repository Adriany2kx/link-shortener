import { readFileSync } from "node:fs";
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { linkSchema } from "../src/api";
test("real local API creates a link, records a redirect, and preserves deleted history", async ({
  page,
}) => {
  test.skip(
    !process.env.LIVE_API,
    "Enable LIVE_API with the real local API running",
  );
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Shorten a link", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Loading workspace…", { exact: true }),
  ).toHaveCount(0);
  await page.setViewportSize({ width: 1102, height: 930 });
  await page.screenshot({
    path: "test-results/landing-desktop.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.screenshot({
    path: "test-results/landing-mobile.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page
    .getByLabel("Destination URL")
    .fill("https://example.org/verified-local-portfolio");
  const created = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/links") &&
      response.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Create link", exact: true }).click();
  const response = await created;
  expect(response.status()).toBe(201);
  const link = linkSchema.parse(await response.json());
  try {
    const redirect = await page.request.get(`/r/${link.slug}`, {
      maxRedirects: 0,
    });
    expect(redirect.status()).toBe(302);
    expect(redirect.headers().location).toBe(
      "https://example.org/verified-local-portfolio",
    );
    await expect
      .poll(async () => {
        const stats = await page.request.get(`/api/links/${link.id}/stats`);
        const data: unknown = await stats.json();
        if (!data || typeof data !== "object" || !("totals" in data)) return -1;
        const totals = data.totals;
        return totals && typeof totals === "object" && "redirects" in totals
          ? totals.redirects
          : -1;
      })
      .toBe(1);
    await page
      .getByRole("navigation")
      .getByRole("link", { name: "Analytics", exact: true })
      .click();
    await page.getByRole("button", { name: "Refresh", exact: true }).click();
    await expect(
      page.getByRole("img", { name: "Daily redirect timeline", exact: true }),
    ).toBeVisible();
    const downloading = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export CSV", exact: true }).click();
    const downloaded = await downloading;
    expect(downloaded.suggestedFilename()).toBe("redirect-analytics.csv");
    const downloadPath = await downloaded.path();
    if (!downloadPath) throw new Error("CSV download missing");
    expect(readFileSync(downloadPath, "utf8")).toContain(link.id);
    const audit = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(audit.violations).toEqual([]);
    await page.screenshot({
      path: "test-results/analytics-desktop.png",
      fullPage: true,
    });
    await page.setViewportSize({ width: 375, height: 812 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: "test-results/analytics-mobile.png",
      fullPage: true,
    });
    await page
      .getByRole("navigation")
      .getByRole("link", { name: "Links", exact: true })
      .click();
    await page
      .getByRole("button", { name: `Delete link ${link.slug}`, exact: true })
      .click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Delete link", exact: true })
      .click();
    await expect(page.getByRole("status")).toContainText("Link deleted");
    expect(
      (await page.request.get(`/r/${link.slug}`, { maxRedirects: 0 })).status(),
    ).toBe(404);
    expect(
      (await page.request.get(`/api/links/${link.id}/stats`)).status(),
    ).toBe(200);
  } finally {
    await page.request.delete(`/api/links/${link.id}`, {
      headers: { "X-Workspace-Request": "1" },
    });
  }
});
