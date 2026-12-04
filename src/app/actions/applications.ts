"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { draftSchema, idListSchema } from "@/lib/schemas";
import * as apps from "@/server/applications/service";
import { rateLimit } from "@/server/rate-limit";
import { AppError } from "@/server/errors";
import { withUser } from "./run";

const id = z.string().min(1).max(40);
const note = z.string().max(2000);

export async function shortlistAction(jobId: string) {
  return withUser(async (userId) => {
    await apps.ensureApplication(userId, id.parse(jobId));
    return "Added to your shortlist.";
  });
}

/** "Apply Now": prepare a draft (if still editable) and open its review page. */
export async function applyNowAction(jobId: string) {
  return withUser(async (userId) => {
    const app = await apps.ensureApplication(userId, id.parse(jobId));
    if (app.submissionState === "NOT_STARTED" && app.status === "SHORTLISTED") {
      await rateLimit("prepare", userId, 100, 60 * 60);
      await apps.prepareApplication(userId, jobId);
    }
    redirect(`/applications/${app.id}`);
  });
}

export async function prepareAction(jobId: string, options: { resumeVersionId?: string; tailor?: boolean; regenerateLetter?: boolean } = {}) {
  return withUser<{ id: string }>(async (userId) => {
    await rateLimit("prepare", userId, 100, 60 * 60);
    const parsed = z.object({ resumeVersionId: id.optional(), tailor: z.boolean().optional(), regenerateLetter: z.boolean().optional() }).parse(options);
    const appId = await apps.prepareApplication(userId, id.parse(jobId), parsed);
    return { message: "Draft prepared. Review it before approving.", data: { id: appId } };
  });
}

/** "Generate Cover Letter" from a job card. */
export async function coverLetterAction(jobId: string) {
  return withUser(async (userId) => {
    await rateLimit("prepare", userId, 100, 60 * 60);
    const appId = await apps.prepareApplication(userId, id.parse(jobId), { regenerateLetter: true });
    redirect(`/applications/${appId}`);
  });
}

export async function bulkPrepareAction(jobIds: string[]) {
  return withUser<apps.ItemResult[]>(async (userId) => {
    const ids = idListSchema.parse(jobIds);
    await rateLimit("bulk-prepare", userId, 10, 60 * 60);
    const results: apps.ItemResult[] = [];
    for (const jobId of ids) {
      try {
        const appId = await apps.prepareApplication(userId, jobId);
        const app = await apps.getApplication(userId, appId);
        results.push({ id: appId, label: `${app.job.title} · ${app.job.company}`, ok: true, message: "Ready for review." });
      } catch (error) {
        if (!(error instanceof AppError)) console.error(error);
        results.push({ id: jobId, label: jobId, ok: false, message: error instanceof AppError ? error.message : "Could not prepare." });
      }
    }
    const ready = results.filter((r) => r.ok).length;
    return { message: `${ready} of ${ids.length} prepared.`, data: results };
  });
}

export async function updateDraftAction(appId: string, input: unknown) {
  return withUser(async (userId) => {
    await apps.updateDraft(userId, id.parse(appId), draftSchema.parse(input));
    return "Saved. Review and approve when ready.";
  });
}

export async function approveAction(items: { id: string; hash: string }[]) {
  return withUser<apps.ItemResult[]>(async (userId) => {
    const parsed = z.array(z.object({ id, hash: z.string().length(64) })).min(1).max(50).parse(items);
    const results = await apps.approveApplications(userId, parsed);
    const ok = results.filter((r) => r.ok).length;
    return { message: `${ok} of ${results.length} approved.`, data: results };
  });
}

export async function startAction(appIds: string[]) {
  return withUser<apps.ItemResult[]>(async (userId) => {
    const ids = idListSchema.parse(appIds);
    const results = await apps.startApplications(userId, ids);
    // Email applications are delivered now, one after another; the worker retries any that remain.
    const { runDueTasks } = await import("@/server/automation/handlers");
    await runDueTasks({ filter: { userId, type: "SEND_APPLICATION" }, limit: ids.length, deadlineMs: 120_000 });
    for (const result of results.filter((r) => r.ok)) {
      const app = await apps.getApplication(userId, result.id);
      if (app.submissionState === "SENT_UNCONFIRMED") result.message = "Email sent. Awaiting confirmation from the employer.";
      if (app.submissionState === "QUEUED") result.message = "Queued. It will be retried automatically.";
      if (app.submissionState === "FAILED" || app.submissionState === "UNKNOWN") {
        result.ok = false;
        result.message = app.failureReason ?? "Delivery failed.";
      }
    }
    return { message: "Finished processing. See the result for each application.", data: results };
  });
}

export async function revokeApprovalAction(appId: string) {
  return withUser(async (userId) => {
    await apps.revokeApproval(userId, id.parse(appId));
    return "Approval withdrawn.";
  });
}

export async function openedAction(appId: string) {
  return withUser(async (userId) => {
    await apps.markOpened(userId, id.parse(appId));
  });
}

export async function confirmAction(appId: string, text: string) {
  return withUser(async (userId) => {
    await apps.confirmSubmission(userId, id.parse(appId), note.parse(text));
    return "Recorded as applied.";
  });
}

export async function failAction(appId: string, text: string) {
  return withUser(async (userId) => {
    await apps.reportFailure(userId, id.parse(appId), note.parse(text));
    return "Recorded as not submitted.";
  });
}

export async function recordExternalAction(jobId: string, text: string) {
  return withUser(async (userId) => {
    await apps.recordExternalApplication(userId, id.parse(jobId), note.parse(text));
    return "Recorded as applied.";
  });
}

export async function statusAction(appId: string, status: string, interviewAt: string) {
  return withUser(async (userId) => {
    await apps.setPipelineStatus(userId, id.parse(appId), status, interviewAt || undefined);
    return "Status updated.";
  });
}

export async function notesAction(appId: string, notes: string, remindAt: string) {
  return withUser(async (userId) => {
    await apps.saveNotes(userId, id.parse(appId), z.string().max(10_000).parse(notes), z.string().max(40).parse(remindAt));
    return "Notes saved.";
  });
}

export async function removeApplicationAction(appId: string) {
  return withUser(async (userId) => {
    await apps.removeApplication(userId, id.parse(appId));
    redirect("/applications");
  });
}
