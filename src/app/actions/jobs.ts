"use server";

import { importJobSchema } from "@/lib/schemas";
import { db } from "@/server/db";
import { AppError } from "@/server/errors";
import { analyzeMatch, scoreMatches } from "@/server/matching/service";
import { importJob } from "@/server/platforms";
import { rateLimit } from "@/server/rate-limit";
import { withUser } from "./run";

async function visibleMatch(userId: string, jobId: string) {
  const match = await db.jobMatch.findUnique({ where: { userId_jobId: { userId, jobId } } });
  if (!match) throw new AppError("Job not found.");
  return match;
}

export async function setSavedAction(jobId: string, saved: boolean) {
  return withUser(async (userId) => {
    await visibleMatch(userId, jobId);
    if (saved) await db.savedJob.upsert({ where: { userId_jobId: { userId, jobId } }, create: { userId, jobId }, update: {} });
    else await db.savedJob.deleteMany({ where: { userId, jobId } });
    return saved ? "Saved for later." : "Removed from saved jobs.";
  });
}

export async function setIgnoredAction(jobId: string, ignored: boolean) {
  return withUser(async (userId) => {
    const match = await visibleMatch(userId, jobId);
    await db.jobMatch.update({ where: { id: match.id }, data: { ignoredAt: ignored ? new Date() : null } });
    return ignored ? "Job ignored. Find it under the Ignored view." : "Job restored.";
  });
}

export async function matchResumeAction(jobId: string) {
  return withUser(async (userId) => {
    await visibleMatch(userId, jobId);
    await rateLimit("match", userId, 60, 60 * 60);
    await scoreMatches(userId, [jobId]);
    return "Match score updated.";
  });
}

export async function analyzeMatchAction(jobId: string) {
  return withUser(async (userId) => {
    await rateLimit("ai", userId, 40, 60 * 60);
    await analyzeMatch(userId, jobId);
    return "AI analysis ready.";
  });
}

export async function rescoreAllAction() {
  return withUser(async (userId) => {
    await rateLimit("rescore", userId, 10, 60 * 60);
    const { scored } = await scoreMatches(userId);
    return `Scored ${scored} jobs.`;
  });
}

export async function importJobAction(input: unknown) {
  return withUser<{ jobId: string }>(async (userId) => {
    const data = importJobSchema.parse(input);
    await rateLimit("import", userId, 60, 60 * 60);
    const result = await importJob(userId, data);
    return {
      message: result.newToUser ? `Imported from ${result.platformName}.` : "You already had this job; it was merged, not duplicated.",
      data: { jobId: result.jobId },
    };
  });
}
