import { createHmac } from "node:crypto";
import type { PrismaClient, Prisma } from "@prisma/client";
import { z } from "zod";
import { HttpError } from "./errors.js";
export function utcDay(date: Date) {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
}
export interface RedirectData {
  country: string;
  device: string;
  browser: string;
  referrer: string;
  visitor: string | undefined;
}
export async function recordRedirect(
  db: PrismaClient,
  linkId: string,
  data: RedirectData,
  secret: string,
  timestamp = new Date(),
) {
  const day = utcDay(timestamp);
  const hash = data.visitor
    ? createHmac("sha256", secret)
        .update(`${linkId}\n${day.toISOString()}\n${data.visitor}`)
        .digest("hex")
    : undefined;
  await db.$transaction(
    async (tx) => {
      let unique = 0;
      if (hash)
        unique = (
          await tx.dailyVisitor.createMany({
            data: [{ linkId, day, hash }],
            skipDuplicates: true,
          })
        ).count;
      await tx.redirectEvent.create({
        data: {
          linkId,
          timestamp,
          country: data.country,
          device: data.device,
          browser: data.browser,
          referrer: data.referrer,
          hasCookie: !!data.visitor,
        },
      });
      for (const [dimension, value] of [
        ["total", "all"],
        ["country", data.country],
        ["device", data.device],
        ["browser", data.browser],
        ["referrer", data.referrer],
      ]) {
        if (!dimension || !value) continue;
        const count = dimension === "total" ? unique : 0;
        await tx.dailyStat.upsert({
          where: {
            linkId_day_dimension_value: { linkId, day, dimension, value },
          },
          create: {
            linkId,
            day,
            dimension,
            value,
            redirects: 1,
            cookieRedirects: data.visitor ? 1 : 0,
            uniqueBrowsers: count,
          },
          update: {
            redirects: { increment: 1 },
            cookieRedirects: { increment: data.visitor ? 1 : 0 },
            uniqueBrowsers: { increment: count },
          },
        });
      }
    },
    { maxWait: 10_000, timeout: 15_000 },
  );
}
const dateQuery = z.object({
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
});
export function dateRange(query: unknown, now = new Date()) {
  const parsed = dateQuery.parse(query);
  const to = parsed.to
    ? new Date(`${parsed.to}T00:00:00Z`)
    : new Date(utcDay(now).getTime() + 86_400_000);
  const from = parsed.from
    ? new Date(`${parsed.from}T00:00:00Z`)
    : new Date(to.getTime() - 30 * 86_400_000);
  const duration = to.getTime() - from.getTime();
  if (duration <= 0 || duration > 366 * 86_400_000)
    throw new HttpError(
      400,
      "INVALID_RANGE",
      "Use an exclusive end date after the start, covering at most 366 days",
    );
  return { from, to };
}
interface Counts {
  redirects: number;
  cookieRedirects: number;
  dailyUniqueBrowserSum: number;
}
function emptyCounts(): Counts {
  return { redirects: 0, cookieRedirects: 0, dailyUniqueBrowserSum: 0 };
}
export async function summarize(
  db: PrismaClient,
  scope: Prisma.DailyStatWhereInput,
  from: Date,
  to: Date,
) {
  const previousFrom = new Date(
    from.getTime() - (to.getTime() - from.getTime()),
  );
  const [rows, previousRows] = await Promise.all([
    db.dailyStat.findMany({
      where: { AND: [scope, { day: { gte: from, lt: to } }] },
    }),
    db.dailyStat.aggregate({
      where: {
        AND: [
          scope,
          { dimension: "total", day: { gte: previousFrom, lt: from } },
        ],
      },
      _sum: { redirects: true, cookieRedirects: true, uniqueBrowsers: true },
    }),
  ]);
  const totals = emptyCounts();
  const series = new Map<string, Counts>();
  const links = new Map<string, number>();
  const categories: Record<string, Map<string, number>> = {
    country: new Map(),
    device: new Map(),
    browser: new Map(),
    referrer: new Map(),
  };
  for (const row of rows) {
    if (row.dimension === "total") {
      const day = row.day.toISOString().slice(0, 10);
      const current = series.get(day) ?? emptyCounts();
      for (const target of [totals, current]) {
        target.redirects += row.redirects;
        target.cookieRedirects += row.cookieRedirects;
        target.dailyUniqueBrowserSum += row.uniqueBrowsers;
      }
      series.set(day, current);
      links.set(row.linkId, (links.get(row.linkId) ?? 0) + row.redirects);
    } else {
      const category = categories[row.dimension];
      if (category)
        category.set(row.value, (category.get(row.value) ?? 0) + row.redirects);
    }
  }
  const timeline = [];
  for (let time = from.getTime(); time < to.getTime(); time += 86_400_000) {
    const day = new Date(time).toISOString().slice(0, 10);
    timeline.push({ day, ...(series.get(day) ?? emptyCounts()) });
  }
  return {
    from: from.toISOString(),
    toExclusive: to.toISOString(),
    totals,
    cookieCoverage: totals.redirects
      ? totals.cookieRedirects / totals.redirects
      : 0,
    previous: {
      redirects: previousRows._sum.redirects ?? 0,
      cookieRedirects: previousRows._sum.cookieRedirects ?? 0,
      dailyUniqueBrowserSum: previousRows._sum.uniqueBrowsers ?? 0,
    },
    timeline,
    topLinks: [...links]
      .map(([linkId, redirects]) => ({ linkId, redirects }))
      .sort((a, b) => b.redirects - a.redirects)
      .slice(0, 10),
    breakdowns: Object.fromEntries(
      Object.entries(categories).map(([key, values]) => [
        key,
        [...values]
          .map(([value, redirects]) => ({ value, redirects }))
          .sort((a, b) => b.redirects - a.redirects),
      ]),
    ),
    notes: [
      "Counts describe issued redirects, not destination arrivals.",
      "dailyUniqueBrowserSum is a sum of per-link, per-day browser estimates, not distinct people across the period.",
      "Only valid returning cookies contribute to browser estimates.",
    ],
  };
}
export function csvCell(value: string | number) {
  let text = String(value);
  if (/^[\s\u0000-\u001f]*[=+@-]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}
export async function exportStats(
  db: PrismaClient,
  scope: Prisma.DailyStatWhereInput,
  from: Date,
  to: Date,
) {
  const rows = await db.dailyStat.findMany({
    where: { AND: [scope, { day: { gte: from, lt: to } }] },
    orderBy: [{ day: "asc" }, { linkId: "asc" }, { dimension: "asc" }],
  });
  return [
    [
      "day",
      "linkId",
      "dimension",
      "value",
      "redirects",
      "cookieRedirects",
      "dailyUniqueBrowsers",
    ].join(","),
    ...rows.map((r) =>
      [
        r.day.toISOString().slice(0, 10),
        r.linkId,
        r.dimension,
        r.value,
        r.redirects,
        r.cookieRedirects,
        r.uniqueBrowsers,
      ]
        .map(csvCell)
        .join(","),
    ),
  ].join("\r\n");
}
export async function retainAnalytics(db: PrismaClient, now = new Date()) {
  const cutoff = new Date(utcDay(now).getTime() - 90 * 86_400_000);
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(904210)`;
    const events = await tx.redirectEvent.deleteMany({
      where: { timestamp: { lt: cutoff } },
    });
    const visitors = await tx.dailyVisitor.deleteMany({
      where: { day: { lt: cutoff } },
    });
    return { cutoff, events: events.count, visitors: visitors.count };
  });
}
