import { randomBytes } from "node:crypto";
import { Prisma, type PrismaClient } from "@prisma/client";
import { z } from "zod";
import { HttpError } from "./errors.js";
export const linkInput = z.strictObject({
  originalUrl: z
    .string()
    .max(2048)
    .refine((value) => {
      if (/[\u0000-\u001f\u007f]/.test(value)) return false;
      try {
        const url = new URL(value);
        return (
          ["http:", "https:"].includes(url.protocol) &&
          !url.username &&
          !url.password
        );
      } catch {
        return false;
      }
    }, "Use an HTTP or HTTPS URL without credentials")
    .transform((value) => new URL(value).href),
  expiresAt: z.iso
    .datetime({ offset: true })
    .transform((value) => new Date(value))
    .optional(),
});
export async function createLink(
  db: PrismaClient,
  ownerId: string,
  input: z.output<typeof linkInput>,
  generateCode = () => randomBytes(8).toString("base64url"),
  publicDemo = false,
) {
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      return await db.$transaction(
        async (tx) => {
          await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${ownerId} FOR UPDATE`;
          const user = await tx.user.findUniqueOrThrow({
            where: { id: ownerId },
          });

          const now = new Date();
          if (publicDemo && await tx.link.count({ where: { ownerId, createdAt: { gte: new Date(now.getTime() - 86400000) } } }) >= 100)
            throw new HttpError(429, "DEMO_QUOTA", "Demo limit: 100 links per 24 hours. Try later.");
          if (publicDemo && await tx.link.count({ where: { ownerId } }) >= 1000)
            throw new HttpError(429, "DEMO_QUOTA", "Demo storage limit reached.");
          if (input.expiresAt && input.expiresAt <= now)
            throw new HttpError(
              400,
              "INVALID_EXPIRATION",
              "Expiration must be in the future",
            );
          const inWindow = now.getTime() - user.windowStart.getTime() < 60_000;
          if (inWindow && user.creations >= 10)
            throw new HttpError(
              429,
              "RATE_LIMITED",
              "Limit: 10 link creations per minute",
            );
          const active = await tx.link.count({
            where: {
              ownerId,
              deletedAt: null,
              disabled: false,
              OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
            },
          });
          if (active >= 100)
            throw new HttpError(409, "LINK_LIMIT", "Limit: 100 active links");
          const link = await tx.link.create({
            data: { ownerId, slug: generateCode(), ...input },
          });
          await tx.user.update({
            where: { id: ownerId },
            data: inWindow
              ? { creations: { increment: 1 } }
              : { windowStart: now, creations: 1 },
          });
          return link;
        },
        { maxWait: 10_000, timeout: 10_000 },
      );
    } catch (error) {
      if (!(
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ))
        throw error;
    }
  }
  throw new HttpError(
    503,
    "CODE_UNAVAILABLE",
    "Could not generate a short code; retry later",
  );
}
export async function ownedLink(db: PrismaClient, id: string, ownerId: string) {
  const link = await db.link.findFirst({ where: { id, ownerId } });
  if (!link) throw new HttpError(404, "NOT_FOUND", "Link not found");
  return link;
}
