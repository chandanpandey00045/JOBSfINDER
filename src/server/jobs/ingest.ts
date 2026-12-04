import { Prisma, type Job } from "@/generated/prisma/client";
import { db, isUniqueViolation } from "../db";
import { sha256 } from "../crypto";
import type { RawJob } from "../connectors/types";
import {
  canonicalUrl, detectEmploymentType, detectWorkMode, extractApplyEmail, extractQualifications,
  fingerprint, htmlToText, isSameOpening, parseExperience, parseSalary,
} from "./normalize";
import { extractJobSkills } from "./skills";

/** Employer-published sources are preferred over aggregators for the apply link. */
const DIRECT = new Set(["greenhouse", "lever", "ashby", "careers"]);

const date = (value: RawJob["postedAt"]) => {
  if (value == null || value === "") return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};
const cut = (value: string | null | undefined, max: number) => value?.trim().slice(0, max) || null;
const webUrl = (value: string | null | undefined) => (value && /^https?:\/\//i.test(value) && value.length <= 2000 ? value : null);
const whole = (value: number | null | undefined) => (value && value > 0 && value < 2_000_000_000 ? Math.round(value) : null);

export function normalizeRaw(raw: RawJob) {
  const description = htmlToText(raw.description).slice(0, 60_000);
  const title = htmlToText(raw.title).slice(0, 300);
  const company = htmlToText(raw.company).slice(0, 200);
  const location = cut(raw.location, 300);
  const url = webUrl(raw.url);
  if (!url || !title || !company) return null;
  const experience = raw.experienceMin != null || raw.experienceMax != null
    ? { min: raw.experienceMin ?? null, max: raw.experienceMax ?? null }
    : parseExperience(`${title}\n${description}`);
  const salary = raw.salaryMin || raw.salaryMax
    ? { min: whole(raw.salaryMin), max: whole(raw.salaryMax), currency: cut(raw.salaryCurrency, 8) }
    : parseSalary(`${raw.salaryText ?? ""}\n${description}`);
  const employment = raw.employmentType && raw.employmentType !== "UNKNOWN" ? raw.employmentType : detectEmploymentType(title);
  return {
    externalId: raw.externalId.length > 190 ? sha256(raw.externalId) : raw.externalId,
    url,
    skills: extractJobSkills(title, description, raw.tags),
    data: {
      title,
      company,
      location,
      description,
      fingerprint: fingerprint({ company, title, location }),
      companyLogoUrl: raw.companyLogoUrl?.startsWith("https://") ? cut(raw.companyLogoUrl, 1000) : null,
      workMode: raw.workMode && raw.workMode !== "UNKNOWN" ? raw.workMode : detectWorkMode(title, location ?? "", description),
      employmentType: employment,
      qualifications: extractQualifications(description),
      salaryMin: salary.min,
      salaryMax: salary.max,
      salaryCurrency: salary.currency,
      salaryText: cut(raw.salaryText, 200),
      experienceMin: experience.min,
      experienceMax: experience.max,
      applyUrl: webUrl(raw.applyUrl) ?? url,
      applyEmail: cut(raw.applyEmail, 190)?.toLowerCase() ?? extractApplyEmail(description),
      postedAt: date(raw.postedAt),
      deadlineAt: date(raw.deadlineAt),
    },
  };
}

type Normalized = NonNullable<ReturnType<typeof normalizeRaw>>;

export interface IngestOutcome {
  jobId: string;
  outcome: "created" | "merged" | "updated";
}

async function upsertJob(userId: string, platform: string, item: Normalized, isPrivate: boolean): Promise<IngestOutcome> {
  const ownerKey = isPrivate ? userId : "public";
  const urlHash = sha256(canonicalUrl(item.url));
  /** A private import may attach to a public job the user can already see. */
  const visible = isPrivate
    ? { OR: [{ ownerKey }, { ownerKey: "public", matches: { some: { userId } } }] }
    : { ownerKey };

  const existing = await db.jobSource.findFirst({
    where: { ownerKey, OR: [{ platform, externalId: item.externalId }, { urlHash }] },
    include: { job: true },
  });
  if (existing) {
    await db.jobSource.update({ where: { id: existing.id }, data: { lastSeenAt: new Date() } });
    // Only the same source may rewrite a job, and only a job with the same visibility.
    if (existing.platform === platform && existing.externalId === item.externalId && existing.job.ownerKey === ownerKey) {
      await refresh(existing.job, item);
    }
    return { jobId: existing.jobId, outcome: "updated" };
  }

  // The same URL on a public job the user can see.
  if (isPrivate) {
    const sameUrl = await db.jobSource.findFirst({ where: { ownerKey: "public", urlHash, job: { matches: { some: { userId } } } } });
    if (sameUrl) return attach(sameUrl.jobId, ownerKey, platform, item, urlHash);
  }

  const candidates = await db.job.findMany({
    where: { AND: [visible, { fingerprint: item.data.fingerprint }] },
    include: { sources: { where: { ownerKey: { in: ["public", ownerKey] } } } },
    orderBy: { createdAt: "asc" },
    take: 20,
  });
  const duplicate = candidates.find((c) =>
    isSameOpening(
      { platform, description: item.data.description },
      { platforms: c.sources.map((s) => s.platform), description: c.description },
    ),
  );
  if (duplicate) {
    if (duplicate.ownerKey === ownerKey) await enrich(duplicate, platform, item);
    return attach(duplicate.id, ownerKey, platform, item, urlHash);
  }

  const job = await db.job.create({
    data: {
      ...item.data,
      ownerKey,
      sources: { create: { ownerKey, platform, externalId: item.externalId, url: item.url, urlHash } },
      skills: { create: item.skills },
    },
  });
  return { jobId: job.id, outcome: "created" };
}

async function attach(jobId: string, ownerKey: string, platform: string, item: Normalized, urlHash: string): Promise<IngestOutcome> {
  await db.jobSource.create({ data: { jobId, ownerKey, platform, externalId: item.externalId, url: item.url, urlHash } });
  return { jobId, outcome: "merged" };
}

async function replaceSkills(jobId: string, skills: Normalized["skills"]) {
  await db.$transaction([
    db.jobSkill.deleteMany({ where: { jobId } }),
    db.jobSkill.createMany({ data: skills.map((s) => ({ ...s, jobId })), skipDuplicates: true }),
  ]);
}

/** The posting changed at its source. */
async function refresh(job: Job, item: Normalized) {
  const changed = job.description !== item.data.description || job.title !== item.data.title;
  // A merged job may hold a fuller description from another source; do not shorten it.
  const keepText = item.data.description.length < job.description.length / 2;
  const { applyUrl: _a, ...data } = item.data;
  await db.job.update({
    where: { id: job.id },
    data: { ...data, ...(keepText ? { description: job.description } : {}), ...(changed ? { embedding: Prisma.DbNull } : {}) },
  });
  if (changed && !keepText) await replaceSkills(job.id, item.skills);
}

/** Fill gaps in a job with details from another source. */
async function enrich(job: Job, platform: string, item: Normalized) {
  const fill = Object.fromEntries(
    Object.entries(item.data).filter(([key, value]) => {
      const current = job[key as keyof Job];
      return value != null && value !== "UNKNOWN" && (current == null || current === "UNKNOWN");
    }),
  );
  const longer = item.data.description.length > job.description.length * 1.3;
  await db.job.update({
    where: { id: job.id },
    data: {
      ...fill,
      ...(longer ? { description: item.data.description } : {}),
      ...(DIRECT.has(platform) ? { applyUrl: item.data.applyUrl } : {}),
    },
  });
  if (longer) await replaceSkills(job.id, item.skills);
}

/** Stores one posting and makes it visible to the user. Safe to repeat. */
export async function ingestJob(userId: string, platform: string, raw: RawJob, options: { isPrivate?: boolean } = {}) {
  const item = normalizeRaw(raw);
  if (!item) return null;
  let result: IngestOutcome;
  try {
    result = await upsertJob(userId, platform, item, !!options.isPrivate);
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    // A concurrent sync created it first; the second pass finds it.
    result = await upsertJob(userId, platform, item, !!options.isPrivate);
  }
  const seen = await db.jobMatch.findUnique({ where: { userId_jobId: { userId, jobId: result.jobId } }, select: { id: true } });
  if (!seen) await db.jobMatch.createMany({ data: { userId, jobId: result.jobId }, skipDuplicates: true });
  return { ...result, newToUser: !seen };
}
