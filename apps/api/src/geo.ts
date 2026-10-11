import { isIP } from "node:net";
import geoip from "fast-geoip";
export async function lookupCountry(address: string): Promise<string> {
  const ip = address.startsWith("::ffff:") ? address.slice(7) : address;
  // shortcut: country lookup is IPv4-only; use an IPv6-capable database when IPv6 traffic is enabled.
  if (isIP(ip) !== 4) return "unknown";
  const [a = 0, b = 0, c = 0] = ip.split(".").map(Number);
  if (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && (b === 168 || b === 0 || (b === 88 && c === 99))) ||
    (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
    (a === 203 && b === 0 && c === 113)
  )
    return "unknown";
  return (await geoip.lookup(ip))?.country ?? "unknown";
}
