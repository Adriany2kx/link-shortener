import { HttpError } from "./errors.js";
import type { z } from "zod";
import type { linkInput } from "./links.js";

export function demoInput(input: z.output<typeof linkInput>) {
  const url = new URL(input.originalUrl);
  if (url.protocol !== "https:" || !["example.org", "example.com", "github.com", "en.wikipedia.org", "docs.aws.amazon.com"].includes(url.hostname) || (url.port && url.port !== "443"))
    throw new HttpError(400, "DEMO_DESTINATION", "Demo destinations: example.org, example.com, github.com, en.wikipedia.org or docs.aws.amazon.com (HTTPS).");
  const maximum = new Date(Date.now() + 86400000);
  if (input.expiresAt && input.expiresAt > maximum)
    throw new HttpError(400, "DEMO_EXPIRATION", "Demo links expire within 24 hours.");
  return { ...input, expiresAt: input.expiresAt ?? maximum };
}
