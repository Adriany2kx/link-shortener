import { z } from "zod";
export const linkSchema = z.object({
  id: z.string(),
  slug: z.string(),
  originalUrl: z.url(),
  createdAt: z.string(),
  expiresAt: z.string().nullable(),
  deletedAt: z.string().nullable(),
  disabled: z.boolean(),
});
export type Link = z.infer<typeof linkSchema>;
export const countsSchema = z.object({
  redirects: z.number(),
  cookieRedirects: z.number(),
  dailyUniqueBrowserSum: z.number(),
});
export const analyticsSchema = z.object({
  totals: countsSchema,
  previous: countsSchema,
  cookieCoverage: z.number(),
  timeline: z.array(countsSchema.extend({ day: z.string() })),
  topLinks: z.array(z.object({ linkId: z.string(), redirects: z.number() })),
  breakdowns: z.record(
    z.string(),
    z.array(z.object({ value: z.string(), redirects: z.number() })),
  ),
  notes: z.array(z.string()),
});
export type Analytics = z.infer<typeof analyticsSchema>;
export const linksSchema = z.object({
  links: z.array(linkSchema),
  total: z.number(),
  offset: z.number(),
  limit: z.number(),
});
export type LinkPage = z.infer<typeof linksSchema>;
export async function api<T>(
  path: string,
  schema: z.ZodType<T>,
  options?: RequestInit,
): Promise<T> {
  const response = await fetch(path, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      "X-Workspace-Request": "1",
      ...options?.headers,
    },
  });
  if (!response.ok) {
    const error = z
      .object({ error: z.object({ message: z.string() }) })
      .safeParse(await response.json().catch(() => null));
    throw new Error(
      error.success
        ? error.data.error.message
        : `Request failed (${response.status}). Check that the local API is running.`,
    );
  }
  return schema.parse(response.status === 204 ? null : await response.json());
}
export function linkStatus(link: Link, now = Date.now()) {
  if (link.deletedAt) return "Deleted";
  if (link.disabled) return "Disabled";
  if (link.expiresAt && new Date(link.expiresAt).getTime() <= now)
    return "Expired";
  return "Active";
}
export function shortUrl(link: Link) {
  return new URL(`/r/${link.slug}`, window.location.origin).href;
}
