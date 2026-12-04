import { randomUUID } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { audit } from "../audit";
import { db } from "../db";
import { AppError } from "../errors";
import { bestTitleMatch } from "../matching/engine";
import { expandSkills } from "../jobs/skills";
import { storage } from "../storage";
import { enqueue } from "../automation/queue";
import { DOCX_MIME, extractResumeText } from "./extract";
import { parseResume } from "./parse";
import { tailorResume } from "./tailor";
import { resumeSchema, type ResumeData } from "./types";

const MAX_RESUMES = 15;

export const resumeData = (content: unknown): ResumeData => resumeSchema.parse(content);

export const requestRematch = (userId: string) =>
  // Bucketed by 10 seconds so bursts of changes cause one recalculation.
  enqueue("MATCH_JOBS", {}, { userId, dedupeKey: `match:${userId}:${Math.floor(Date.now() / 10_000)}` });

export async function uploadResume(userId: string, file: { name: string; data: Buffer; title?: string }) {
  const count = await db.resume.count({ where: { userId, archivedAt: null } });
  if (count >= MAX_RESUMES) throw new AppError(`You can keep up to ${MAX_RESUMES} resumes. Delete one first.`);
  const { type, text } = await extractResumeText(file.data);
  const { data, engine } = await parseResume(text);

  const fileName = file.name.replace(/[^\w .()-]/g, "_").slice(-120) || `resume.${type}`;
  const storageKey = `resumes/${userId}/${randomUUID()}.${type}`;
  await storage.put(storageKey, file.data);
  const title = (file.title?.trim() || fileName.replace(/\.(pdf|docx)$/i, "")).slice(0, 150);

  let resume;
  try {
    resume = await db.resume.create({
      data: {
        userId,
        title,
        fileName,
        mimeType: type === "pdf" ? "application/pdf" : DOCX_MIME,
        size: file.data.length,
        storageKey,
        rawText: text,
        isDefault: count === 0,
        parseEngine: engine,
        versions: { create: { kind: "ORIGINAL", label: "Original", content: data, engine, targetRole: data.headline?.slice(0, 190) } },
      },
      include: { versions: true },
    });
  } catch (error) {
    await storage.remove(storageKey);
    throw error;
  }
  await importIntoProfile(userId, data);
  await audit("resume.upload", { userId, entity: "Resume", entityId: resume.id });
  await requestRematch(userId);
  return resume;
}

/** Adds parsed skills and fills only the profile fields the user has left empty. */
async function importIntoProfile(userId: string, data: ResumeData) {
  await db.userSkill.createMany({
    data: data.skills.slice(0, 60).map((name) => ({ userId, name: name.slice(0, 80), source: "resume" })),
    skipDuplicates: true,
  });
  const link = (host: string) => data.links.find((l) => l.toLowerCase().includes(host))?.slice(0, 500);
  const found = {
    headline: data.headline?.slice(0, 150),
    summary: data.summary,
    phone: data.phone?.slice(0, 30),
    location: data.location?.slice(0, 120),
    experienceYears: data.totalExperienceYears,
    currentTitle: data.experience[0]?.title?.slice(0, 120),
    currentCompany: data.experience[0]?.company?.slice(0, 120),
    linkedinUrl: link("linkedin.com"),
    githubUrl: link("github.com"),
  };
  const profile = await db.userProfile.upsert({ where: { userId }, create: { userId }, update: {} });
  const fill = Object.fromEntries(
    Object.entries(found).filter(([key, value]) => value != null && value !== "" && profile[key as keyof typeof found] == null),
  );
  await db.userProfile.update({
    where: { userId },
    data: { ...fill, ...(data.education.length && !profile.education ? { education: data.education as Prisma.InputJsonValue } : {}) },
  });
}

export async function ownedResume(userId: string, resumeId: string) {
  const resume = await db.resume.findFirst({ where: { id: resumeId, userId, archivedAt: null } });
  if (!resume) throw new AppError("Resume not found.");
  return resume;
}

export async function ownedVersion(userId: string, versionId: string) {
  const version = await db.resumeVersion.findFirst({ where: { id: versionId, resume: { userId } }, include: { resume: true } });
  if (!version) throw new AppError("Resume version not found.");
  return version;
}

export async function setDefaultResume(userId: string, resumeId: string) {
  await ownedResume(userId, resumeId);
  await db.$transaction([
    db.resume.updateMany({ where: { userId }, data: { isDefault: false } }),
    db.resume.update({ where: { id: resumeId }, data: { isDefault: true } }),
  ]);
  await requestRematch(userId);
}

export async function deleteResume(userId: string, resumeId: string) {
  const resume = await ownedResume(userId, resumeId);
  const used = await db.application.count({ where: { userId, resumeVersion: { resumeId } } });
  if (used) {
    // Keep the history of what was sent with each application.
    await db.resume.update({ where: { id: resumeId }, data: { archivedAt: new Date(), isDefault: false } });
    await db.application.updateMany({
      where: { userId, resumeVersion: { resumeId }, status: { in: ["SHORTLISTED", "READY_TO_APPLY"] }, submissionState: "NOT_STARTED" },
      data: { approvedAt: null, approvedHash: null },
    });
  } else {
    await db.resume.delete({ where: { id: resumeId } });
    await storage.remove(resume.storageKey);
  }
  if (resume.isDefault) {
    const next = await db.resume.findFirst({ where: { userId, archivedAt: null }, orderBy: { createdAt: "desc" } });
    if (next) await db.resume.update({ where: { id: next.id }, data: { isDefault: true } });
  }
  await db.automationConfig.updateMany({ where: { userId, preferredResumeId: resumeId }, data: { preferredResumeId: null } });
  await audit("resume.delete", { userId, entity: "Resume", entityId: resumeId });
}

/** Ranks the user's resume versions for a job by skill coverage and role fit. */
export async function recommendResumeVersions(userId: string, jobId: string) {
  const [job, versions, config] = await Promise.all([
    db.job.findUniqueOrThrow({ where: { id: jobId }, include: { skills: true } }),
    db.resumeVersion.findMany({
      where: { resume: { userId, archivedAt: null }, OR: [{ kind: "ORIGINAL" }, { jobId }] },
      include: { resume: true },
      orderBy: { createdAt: "desc" },
    }),
    db.automationConfig.findUnique({ where: { userId } }),
  ]);
  return versions
    .map((version) => {
      const data = resumeData(version.content);
      const owned = expandSkills(data.skills);
      const covered = job.skills.filter((s) => owned.has(s.name)).length;
      const coverage = job.skills.length ? covered / job.skills.length : 0.5;
      const role = bestTitleMatch([version.targetRole, data.headline].filter((t): t is string => !!t), job.title).value;
      const score = Math.round(
        coverage * 70 + role * 20 + (version.jobId === jobId ? 8 : 0) +
        (version.resumeId === config?.preferredResumeId ? 2 : 0) + (version.resume.isDefault ? 1 : 0),
      );
      return { id: version.id, label: `${version.resume.title} · ${version.label}`, score: Math.min(100, score), covered, total: job.skills.length };
    })
    .sort((a, b) => b.score - a.score);
}

export async function createTailoredVersion(userId: string, jobId: string, baseVersionId?: string) {
  const job = await db.job.findFirst({ where: { id: jobId, matches: { some: { userId } } }, include: { skills: true } });
  if (!job) throw new AppError("Job not found.");
  const sourceId = baseVersionId ?? (await recommendResumeVersions(userId, jobId))[0]?.id;
  if (!sourceId) throw new AppError("Upload a resume first.");
  let source = await ownedVersion(userId, sourceId);
  // Always tailor from the original so rewrites never compound.
  if (source.kind !== "ORIGINAL") {
    source = await db.resumeVersion.findFirstOrThrow({ where: { resumeId: source.resumeId, kind: "ORIGINAL" }, include: { resume: true } });
  }
  const skills = (await db.userSkill.findMany({ where: { userId } })).map((s) => s.name);
  const { result, engine } = await tailorResume(
    resumeData(source.content),
    { title: job.title, company: job.company, description: job.description, skills: job.skills.map((s) => s.name) },
    skills,
  );
  return db.resumeVersion.create({
    data: {
      resumeId: source.resumeId,
      jobId,
      kind: "TAILORED",
      label: `${job.title} @ ${job.company}`.slice(0, 190),
      targetRole: job.title.slice(0, 190),
      content: result,
      engine,
    },
  });
}
