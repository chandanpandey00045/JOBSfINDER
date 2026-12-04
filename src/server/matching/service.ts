import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { DEFAULT_TITLES } from "@/lib/constants";
import { asStringArray } from "@/lib/utils";
import { AI_ENGINE, aiEnabled, document, embed, structured } from "../ai/client";
import { db } from "../db";
import { AppError } from "../errors";
import { notify } from "../notifications";
import { resumeData } from "../resumes/service";
import { resumeSearchTitles } from "../resumes/types";
import { cosine, scoreJob, type Candidate } from "./engine";

const EMBED_LIMIT = 200;

export async function getAutomation(userId: string) {
  const existing = await db.automationConfig.findUnique({ where: { userId } });
  return (
    existing ??
    db.automationConfig.upsert({
      where: { userId },
      update: {},
      create: {
        userId,
        preferredTitles: DEFAULT_TITLES,
        preferredLocations: [],
        workModes: ["REMOTE", "HYBRID", "ONSITE"],
      },
    })
  );
}

export async function buildCandidate(userId: string) {
  const [profile, skills, config, resumes] = await Promise.all([
    db.userProfile.findUnique({ where: { userId } }),
    db.userSkill.findMany({ where: { userId } }),
    getAutomation(userId),
    db.resume.findMany({
      where: { userId, archivedAt: null },
      include: { versions: { where: { kind: "ORIGINAL" } } },
      orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
    }),
  ]);
  const resume = resumes.find((r) => r.id === config.preferredResumeId) ?? resumes[0];
  const version = resume?.versions[0];
  const parsed = version ? resumeData(version.content) : null;
  const resumeSearch = config.useResumeForSearch && parsed !== null;
  const titles = parsed ? resumeSearchTitles(parsed, resume?.rawText) : [];
  const candidate: Candidate = {
    skills: resumeSearch ? parsed.skills : [...new Set([...skills.map((s) => s.name), ...(parsed?.skills ?? [])])],
    experienceYears: resumeSearch ? parsed.totalExperienceYears : config.experienceYears ?? profile?.experienceYears ?? parsed?.totalExperienceYears ?? null,
    titles: resumeSearch ? (titles.length ? titles : parsed.skills.slice(0, 5)) : asStringArray(config.preferredTitles),
    locations: config.useResumeForSearch ? [] : asStringArray(config.preferredLocations),
    workModes: asStringArray(config.workModes),
    expectedSalaryMin: config.expectedSalaryMin ?? profile?.expectedSalary ?? null,
    salaryCurrency: profile?.salaryCurrency ?? "INR",
  };
  const summary = [
    parsed?.headline, parsed?.summary, `Skills: ${candidate.skills.join(", ")}`, `Target roles: ${candidate.titles.join(", ")}`,
    ...(parsed?.experience.map((e) => `${e.title}: ${e.bullets.join(" ")}`) ?? []),
  ].filter(Boolean).join("\n");
  return { candidate, config, summary, resumeVersionId: version?.id ?? null };
}

/** Optional embedding similarity. Failure leaves the rule-based score untouched. */
async function semanticScores(summary: string, jobs: { id: string; title: string; description: string; embedding: unknown }[]) {
  const result = new Map<string, number>();
  if (!aiEnabled()) return result;
  try {
    const missing = jobs.filter((j) => !Array.isArray(j.embedding)).slice(0, EMBED_LIMIT);
    for (let i = 0; i < missing.length; i += 50) {
      const batch = missing.slice(i, i + 50);
      const vectors = await embed(batch.map((j) => `${j.title}\n${j.description}`));
      await Promise.all(batch.map((j, n) => {
        j.embedding = vectors[n];
        return db.job.update({ where: { id: j.id }, data: { embedding: vectors[n] } });
      }));
    }
    const [mine] = await embed([summary]);
    for (const job of jobs) {
      if (!Array.isArray(job.embedding)) continue;
      // Related text typically falls between 0.5 and 0.85; rescale that to 0-100.
      const similarity = cosine(mine, job.embedding as number[]);
      if (similarity) result.set(job.id, Math.round(Math.max(0, Math.min(1, (similarity - 0.5) / 0.35)) * 100));
    }
  } catch (error) {
    console.error("Embedding similarity unavailable", error instanceof Error ? error.message : error);
  }
  return result;
}

export async function scoreMatches(userId: string, jobIds?: string[]) {
  const { candidate, config, summary, resumeVersionId } = await buildCandidate(userId);
  let scored = 0;
  let strong = 0;
  let cursor: string | undefined;
  for (;;) {
    const batch = await db.jobMatch.findMany({
      where: { userId, ...(jobIds ? { jobId: { in: jobIds } } : {}) },
      include: { job: { include: { skills: true } } },
      orderBy: { id: "asc" },
      take: 200,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    if (!batch.length) break;
    cursor = batch.at(-1)!.id;
    const semantic = await semanticScores(summary, batch.map((m) => m.job));
    for (const match of batch) {
      const result = scoreJob(candidate, match.job);
      const similarity = semantic.get(match.jobId);
      let score = result.score;
      if (similarity !== undefined) {
        // Semantic similarity nudges the score; it cannot lift a role past the rule-based caps.
        score = Math.min(result.score + 10, Math.round(result.score * 0.85 + similarity * 0.15));
        result.reasons.push(`Semantic similarity between your profile and the posting: ${similarity}/100.`);
      }
      if (!match.scoredAt && score >= config.minMatchScore) strong++;
      await db.jobMatch.update({
        where: { id: match.id },
        data: {
          score,
          breakdown: result.breakdown,
          matchedSkills: result.matchedSkills,
          missingSkills: result.missingSkills,
          reasons: result.reasons,
          engine: similarity !== undefined ? `local+${AI_ENGINE}` : "local",
          resumeVersionId,
          scoredAt: new Date(),
        },
      });
      scored++;
    }
  }
  if (strong) {
    await notify(userId, {
      type: "MATCHES",
      title: `${strong} new matching job${strong === 1 ? "" : "s"}`,
      body: `Scored ${config.minMatchScore} or higher against your profile.`,
      href: "/matches",
      dedupeKey: `matches:${new Date().toISOString().slice(0, 13)}`,
    });
  }
  return { scored, strong };
}

const analysisSchema = z.object({
  verdict: z.enum(["strong", "possible", "weak"]),
  fitSummary: z.string(),
  strengths: z.array(z.string()),
  gaps: z.array(z.string()),
  resumeTips: z.array(z.string()),
  interviewTopics: z.array(z.string()),
});
export type Analysis = z.infer<typeof analysisSchema>;

export async function analyzeMatch(userId: string, jobId: string) {
  if (!aiEnabled()) throw new AppError("Set GEMINI_API_KEY to use AI analysis. The score and reasons shown come from the local engine.");
  const match = await db.jobMatch.findUnique({ where: { userId_jobId: { userId, jobId } }, include: { job: true } });
  if (!match) throw new AppError("Job not found.");
  const { summary } = await buildCandidate(userId);
  let analysis: Analysis;
  try {
    analysis = await structured(
      analysisSchema,
      "Assess honestly how well the candidate fits the job. Base every statement on the two documents. List real gaps. Resume tips must not suggest claiming experience the candidate lacks.",
      `${document("candidate", summary)}\n${document("job", `${match.job.title} at ${match.job.company}\n${match.job.description}`)}`,
    );
  } catch (error) {
    console.error("AI analysis failed", error instanceof Error ? error.message : error);
    throw new AppError("The AI analysis failed. Check your Gemini key, model and quota, then try again.");
  }
  await db.jobMatch.update({ where: { id: match.id }, data: { aiAnalysis: analysis as Prisma.InputJsonValue } });
  return analysis;
}
