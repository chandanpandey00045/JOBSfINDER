/** Official public job-board APIs published by applicant tracking systems. */
import { splitList } from "@/lib/utils";
import { fetchJson } from "../net";
import { AppError } from "../errors";
import { detectEmploymentType, type WorkModeValue } from "../jobs/normalize";
import type { Fetcher, RawJob } from "./types";

const MAX_BOARDS = 15;
const pretty = (token: string) => token.split(/[-_]/).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");

function perBoard(load: (token: string) => Promise<RawJob[]>): Fetcher {
  return async ({ config }) => {
    const tokens = splitList(config.boards).slice(0, MAX_BOARDS);
    const jobs: RawJob[] = [];
    const warnings: string[] = [];
    for (const token of tokens) {
      if (!/^[A-Za-z0-9_.-]{1,80}$/.test(token)) {
        warnings.push(`"${token}" is not a valid board name.`);
        continue;
      }
      try {
        jobs.push(...(await load(token)));
      } catch (error) {
        warnings.push(`${token}: ${error instanceof Error ? error.message : "failed"}`);
      }
    }
    if (!tokens.length) throw new AppError("Add at least one company.");
    if (warnings.length === tokens.length) throw new AppError(warnings.join(" "));
    return { jobs, warnings, needsFilter: true };
  };
}

interface GreenhouseJob {
  id: number; title: string; absolute_url: string; content?: string; company_name?: string;
  location?: { name?: string }; first_published?: string; updated_at?: string; application_deadline?: string | null;
}

export const greenhouse = perBoard(async (token) => {
  const data = await fetchJson<{ jobs: GreenhouseJob[] }>(`https://boards-api.greenhouse.io/v1/boards/${token}/jobs?content=true`);
  return data.jobs.map((j) => ({
    externalId: `${token}:${j.id}`,
    title: j.title,
    company: j.company_name || pretty(token),
    url: j.absolute_url,
    location: j.location?.name,
    description: j.content ?? "",
    postedAt: j.first_published ?? j.updated_at,
    deadlineAt: j.application_deadline,
  }));
});

interface LeverJob {
  id: string; text: string; hostedUrl: string; applyUrl?: string; createdAt?: number; workplaceType?: string;
  categories?: { location?: string; commitment?: string };
  descriptionPlain?: string; additionalPlain?: string; lists?: { text: string; content: string }[];
  salaryRange?: { min?: number; max?: number; currency?: string; interval?: string };
}

const MODES: Record<string, WorkModeValue> = { remote: "REMOTE", hybrid: "HYBRID", onsite: "ONSITE", "on-site": "ONSITE" };

export const lever = perBoard(async (token) => {
  const data = await fetchJson<LeverJob[]>(`https://api.lever.co/v0/postings/${token}?mode=json`);
  return data.map((j) => {
    const yearly = !j.salaryRange?.interval || /year|annual/i.test(j.salaryRange.interval);
    return {
      externalId: `${token}:${j.id}`,
      title: j.text,
      company: pretty(token),
      url: j.hostedUrl,
      applyUrl: j.applyUrl,
      location: j.categories?.location,
      description: [j.descriptionPlain, ...(j.lists ?? []).map((l) => `<h3>${l.text}</h3><ul>${l.content}</ul>`), j.additionalPlain].filter(Boolean).join("\n\n"),
      workMode: MODES[j.workplaceType?.toLowerCase() ?? ""],
      employmentType: detectEmploymentType(j.categories?.commitment ?? ""),
      salaryMin: yearly ? j.salaryRange?.min : null,
      salaryMax: yearly ? j.salaryRange?.max : null,
      salaryCurrency: yearly ? j.salaryRange?.currency : null,
      postedAt: j.createdAt,
    };
  });
});

interface AshbyJob {
  id?: string; title: string; location?: string; employmentType?: string; isRemote?: boolean | null; workplaceType?: string | null;
  publishedAt?: string; jobUrl: string; applyUrl?: string; descriptionPlain?: string; descriptionHtml?: string; isListed?: boolean;
  compensation?: { compensationTierSummary?: string | null };
}

export const ashby = perBoard(async (token) => {
  const data = await fetchJson<{ jobs: AshbyJob[] }>(`https://api.ashbyhq.com/posting-api/job-board/${token}?includeCompensation=true`);
  return data.jobs
    .filter((j) => j.isListed !== false)
    .map((j) => ({
      externalId: `${token}:${j.id ?? j.jobUrl}`,
      title: j.title,
      company: pretty(token),
      url: j.jobUrl,
      applyUrl: j.applyUrl,
      location: j.location,
      description: j.descriptionPlain || j.descriptionHtml || "",
      workMode: MODES[j.workplaceType?.toLowerCase() ?? ""] ?? (j.isRemote ? "REMOTE" : undefined),
      employmentType: detectEmploymentType((j.employmentType ?? "").replace(/([a-z])([A-Z])/g, "$1 $2")),
      salaryText: j.compensation?.compensationTierSummary,
      postedAt: j.publishedAt,
    }));
});
