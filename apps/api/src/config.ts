import { z } from "zod";
export interface Config {
  publicBaseUrl: string;
  webOrigin: string;
  cookieSecret: string;
  bindHost: string;
  publicDemo?: boolean;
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
  const publicDemo = env.PUBLIC_DEMO === "true";
  const origin = publicDemo ? z.url().refine((value) => {
    const url = new URL(value);
    return (url.protocol === "https:" || (url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname))) && !url.username && !url.password && url.pathname === "/" && !url.search && !url.hash;
  }, "Use HTTPS for a public demo") : localOrigin;
  const values = z
    .object({
      PUBLIC_BASE_URL: origin.default("http://localhost:3000"),
      WEB_ORIGIN: origin.default("http://localhost:5173"),
      PUBLIC_DEMO: z.enum(["true", "false"]).default("false"),
      COOKIE_SECRET: z.string().min(32),
      BIND_HOST: z.enum(["127.0.0.1", "0.0.0.0"]).default("127.0.0.1"),
    })
    .parse(env);
  return {
    publicBaseUrl: new URL(values.PUBLIC_BASE_URL).origin,
    webOrigin: new URL(values.WEB_ORIGIN).origin,
    cookieSecret: values.COOKIE_SECRET,
    bindHost: values.BIND_HOST,
    publicDemo,
  };
}
