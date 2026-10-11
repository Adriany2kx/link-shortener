import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
async function stub(page: Page) {
  let links: Array<{
    id: string;
    slug: string;
    originalUrl: string;
    createdAt: string;
    expiresAt: string | null;
    deletedAt: string | null;
    disabled: boolean;
  }> = [];
  await page.route("**/api/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.pathname === "/api/links" && req.method() === "POST") {
      expect(req.headers()["x-workspace-request"]).toBe("1");
      const input: unknown = req.postDataJSON();
      if (
        !input ||
        typeof input !== "object" ||
        !("originalUrl" in input) ||
        typeof input.originalUrl !== "string"
      )
        throw new Error("Invalid test input");
      const link = {
        id: "fixture-1",
        slug: "fixture",
        originalUrl: input.originalUrl,
        createdAt: new Date().toISOString(),
        expiresAt: null,
        deletedAt: null,
        disabled: false,
      };
      links.push(link);
      await route.fulfill({ status: 201, json: link });
    } else if (req.method() === "DELETE") {
      links = links.map((link) => ({
        ...link,
        deletedAt: new Date().toISOString(),
      }));
      await route.fulfill({ status: 204 });
    } else if (url.pathname === "/api/links") {
      await route.fulfill({
        json: { links, total: links.length, offset: 0, limit: 25 },
      });
    } else {
      const zero = {
        redirects: 0,
        cookieRedirects: 0,
        dailyUniqueBrowserSum: 0,
      };
      await route.fulfill({
        json: {
          totals: zero,
          previous: zero,
          cookieCoverage: 0,
          timeline: [],
          topLinks: [],
          breakdowns: { country: [], device: [], browser: [], referrer: [] },
          notes: [],
        },
      });
    }
  });
}
test("opens without login and creates, copies, and deletes a link", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await stub(page);
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Shorten a link", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /sign in|log in/i }),
  ).toHaveCount(0);
  await page
    .getByRole("navigation")
    .getByRole("link", { name: "Links", exact: true })
    .click();
  await page
    .getByLabel("Destination URL")
    .fill("https://example.org/portfolio");
  await page.locator("details.expiration-options > summary").click();
  await page.getByLabel("Expiration (optional)").fill("2020-01-01T00:00");
  await page.getByRole("button", { name: "Create link", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText(
    "expiration in the future",
  );
  await page.getByLabel("Expiration (optional)").fill("");
  await page.getByRole("button", { name: "Create link", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Link created");
  await page.getByRole("button", { name: /Copy short link/ }).click();
  await expect(page.getByRole("status")).toContainText("Copied");
  await page.getByRole("button", { name: /Delete link/ }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  const dialog = page.getByRole("dialog");
  await expect(
    dialog.getByRole("button", { name: "Cancel", exact: true }),
  ).toBeFocused();
  const modalAudit = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(modalAudit.violations).toEqual([]);
  await page.keyboard.press("Tab");
  await expect(
    dialog.getByRole("button", { name: "Delete link", exact: true }),
  ).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(
    dialog.getByRole("button", { name: "Cancel", exact: true }),
  ).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
  await page.getByRole("button", { name: /Delete link/ }).click();
  await dialog
    .getByRole("button", { name: "Delete link", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("Link deleted");
  await expect(page.getByText("Deleted", { exact: true })).toBeVisible();
});
test("keyboard and mobile layout are accessible on every view", async ({
  page,
}) => {
  await stub(page);
  await page.goto("/");
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("link", { name: "Skip to content" }),
  ).toBeFocused();
  for (const view of ["Home", "Links", "Analytics"]) {
    await page
      .getByRole("navigation")
      .getByRole("link", {
        name: view,
        exact: true,
      })
      .click();
    await expect(
      page.getByRole("heading", {
        name: view === "Home" ? "Shorten a link" : view,
        exact: true,
      }),
    ).toBeVisible();
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(results.violations).toEqual([]);
  }
  await page.setViewportSize({ width: 375, height: 812 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page
    .getByRole("navigation")
    .getByRole("link", { name: "Links", exact: true })
    .click();
  await expect(page.getByLabel("Destination URL")).toBeVisible();
  await page.setViewportSize({ width: 320, height: 812 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
test("shows connection failures with a retry action instead of sample numbers", async ({
  page,
}) => {
  await page.route("**/api/**", (route) =>
    route.fulfill({
      status: 503,
      json: { error: { message: "Database unavailable" } },
    }),
  );
  await page.goto("/#links");
  await expect(page.getByRole("alert")).toContainText("Database unavailable");
  await expect(page.getByRole("button", { name: "Retry" })).toBeVisible();
});

test("landing shortens a link directly and removes the flagged branding and footer", async ({
  page,
}) => {
  await stub(page);
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Shorten a link", exact: true }),
  ).toBeVisible();
  await expect(
    page.locator(".sidebar, .sidebar-footer, .brand-mark, .page-footer"),
  ).toHaveCount(0);
  await expect(
    page.getByText("Your links, clearly understood.", { exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByText("Local only · PostgreSQL persistence · No login", {
      exact: true,
    }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "Redirect activity", exact: true }),
  ).toHaveCount(0);
  await page.getByLabel("Destination URL").fill("https://example.org/landing");
  await page.getByRole("button", { name: "Create link", exact: true }).click();
  await expect(
    page.getByRole("region", { name: "Your short link" }),
  ).toContainText("/r/fixture");
});

test("feedback motion stays subtle and honors reduced-motion preferences", async ({
  page,
}) => {
  await stub(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.getByLabel("Destination URL").fill("https://example.org/motion");
  await page.getByRole("button", { name: "Create link", exact: true }).click();
  const result = page.getByRole("region", { name: "Your short link" });
  await expect(result).toBeVisible();
  expect(
    await result.evaluate((element) => getComputedStyle(element).animationName),
  ).toBe("none");
  expect(
    await page
      .getByRole("button", { name: "Create link", exact: true })
      .evaluate((element) => getComputedStyle(element).transitionDuration),
  ).toBe("0s");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  expect(
    await result.evaluate((element) => getComputedStyle(element).animationName),
  ).toBe("feedback-in");
  expect(
    await result.evaluate((element) => getComputedStyle(element).transform),
  ).toBe("none");
  expect(
    await result.evaluate((element) => getComputedStyle(element).filter),
  ).toBe("none");
});
