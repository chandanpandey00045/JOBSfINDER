import { lookup as dnsLookup } from "node:dns";
import { request } from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";
import { AppError } from "./errors";

const USER_AGENT = "JobPilot/1.0 (personal job search assistant)";
const MAX_BYTES = 15 * 1024 * 1024;

const blocked = new BlockList();
for (const [net, prefix] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16],
  ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15],
  ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) blocked.addSubnet(net, prefix, "ipv4");
// Only global unicast IPv6 (2000::/3) is allowed, minus ranges that embed or tunnel other addresses.
const globalV6 = new BlockList();
globalV6.addSubnet("2000::", 3, "ipv6");
const tunnelV6 = new BlockList();
tunnelV6.addSubnet("2001::", 32, "ipv6");
tunnelV6.addSubnet("2002::", 16, "ipv6");
tunnelV6.addSubnet("2001:db8::", 32, "ipv6");

export function isPublicAddress(address: string) {
  const family = isIP(address);
  if (family === 4) return !blocked.check(address, "ipv4");
  if (family === 6) return globalV6.check(address, "ipv6") && !tunnelV6.check(address, "ipv6");
  return false;
}

/** Rejects names that resolve to private addresses, at connection time. */
const publicLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error, "", 4);
    const safe = addresses.filter((a) => isPublicAddress(a.address));
    if (!safe.length) return callback(new Error("Address is not publicly reachable"), "", 4);
    if (options.all) return callback(null, safe);
    callback(null, safe[0].address, safe[0].family);
  });
};

export function assertPublicUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new AppError("That is not a valid web address.");
  }
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (url.protocol !== "https:" || url.username || url.password || (url.port && url.port !== "443")) {
    throw new AppError("Only standard https:// addresses are supported.");
  }
  if ((isIP(host) && !isPublicAddress(host)) || host === "localhost" || /\.(local|internal|localhost)$/i.test(host)) {
    throw new AppError("That address is not publicly reachable.");
  }
  return url;
}

function getOnce(url: URL) {
  return new Promise<{ status: number; location?: string; body: string }>((resolve, reject) => {
    const req = request(
      url,
      { lookup: publicLookup, headers: { "user-agent": USER_AGENT, accept: "text/html,text/plain" }, signal: AbortSignal.timeout(15_000) },
      (res) => {
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > MAX_BYTES) req.destroy(new Error("Response is too large"));
          else chunks.push(chunk);
        });
        res.on("end", () => resolve({ status: res.statusCode ?? 0, location: res.headers.location, body: Buffer.concat(chunks).toString("utf8") }));
        res.on("error", reject);
      },
    );
    req.on("error", reject);
    req.end();
  });
}

/** GET for user-supplied URLs. Each redirect hop is validated again. */
export async function safeGet(raw: string, allow: (url: URL) => Promise<void> | void = () => {}) {
  let url = assertPublicUrl(raw);
  for (let hop = 0; hop < 5; hop++) {
    await allow(url);
    const result = await getOnce(url);
    if (result.status >= 300 && result.status < 400 && result.location) {
      url = assertPublicUrl(new URL(result.location, url).toString());
      continue;
    }
    return { ...result, url: url.toString() };
  }
  throw new Error("Too many redirects");
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** JSON client for fixed, trusted API hosts, with timeout and polite retries. */
export async function fetchJson<T>(url: string, init: RequestInit = {}): Promise<T> {
  const host = new URL(url).host;
  for (let attempt = 1; ; attempt++) {
    let response: Response;
    try {
      response = await fetch(url, {
        ...init,
        headers: { "user-agent": USER_AGENT, accept: "application/json", ...init.headers },
        signal: AbortSignal.timeout(20_000),
        cache: "no-store",
      });
    } catch (error) {
      if (attempt < 3) {
        await sleep(attempt * 1000);
        continue;
      }
      // Never include the URL: some APIs carry the key in it.
      throw new AppError(`Could not reach ${host} (${error instanceof Error ? error.name : "network error"}).`);
    }
    if (response.ok) return (await response.json()) as T;
    const retryable = response.status === 429 || response.status >= 500;
    const wait = Number(response.headers.get("retry-after")) || attempt * 2;
    if (retryable && attempt < 3 && wait <= 20) {
      await sleep(wait * 1000);
      continue;
    }
    const hint =
      response.status === 401 || response.status === 403 ? "The credentials were refused."
      : response.status === 404 ? "Not found. Check the name you entered."
      : response.status === 429 ? "Rate limit reached. Try again later."
      : "The service returned an error.";
    throw new AppError(`${host} responded ${response.status}. ${hint}`);
  }
}
