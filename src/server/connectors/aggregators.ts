/** Aggregators with documented APIs. */
import { fetchJson } from "../net";
import { detectEmploymentType } from "../jobs/normalize";
import type { Fetcher, RawJob, SearchQuery } from "./types";

/** A bounded number of searches per sync keeps usage inside free-tier limits. */
const searches = (query: SearchQuery) => query.titles.slice(0, 5);
const primaryPlace = (query: SearchQuery) => query.locations.find((l) => !/remote/i.test(l)) ?? "";

async function collect(query: SearchQuery, load: (title: string) => Promise<RawJob[]>) {
  const found = new Map<string, RawJob>();
  const warnings: string[] = [];
  const titles = searches(query);
  for (const title of titles) {
    try {
      for (const job of await load(title)) found.set(job.externalId, job);
    } catch (error) {
      warnings.push(`${title}: ${error instanceof Error ? error.message : "failed"}`);
      // Credential and rate-limit failures will repeat for every title.
      if (/401|403|429/.test(warnings.at(-1)!)) break;
    }
  }
  if (!found.size && warnings.length) throw new Error(warnings[0]);
  return { jobs: [...found.values()], warnings, needsFilter: false };
}

interface AdzunaJob {
  id: string; title: string; description: string; redirect_url: string; created?: string; salary_min?: number; salary_max?: number;
  salary_is_predicted?: string; contract_type?: string; contract_time?: string;
  company?: { display_name?: string }; location?: { display_name?: string };
}

const CURRENCY: Record<string, string> = { in: "INR", gb: "GBP", us: "USD", ca: "CAD", au: "AUD", de: "EUR", fr: "EUR", nl: "EUR", sg: "SGD" };

export const adzuna: Fetcher = ({ config, secrets, query }) => {
  const country = /^[a-z]{2}$/i.test(config.country ?? "") ? config.country.toLowerCase() : "in";
  return collect(query, async (title) => {
    const params = new URLSearchParams({ app_id: secrets.appId, app_key: secrets.appKey, what: title, results_per_page: "50", max_days_old: "30", sort_by: "date" });
    if (primaryPlace(query)) params.set("where", primaryPlace(query));
    const data = await fetchJson<{ results: AdzunaJob[] }>(`https://api.adzuna.com/v1/api/jobs/${country}/search/1?${params}`);
    return data.results.map((j) => {
      // Adzuna estimates some salaries; only show ones the advert stated.
      const stated = j.salary_is_predicted !== "1";
      return {
        externalId: String(j.id),
        title: j.title,
        company: j.company?.display_name || "Company not named",
        url: j.redirect_url,
        location: j.location?.display_name,
        description: j.description,
        employmentType: detectEmploymentType(`${j.contract_type ?? ""} ${j.contract_time ?? ""}`),
        salaryMin: stated ? Math.round(j.salary_min ?? 0) || null : null,
        salaryMax: stated ? Math.round(j.salary_max ?? 0) || null : null,
        salaryCurrency: stated ? (CURRENCY[country] ?? null) : null,
        postedAt: j.created,
      };
    });
  });
};

interface JoobleJob { id: string | number; title: string; company?: string; location?: string; snippet?: string; salary?: string; type?: string; link: string; updated?: string }

export const jooble: Fetcher = ({ secrets, query }) =>
  collect(query, async (title) => {
    const data = await fetchJson<{ jobs: JoobleJob[] }>(`https://jooble.org/api/${encodeURIComponent(secrets.apiKey)}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ keywords: title, location: primaryPlace(query), page: 1 }),
    });
    return data.jobs.map((j) => ({
      externalId: String(j.id),
      title: j.title.replace(/<[^>]+>/g, ""),
      company: j.company || "Company not named",
      url: j.link,
      location: j.location,
      description: j.snippet ?? "",
      salaryText: j.salary || null,
      employmentType: detectEmploymentType(j.type ?? ""),
      postedAt: j.updated,
    }));
  });

interface RemotiveJob {
  id: number; url: string; title: string; company_name: string; company_logo?: string; job_type?: string; publication_date?: string;
  candidate_required_location?: string; salary?: string; description: string; tags?: string[];
}

export const remotive: Fetcher = async ({ query }) => {
  // One request for the software and data categories, filtered here, respects their request limits.
  const data = await fetchJson<{ jobs: RemotiveJob[] }>("https://remotive.com/api/remote-jobs?limit=500");
  const jobs = data.jobs.map((j) => ({
      externalId: String(j.id),
      title: j.title,
      company: j.company_name,
      url: j.url,
      location: j.candidate_required_location || "Remote",
      description: j.description,
      companyLogoUrl: j.company_logo,
      workMode: "REMOTE" as const,
      employmentType: detectEmploymentType(j.job_type ?? ""),
      salaryText: j.salary || null,
      postedAt: j.publication_date,
      tags: j.tags,
    }));
  return { jobs, warnings: [], needsFilter: true };
};
