"use server";

import { automationSchema, profileSchema } from "@/lib/schemas";
import { splitList } from "@/lib/utils";
import { runDailyDiscovery, runDueTasks } from "@/server/automation/handlers";
import { isValidTimezone, nextRunAt } from "@/server/automation/time";
import { audit } from "@/server/audit";
import { db } from "@/server/db";
import { AppError } from "@/server/errors";
import { canonicalSkill } from "@/server/jobs/skills";
import { mailConfigured } from "@/server/mail";
import { connectPlatform, discoverFromResume, disconnectPlatform, syncPlatform } from "@/server/platforms";
import { rateLimit } from "@/server/rate-limit";
import { createTailoredVersion, deleteResume, requestRematch, setDefaultResume, uploadResume } from "@/server/resumes/service";
import { MAX_RESUME_BYTES } from "@/server/resumes/extract";
import { withUser } from "./run";

const orNull = (value: string) => value || null;
const numberOrNull = (value: string) => (value === "" ? null : Number(value));

/** Recalculates match scores right away rather than waiting for the worker. */
async function rematchNow(userId: string) {
  await requestRematch(userId);
  await runDueTasks({ filter: { userId, type: "MATCH_JOBS" }, limit: 1 });
}

export async function saveProfileAction(input: unknown) {
  return withUser(async (userId) => {
    const p = profileSchema.parse(input);
    const skills = [...new Set(splitList(p.skills).map((s) => canonicalSkill(s).slice(0, 80)))].slice(0, 100);
    const data = {
      headline: orNull(p.headline), summary: orNull(p.summary), phone: orNull(p.phone), location: orNull(p.location),
      experienceYears: numberOrNull(p.experienceYears), currentTitle: orNull(p.currentTitle), currentCompany: orNull(p.currentCompany),
      noticePeriodDays: numberOrNull(p.noticePeriodDays) === null ? null : Math.round(Number(p.noticePeriodDays)),
      currentSalary: p.currentSalary === "" ? null : Math.round(Number(p.currentSalary)),
      expectedSalary: p.expectedSalary === "" ? null : Math.round(Number(p.expectedSalary)),
      salaryCurrency: p.salaryCurrency, linkedinUrl: orNull(p.linkedinUrl), githubUrl: orNull(p.githubUrl),
      portfolioUrl: orNull(p.portfolioUrl), workAuthorization: orNull(p.workAuthorization),
    };
    await db.$transaction([
      db.user.update({ where: { id: userId }, data: { name: p.name } }),
      db.userProfile.upsert({ where: { userId }, create: { userId, ...data }, update: data }),
      db.userSkill.deleteMany({ where: { userId } }),
      db.userSkill.createMany({ data: skills.map((name) => ({ userId, name })), skipDuplicates: true }),
    ]);
    await audit("profile.update", { userId });
    await rematchNow(userId);
    return "Profile saved.";
  });
}

export async function saveAutomationAction(input: unknown) {
  return withUser(async (userId) => {
    const a = automationSchema.parse(input);
    if (!isValidTimezone(a.timezone)) throw new AppError("Choose a valid timezone.");
    if (a.preferredResumeId) {
      const owned = await db.resume.count({ where: { id: a.preferredResumeId, userId, archivedAt: null } });
      if (!owned) throw new AppError("That resume was not found.");
    }
    if (a.autoSubmitEmailApplications) {
      if (!a.discoveryEnabled) throw new AppError("Enable daily job discovery before enabling automatic email applications.");
      if (!mailConfigured()) throw new AppError("Configure SMTP email delivery before enabling automatic email applications.");
      const user = await db.user.findUniqueOrThrow({ where: { id: userId }, include: { profile: true } });
      if (!user.name || !user.profile?.phone) throw new AppError("Add your name and phone number to your profile before enabling automatic email applications.");
      const resume = await db.resume.findFirst({
        where: { userId, archivedAt: null, ...(a.preferredResumeId ? { id: a.preferredResumeId } : { isDefault: true }) },
      });
      if (!resume) throw new AppError("Upload and select a default resume before enabling automatic email applications.");
    }
    const data = {
      discoveryEnabled: a.discoveryEnabled, autoPrepare: a.autoPrepare,
      autoSubmitEmailApplications: a.autoSubmitEmailApplications, emailNotifications: a.emailNotifications,
      useResumeForSearch: a.useResumeForSearch,
      preferredTitles: splitList(a.preferredTitles).slice(0, 20), preferredLocations: splitList(a.preferredLocations).slice(0, 20),
      workModes: a.workModes, expectedSalaryMin: a.expectedSalaryMin === "" ? null : Math.round(Number(a.expectedSalaryMin)),
      experienceYears: numberOrNull(a.experienceYears), minMatchScore: a.minMatchScore, dailyApplyLimit: a.dailyApplyLimit,
      preferredResumeId: orNull(a.preferredResumeId), runHour: a.runHour, timezone: a.timezone,
      nextRunAt: a.discoveryEnabled ? nextRunAt(a.runHour, a.timezone) : null,
    };
    await db.automationConfig.upsert({ where: { userId }, create: { userId, ...data }, update: data });
    await audit("automation.update", { userId, metadata: { discoveryEnabled: a.discoveryEnabled, autoPrepare: a.autoPrepare, autoSubmitEmailApplications: a.autoSubmitEmailApplications } });
    await rematchNow(userId);
    return "Settings saved.";
  });
}

export async function runDiscoveryNowAction() {
  return withUser(async (userId) => {
    await rateLimit("discovery", userId, 6, 60 * 60);
    return runDailyDiscovery(userId);
  });
}

export async function searchFromResumeAction() {
  return withUser(async (userId) => {
    await rateLimit("resume-search", userId, 20, 60 * 60);
    return discoverFromResume(userId);
  });
}

export async function connectPlatformAction(platform: string, values: Record<string, string>) {
  return withUser(async (userId) => {
    await rateLimit("connect", userId, 60, 60 * 60);
    await connectPlatform(userId, platform, values);
    return "Connected.";
  });
}

export async function disconnectPlatformAction(platform: string) {
  return withUser(async (userId) => {
    await disconnectPlatform(userId, platform);
    return "Disconnected and stored credentials removed.";
  });
}

export async function syncPlatformAction(platform: string) {
  return withUser(async (userId) => {
    await rateLimit("sync", userId, 40, 60 * 60);
    const result = await syncPlatform(userId, platform);
    if (result.skipped) throw new AppError(result.message);
    return result.message;
  });
}

export async function uploadResumeAction(form: FormData) {
  return withUser<{ id: string }>(async (userId) => {
    const file = form.get("file");
    if (!(file instanceof File) || !file.size) throw new AppError("Choose a file to upload.");
    if (file.size > MAX_RESUME_BYTES) throw new AppError("Resumes must be 4 MB or smaller.");
    await rateLimit("upload", userId, 20, 60 * 60);
    const resume = await uploadResume(userId, { name: file.name, data: Buffer.from(await file.arrayBuffer()), title: String(form.get("title") ?? "") });
    await runDueTasks({ filter: { userId, type: "MATCH_JOBS" }, limit: 1 });
    return { message: `Resume uploaded and read (${resume.parseEngine === "local" ? "local parser" : "AI parser"}). Check the extracted details.`, data: { id: resume.id } };
  });
}

export async function defaultResumeAction(resumeId: string) {
  return withUser(async (userId) => {
    await setDefaultResume(userId, resumeId);
    return "Default resume updated.";
  });
}

export async function deleteResumeAction(resumeId: string) {
  return withUser(async (userId) => {
    await deleteResume(userId, resumeId);
    return "Resume deleted.";
  });
}

export async function tailorAction(jobId: string, baseVersionId?: string) {
  return withUser<{ resumeId: string }>(async (userId) => {
    await rateLimit("ai", userId, 40, 60 * 60);
    const version = await createTailoredVersion(userId, jobId, baseVersionId);
    return {
      message: `Tailored version created (${version.engine === "local" ? "local engine: reordered for relevance" : "AI rewrite"}). Check it before use.`,
      data: { resumeId: version.resumeId },
    };
  });
}

export async function readNotificationsAction(id?: string) {
  return withUser(async (userId) => {
    await db.notification.updateMany({ where: { userId, readAt: null, ...(id ? { id } : {}) }, data: { readAt: new Date() } });
  });
}
