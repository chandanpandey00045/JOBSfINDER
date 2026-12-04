/** Reads schema.org JobPosting data that employers publish on their own pages. */
import { getPlatform, platformForUrl } from "@/lib/platforms";
import { splitList } from "@/lib/utils";
import { AppError } from "../errors";
import { safeGet } from "../net";
import { sha256 } from "../crypto";
import { canonicalUrl, detectEmploymentType } from "../jobs/normalize";
import type { Fetcher, RawJob } from "./types";

/** Longest-match robots.txt evaluation for our agent, falling back to "*". */
export function robotsAllows(robots: string, path: string) {
  const groups: { agents: string[]; rules: { allow: boolean; path: string }[] }[] = [];
  let open = false;
  for (const line of robots.split(/\r?\n/)) {
    const [, key, value] = line.replace(/#.*/, "").match(/^\s*([A-Za-z-]+)\s*:\s*(.*?)\s*$/) ?? [];
    if (!key) continue;
    const name = key.toLowerCase();
    if (name === "user-agent") {
      if (!open) groups.push({ agents: [], rules: [] });
      groups.at(-1)!.agents.push(value.toLowerCase());
      open = true;
    } else if (name === "allow" || name === "disallow") {
      open = false;
      if (value) groups.at(-1)?.rules.push({ allow: name === "allow", path: value });
    }
  }
  const own = groups.filter((g) => g.agents.some((a) => a !== "*" && "jobpilot".includes(a)));
  const rules = (own.length ? own : groups.filter((g) => g.agents.includes("*"))).flatMap((g) => g.rules);
  const matches = rules.filter(({ path: rule }) => {
    const anchored = rule.endsWith("$");
    const parts = (anchored ? rule.slice(0, -1) : rule).split("*").map((p) => p.replace(/[.+?^${}()|[\]\\]/g, "\\$&"));
    return new RegExp(`^${parts.join(".*")}${anchored ? "$" : ""}`).test(path);
  });
  const best = matches.sort((a, b) => b.path.length - a.path.length || Number(b.allow) - Number(a.allow))[0];
  return best?.allow ?? true;
}

async function checkRobots(url: URL) {
  const response = await safeGet(`${url.origin}/robots.txt`);
  if (response.status >= 500) throw new AppError(`${url.host} could not provide robots.txt, so the page was not read.`);
  if (response.status === 200 && !robotsAllows(response.body, url.pathname + url.search)) {
    throw new AppError(`${url.host} does not allow automated access to that page. Use "Import a job" instead.`);
  }
}

type Node = Record<string, unknown>;
const text = (value: unknown): string => (typeof value === "string" ? value : "");
const first = (value: unknown): Node => ((Array.isArray(value) ? value[0] : value) ?? {}) as Node;

function findPostings(value: unknown, found: Node[] = [], depth = 0) {
  if (!value || typeof value !== "object" || depth > 6) return found;
  if (Array.isArray(value)) value.forEach((v) => findPostings(v, found, depth + 1));
  else {
    const node = value as Node;
    if ([node["@type"]].flat().includes("JobPosting")) found.push(node);
    else Object.values(node).forEach((v) => findPostings(v, found, depth + 1));
  }
  return found;
}

export function parseJobPostings(html: string, pageUrl: string): RawJob[] {
  const blocks = [...html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
  const postings = blocks.flatMap(([, json]) => {
    try {
      return findPostings(JSON.parse(json.trim()));
    } catch {
      return [];
    }
  });
  return postings.flatMap((p) => {
    const title = text(p.title);
    const company = text(first(p.hiringOrganization).name);
    if (!title || !company) return [];
    const address = first(first(p.jobLocation).address);
    const remote = text(p.jobLocationType).toUpperCase() === "TELECOMMUTE";
    const location = [address.addressLocality, address.addressRegion, address.addressCountry]
      .map((v) => (typeof v === "string" ? v : text(first(v).name)))
      .filter(Boolean)
      .join(", ");
    const salary = first(p.baseSalary);
    const amount = first(salary.value);
    const yearly = text(amount.unitText).toUpperCase() === "YEAR";
    const url = /^https:\/\//.test(text(p.url)) ? text(p.url) : pageUrl;
    const months = Number(first(p.experienceRequirements).monthsOfExperience);
    return [{
      externalId: sha256(`${canonicalUrl(url)}|${title}|${text(first(p.identifier).value)}`).slice(0, 40),
      title,
      company,
      url,
      location: location || (remote ? "Remote" : null),
      description: text(p.description),
      companyLogoUrl: text(first(p.hiringOrganization).logo) || null,
      workMode: remote ? ("REMOTE" as const) : undefined,
      employmentType: detectEmploymentType([p.employmentType].flat().join(" ")),
      salaryMin: yearly ? Number(amount.minValue ?? amount.value) || null : null,
      salaryMax: yearly ? Number(amount.maxValue ?? amount.value) || null : null,
      salaryCurrency: yearly ? text(salary.currency) || null : null,
      experienceMin: Number.isFinite(months) ? Math.round((months / 12) * 10) / 10 : null,
      postedAt: text(p.datePosted) || null,
      deadlineAt: text(p.validThrough) || null,
    }];
  });
}

export const careers: Fetcher = async ({ config }) => {
  const urls = splitList(config.urls).slice(0, 10);
  if (!urls.length) throw new AppError("Add at least one page URL.");
  const jobs: RawJob[] = [];
  const warnings: string[] = [];
  for (const url of urls) {
    try {
      const response = await safeGet(url, async (target) => {
        const platform = getPlatform(platformForUrl(target.toString()));
        if (platform.category === "assisted") throw new AppError(`${platform.name} pages are not read automatically. Use "Import a job".`);
        await checkRobots(target);
      });
      if (response.status !== 200) throw new AppError(`The page responded ${response.status}.`);
      const found = parseJobPostings(response.body, response.url);
      if (!found.length) warnings.push(`${url}: no structured job data found. Use "Import a job" instead.`);
      jobs.push(...found);
    } catch (error) {
      warnings.push(`${url}: ${error instanceof Error ? error.message : "failed"}`);
    }
  }
  if (!jobs.length && warnings.length) throw new AppError(warnings.join(" "));
  return { jobs, warnings, needsFilter: false };
};
