import { z } from "zod";
export interface Config {
  publicBaseUrl: string;
  webOrigin: string;
  cookieSecret: string;
  bindHost: string;
}
const localOrigin = z.url().refine((value) => {
  const url = new URL(value);
  return (
    url.protocol === "http:" &&
    ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) &&
    !url.username &&
    !url.password &&
    url.pathname === "/" &&
    !url.search &&
    !url.hash
  );
}, "Use a local HTTP origin");
export function readConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const values = z
    .object({
      PUBLIC_BASE_URL: localOrigin.default("http://localhost:3000"),
      WEB_ORIGIN: localOrigin.default("http://localhost:5173"),
      COOKIE_SECRET: z.string().min(32),
      BIND_HOST: z.enum(["127.0.0.1", "0.0.0.0"]).default("127.0.0.1"),
    })
    .parse(env);
  return {
    publicBaseUrl: new URL(values.PUBLIC_BASE_URL).origin,
    webOrigin: new URL(values.WEB_ORIGIN).origin,
    cookieSecret: values.COOKIE_SECRET,
    bindHost: values.BIND_HOST,
  };
}
