import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { recordRedirect, utcDay } from "./analytics.js";
import { WORKSPACE_ID } from "./workspace.js";
const url = new URL(process.env.DEMO_DATABASE_URL ?? "");
assert.equal(
  url.pathname,
  "/shortener_demo",
  "Synthetic data requires a separate shortener_demo database",
);
assert.ok(
  ["localhost", "127.0.0.1"].includes(url.hostname),
  "Demo seeding is local only",
);
const db = new PrismaClient({ datasources: { db: { url: url.toString() } } });
try {
  assert.equal(
    await db.link.count(),
    0,
    "Refusing to seed an existing dataset",
  );
  const countries = ["GB", "US", "IN"];
  const browsers = ["Firefox", "Chrome", "Safari"];
  await db.user.upsert({
    where: { id: WORKSPACE_ID },
    create: { id: WORKSPACE_ID },
    update: {},
  });
  for (let user = 0; user < 3; user++) {
    const ownerId = WORKSPACE_ID;

    const link = await db.link.create({
      data: {
        ownerId,
        slug: `synthetic-demo-${user + 1}`,
        originalUrl: `https://example.org/synthetic-demo/${user + 1}`,
      },
    });
    const visitor = randomUUID();
    for (let daysAgo = 0; daysAgo < 14; daysAgo++) {
      const timestamp = new Date(
        utcDay(new Date()).getTime() - daysAgo * 86_400_000 + 12 * 3_600_000,
      );
      for (let visit = 0; visit < (daysAgo % 3) + 1; visit++) {
        await recordRedirect(
          db,
          link.id,
          {
            country: countries[user] ?? "unknown",
            browser: browsers[user] ?? "unknown",
            device: user === 2 ? "mobile" : "desktop",
            referrer: visit === 0 ? "unknown" : "news.example",
            visitor: visit === 0 ? undefined : visitor,
          },
          "synthetic-demo-hash-key-never-used-for-real-visitors",
          timestamp,
        );
      }
    }
  }
  assert.equal(await db.user.count(), 1);
  assert.equal(await db.link.count(), 3);
  assert.ok((await db.dailyStat.count()) > 0);
  console.info(
    JSON.stringify({
      dataset: "SYNTHETIC DEMO",
      database: "shortener_demo",
      workspaces: 1,
      links: 3,
      events: await db.redirectEvent.count(),
    }),
  );
} finally {
  await db.$disconnect();
}
