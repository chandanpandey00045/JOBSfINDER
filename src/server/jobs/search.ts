import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { EMPLOYMENT_TYPES, WORK_MODES } from "@/lib/constants";
import { splitList } from "@/lib/utils";
import { db } from "../db";
import { canonicalSkill } from "./skills";

export const PAGE_SIZE = 20;

const text = z.string().trim().max(200).optional().catch(undefined);
const number = z.coerce.number().min(0).max(1_000_000_000).optional().catch(undefined);

/** Unknown or malformed URL parameters are ignored, never errors. */
export const searchSchema = z.object({
  q: text,
  skills: text,
  company: text,
  location: text,
  qualification: text,
  platform: text,
  experience: number,
  salaryMin: number,
  days: number,
  minScore: number,
  workMode: z.enum(WORK_MODES).optional().catch(undefined),
  employmentType: z.enum(EMPLOYMENT_TYPES).optional().catch(undefined),
  view: z.enum(["all", "saved", "ignored"]).catch("all"),
  sort: z.enum(["score", "posted", "company", "title", "salary"]).catch("score"),
  dir: z.enum(["asc", "desc"]).optional().catch(undefined),
  page: z.coerce.number().int().min(1).max(10_000).catch(1),
});
export type SearchParams = z.infer<typeof searchSchema>;

export function parseSearch(input: Record<string, string | string[] | undefined>) {
  const single = Object.fromEntries(
    Object.entries(input).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]).filter(([, v]) => v !== ""),
  );
  return searchSchema.parse(single);
}

export function buildWhere(userId: string, p: SearchParams): Prisma.JobMatchWhereInput {
  const job: Prisma.JobWhereInput[] = [];
  if (p.q) job.push({ OR: [{ title: { contains: p.q } }, { company: { contains: p.q } }, { description: { contains: p.q } }] });
  for (const skill of splitList(p.skills).slice(0, 10)) job.push({ skills: { some: { name: canonicalSkill(skill) } } });
  if (p.company) job.push({ company: { contains: p.company } });
  if (p.location) job.push({ location: { contains: p.location } });
  if (p.qualification) job.push({ qualifications: { contains: p.qualification } });
  if (p.platform) job.push({ sources: { some: { platform: p.platform, ownerKey: { in: ["public", userId] } } } });
  // Jobs that state no requirement stay visible: absence is not a mismatch.
  if (p.experience !== undefined) job.push({ OR: [{ experienceMin: null }, { experienceMin: { lte: p.experience } }] });
  if (p.salaryMin) job.push({ OR: [{ salaryMax: { gte: p.salaryMin } }, { salaryMax: null, salaryMin: { gte: p.salaryMin } }] });
  if (p.days) job.push({ postedAt: { gte: new Date(Date.now() - p.days * 86_400_000) } });
  if (p.workMode) job.push({ workMode: p.workMode });
  if (p.employmentType) job.push({ employmentType: p.employmentType });
  if (p.view === "saved") job.push({ savedBy: { some: { userId } } });
  return {
    userId,
    ignoredAt: p.view === "ignored" ? { not: null } : null,
    ...(p.minScore ? { score: { gte: p.minScore } } : {}),
    job: { AND: job },
  };
}

export const jobInclude = (userId: string) =>
  ({
    skills: { orderBy: [{ required: "desc" }, { name: "asc" }] },
    sources: { where: { ownerKey: { in: ["public", userId] } }, orderBy: { createdAt: "asc" } },
    savedBy: { where: { userId } },
    applications: { where: { userId } },
  }) satisfies Prisma.JobInclude;

export async function searchJobs(userId: string, params: SearchParams) {
  const where = buildWhere(userId, params);
  const dir = params.dir ?? (["company", "title"].includes(params.sort) ? "asc" : "desc");
  const orderBy: Prisma.JobMatchOrderByWithRelationInput =
    params.sort === "score" ? { score: dir }
    : params.sort === "posted" ? { job: { postedAt: dir } }
    : params.sort === "salary" ? { job: { salaryMax: dir } }
    : { job: { [params.sort]: dir } };
  const [items, total] = await Promise.all([
    db.jobMatch.findMany({
      where,
      orderBy: [orderBy, { createdAt: "desc" }, { id: "asc" }],
      include: { job: { include: jobInclude(userId) } },
      skip: (params.page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
    db.jobMatch.count({ where }),
  ]);
  return { items, total, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)) };
}

export async function getJobForUser(userId: string, jobId: string) {
  return db.jobMatch.findUnique({
    where: { userId_jobId: { userId, jobId } },
    include: { job: { include: jobInclude(userId) } },
  });
}
