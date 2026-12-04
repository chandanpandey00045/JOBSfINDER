/**
 * Prepare -> review -> approve -> submit -> confirm.
 * Only functions called from a user action may approve or confirm; automation may only prepare.
 */
import type { Application, Prisma } from "@/generated/prisma/client";
import { FIELD_LABELS, PIPELINE_STATUSES } from "@/lib/constants";
import type { DraftInput } from "@/lib/schemas";
import { platformForUrl } from "@/lib/platforms";
import { audit } from "../audit";
import { sha256, stableStringify } from "../crypto";
import { db, isUniqueViolation } from "../db";
import { AppError } from "../errors";
import { definitelyNotSent, permanentlyRejected } from "../mail";
import { notify } from "../notifications";
import { createTailoredVersion, ownedVersion, recommendResumeVersions, resumeData } from "../resumes/service";
import { writeCoverLetter } from "../resumes/tailor";
import { enqueue } from "../automation/queue";
import { startOfDay } from "../automation/time";
import { adapterFor, emailAdapter } from "./adapters";
import { canApprove, canConfirm, canEdit, canRemove, canReportFailure, canSetPipelineStatus } from "./state";

const include = {
  job: { include: { skills: true } },
  resumeVersion: { include: { resume: true } },
  coverLetter: true,
} satisfies Prisma.ApplicationInclude;

export type FullApplication = Prisma.ApplicationGetPayload<{ include: typeof include }>;

export async function getApplication(userId: string, id: string) {
  const app = await db.application.findFirst({ where: { id, userId }, include });
  if (!app) throw new AppError("Application not found.");
  return app;
}

async function record(app: Pick<Application, "id">, event: string, detail?: string) {
  const now = await db.application.findUniqueOrThrow({ where: { id: app.id } });
  await db.applicationHistory.create({
    data: {
      applicationId: now.id,
      status: now.status,
      submissionState: now.submissionState,
      event,
      detail: detail?.slice(0, 990),
      resumeVersionId: now.resumeVersionId,
      coverLetterId: now.coverLetterId,
    },
  });
}

/** Applies a change only if the application is still in the state we checked. */
async function transition(app: Application, data: Prisma.ApplicationUncheckedUpdateManyInput, event: string, detail?: string) {
  const result = await db.application.updateMany({
    where: { id: app.id, status: app.status, submissionState: app.submissionState, approvalRevision: app.approvalRevision },
    data,
  });
  if (!result.count) throw new AppError("This application just changed. Refresh and try again.");
  await record(app, event, detail);
}

const NOT_APPROVED = { approvedAt: null, approvedHash: null, autoApproved: false } as const;

export async function ensureApplication(userId: string, jobId: string) {
  const match = await db.jobMatch.findUnique({
    where: { userId_jobId: { userId, jobId } },
    include: { job: { include: { sources: { where: { ownerKey: { in: ["public", userId] } }, orderBy: { createdAt: "asc" } } } } },
  });
  if (!match) throw new AppError("Job not found.");
  const existing = await db.application.findUnique({ where: { userId_jobId: { userId, jobId } } });
  if (existing) return existing;
  const platform = match.job.sources.find((s) => s.url === match.job.applyUrl)?.platform ?? match.job.sources[0]?.platform ?? platformForUrl(match.job.applyUrl);
  try {
    const app = await db.application.create({
      data: { userId, jobId, platform, idempotencyKey: sha256(`${userId}:${jobId}`) },
    });
    await record(app, "Shortlisted");
    return app;
  } catch (error) {
    if (isUniqueViolation(error)) return db.application.findUniqueOrThrow({ where: { userId_jobId: { userId, jobId } } });
    throw error;
  }
}

async function profileFields(userId: string): Promise<Record<string, string>> {
  const user = await db.user.findUniqueOrThrow({ where: { id: userId }, include: { profile: true } });
  const p = user.profile;
  const values: Record<string, unknown> = { fullName: user.name, email: user.email, ...p };
  return Object.fromEntries(Object.keys(FIELD_LABELS).map((key) => [key, values[key] == null ? "" : String(values[key])]));
}

/** Builds a draft from the approved profile. It never approves or sends anything. */
export async function prepareApplication(
  userId: string,
  jobId: string,
  options: { resumeVersionId?: string; tailor?: boolean; regenerateLetter?: boolean } = {},
) {
  const app = await ensureApplication(userId, jobId);
  if (!canEdit(app)) throw new AppError("This application is already in progress or submitted.");
  const job = await db.job.findUniqueOrThrow({ where: { id: jobId }, include: { skills: true } });

  let versionId = options.resumeVersionId ?? app.resumeVersionId ?? undefined;
  if (options.tailor) versionId = (await createTailoredVersion(userId, jobId, versionId)).id;
  versionId ??= (await recommendResumeVersions(userId, jobId))[0]?.id;
  if (!versionId) throw new AppError("Upload a resume before preparing applications.");
  const version = await ownedVersion(userId, versionId);
  if (version.resume.archivedAt) throw new AppError("That resume was deleted. Choose another.");

  const fields = await profileFields(userId);
  let letter = options.regenerateLetter
    ? null
    : await db.coverLetter.findFirst({ where: { userId, jobId, resumeVersionId: version.id }, orderBy: { createdAt: "desc" } });
  if (!letter) {
    const skills = (await db.userSkill.findMany({ where: { userId } })).map((s) => s.name);
    const { result, engine } = await writeCoverLetter(
      resumeData(version.content),
      { title: job.title, company: job.company, description: job.description, skills: job.skills.map((s) => s.name) },
      fields.fullName || "Applicant",
      skills,
    );
    letter = await db.coverLetter.create({ data: { userId, jobId, resumeVersionId: version.id, content: result, engine } });
  }

  await transition(
    app,
    {
      status: "READY_TO_APPLY",
      submissionState: "NOT_STARTED",
      method: emailAdapter.unavailableReason(job) ? "ASSISTED" : "EMAIL",
      resumeVersionId: version.id,
      coverLetterId: letter.id,
      // Answers the user already edited are kept.
      fields: { ...fields, ...((app.fields as Record<string, string> | null) ?? {}) },
      failureReason: null,
      ...NOT_APPROVED,
    },
    "Draft prepared",
    `Resume: ${version.resume.title} (${version.label})`,
  );
  return app.id;
}

export async function updateDraft(userId: string, id: string, input: DraftInput) {
  const app = await getApplication(userId, id);
  if (!canEdit(app)) throw new AppError("This application can no longer be edited.");
  const version = await ownedVersion(userId, input.resumeVersionId);
  const reason = adapterFor(input.method).unavailableReason(app.job);
  if (reason) throw new AppError(reason);
  const fields = Object.fromEntries(Object.keys(FIELD_LABELS).map((key) => [key, input.fields[key] ?? ""]));
  let coverLetterId = app.coverLetterId;
  if (input.coverLetter !== (app.coverLetter?.content ?? "")) {
    // Earlier letters are kept so history shows what each submission contained.
    coverLetterId = input.coverLetter
      ? (await db.coverLetter.create({ data: { userId, jobId: app.jobId, resumeVersionId: version.id, content: input.coverLetter, engine: "edited" } })).id
      : null;
  }
  await transition(
    app,
    { resumeVersionId: version.id, coverLetterId, method: input.method, fields, status: "READY_TO_APPLY", submissionState: "NOT_STARTED", failureReason: null, ...NOT_APPROVED },
    "Draft edited",
  );
}

/** Everything that would be submitted, with a hash identifying exactly this content. */
export function previewOf(app: FullApplication) {
  const fields = (app.fields ?? {}) as Record<string, string>;
  const content = {
    jobId: app.jobId,
    applyUrl: app.job.applyUrl,
    applyEmail: app.method === "EMAIL" ? app.job.applyEmail : null,
    method: app.method,
    resumeVersionId: app.resumeVersionId,
    resume: app.resumeVersion?.content ?? null,
    coverLetter: app.coverLetter?.content ?? "",
    fields,
  };
  const problems: string[] = [];
  if (!app.resumeVersion) problems.push("Choose a resume.");
  else if (app.resumeVersion.resume.archivedAt) problems.push("The chosen resume was deleted.");
  if (!fields.fullName) problems.push("Add your full name.");
  if (!fields.email) problems.push("Add your email.");
  if (!fields.phone) problems.push("Add your phone number.");
  const reason = adapterFor(app.method).unavailableReason(app.job);
  if (reason) problems.push(reason);
  const warnings: string[] = [];
  if (app.job.deadlineAt && app.job.deadlineAt < new Date()) warnings.push("The application deadline has passed.");
  if (!content.coverLetter) warnings.push("No cover letter is included.");
  return { hash: sha256(stableStringify(content)), problems, warnings };
}

async function remainingToday(userId: string) {
  const config = await db.automationConfig.findUnique({ where: { userId } });
  const since = startOfDay(config?.timezone ?? "Asia/Kolkata");
  const used = await db.application.count({ where: { userId, OR: [{ approvedAt: { gte: since } }, { submittedAt: { gte: since } }] } });
  return { limit: config?.dailyApplyLimit ?? 10, remaining: Math.max(0, (config?.dailyApplyLimit ?? 10) - used) };
}

export const dailyAllowance = remainingToday;

export interface ItemResult {
  id: string;
  label: string;
  ok: boolean;
  message: string;
}

async function each(userId: string, ids: string[], run: (app: FullApplication) => Promise<string>) {
  const results: ItemResult[] = [];
  // Deliberately sequential: one application at a time, in the order chosen.
  for (const id of ids) {
    let label = id;
    try {
      const app = await getApplication(userId, id);
      label = `${app.job.title} · ${app.job.company}`;
      results.push({ id, label, ok: true, message: await run(app) });
    } catch (error) {
      if (!(error instanceof AppError)) console.error("Application step failed", id, error);
      results.push({ id, label, ok: false, message: error instanceof AppError ? error.message : "Something went wrong." });
    }
  }
  return results;
}

/** The user approves the exact content they reviewed, identified by its hash. */
export async function approveApplications(userId: string, items: { id: string; hash: string }[]) {
  const hashes = new Map(items.map((i) => [i.id, i.hash]));
  return each(userId, [...hashes.keys()], async (app) => {
    if (!canApprove(app)) throw new AppError(app.approvedAt ? "Already approved." : "Not ready for approval.");
    if (app.approvedAt) return "Already approved.";
    const preview = previewOf(app);
    if (preview.problems.length) throw new AppError(preview.problems.join(" "));
    if (preview.hash !== hashes.get(app.id)) throw new AppError("The application changed after you reviewed it. Review it again.");
    // Serialised per user so parallel approvals cannot exceed the daily limit.
    await withUserLock(userId, async () => {
      const { limit, remaining } = await remainingToday(userId);
      if (!remaining) throw new AppError(`Daily limit of ${limit} applications reached. Change it in Automation, or continue tomorrow.`);
      await transition(app, { approvedAt: new Date(), approvedHash: preview.hash, autoApproved: false, approvalRevision: { increment: 1 } }, "Approved by you");
    });
    await audit("application.approve", { userId, entity: "Application", entityId: app.id });
    return "Approved.";
  });
}

const locks = new Map<string, Promise<unknown>>();
async function withUserLock<T>(userId: string, run: () => Promise<T>): Promise<T> {
  const previous = locks.get(userId) ?? Promise.resolve();
  const current = previous.catch(() => {}).then(run);
  locks.set(userId, current);
  try {
    return await current;
  } finally {
    if (locks.get(userId) === current) locks.delete(userId);
  }
}

/** Uses the user's standing opt-in only for an eligible email application. */
export async function autoSubmitEmailApplication(userId: string, id: string) {
  const app = await getApplication(userId, id);
  const config = await db.automationConfig.findUnique({ where: { userId } });
  if (!config?.autoSubmitEmailApplications) throw new AppError("Automatic email applications are not enabled.");
  if (app.method !== "EMAIL" || !app.job.applyEmail) throw new AppError("Automatic submission is limited to jobs with an application email.");
  if (!canApprove(app)) throw new AppError("This application is no longer ready for automatic submission.");

  await withUserLock(userId, async () => {
    const [current, currentConfig, match] = await Promise.all([
      getApplication(userId, id),
      db.automationConfig.findUnique({ where: { userId } }),
      db.jobMatch.findUnique({ where: { userId_jobId: { userId, jobId: app.jobId } } }),
    ]);
    if (!currentConfig?.autoSubmitEmailApplications || !currentConfig.discoveryEnabled) {
      throw new AppError("Automatic email applications have been turned off.");
    }
    if (current.method !== "EMAIL" || !current.job.applyEmail || !canApprove(current)) {
      throw new AppError("This application is no longer eligible for automatic email submission.");
    }
    if (!match || match.ignoredAt || match.score < currentConfig.minMatchScore) {
      throw new AppError("This job no longer meets your automatic-application match threshold.");
    }
    if (current.job.deadlineAt && current.job.deadlineAt < new Date()) {
      throw new AppError("The application deadline has passed.");
    }
    const preview = previewOf(current);
    if (preview.problems.length) throw new AppError(preview.problems.join(" "));

    const { limit, remaining } = await remainingToday(userId);
    if (!remaining) throw new AppError(`Daily limit of ${limit} applications reached.`);
    await transition(
      current,
      { approvedAt: new Date(), approvedHash: preview.hash, autoApproved: true, approvalRevision: { increment: 1 } },
      "Approved by standing email auto-apply consent",
    );
  });

  await audit("application.auto_approve", { userId, entity: "Application", entityId: id, metadata: { method: "EMAIL" } });
  const [result] = await startApplications(userId, [id]);
  if (!result?.ok) throw new AppError(result?.message ?? "The email application could not be queued.");
  return result.message;
}

export async function revokeApproval(userId: string, id: string) {
  const app = await getApplication(userId, id);
  if (!app.approvedAt || !["NOT_STARTED", "AWAITING_USER", "QUEUED"].includes(app.submissionState)) {
    throw new AppError("There is no approval to withdraw.");
  }
  await transition(app, { ...NOT_APPROVED, submissionState: "NOT_STARTED" }, "Approval withdrawn");
}

/** Starts submission of approved applications. */
export async function startApplications(userId: string, ids: string[]) {
  return each(userId, ids, async (app) => {
    if (!app.approvedAt || !app.approvedHash) throw new AppError("Approve this application first.");
    if (app.submissionState === "AWAITING_USER") return "Waiting for you to submit on the employer's page.";
    if (!canApprove(app)) throw new AppError("This application has already been processed.");
    const preview = previewOf(app);
    if (preview.problems.length || preview.hash !== app.approvedHash) {
      await transition(app, NOT_APPROVED, "Approval cancelled: content changed");
      throw new AppError("Something changed after approval. Review and approve again.");
    }
    if (app.method === "ASSISTED") {
      await transition(app, { submissionState: "AWAITING_USER" }, "Assisted application started");
      return "Ready: open the employer's page, submit, then confirm the result.";
    }
    await transition(app, { submissionState: "QUEUED" }, "Queued for email delivery");
    await enqueue(
      "SEND_APPLICATION",
      { applicationId: app.id, revision: app.approvalRevision },
      { userId, dedupeKey: `send:${app.id}:${app.approvalRevision}`, maxAttempts: 3 },
    );
    return "Queued for email delivery.";
  });
}

/** Queue handler. At most one message is sent per approval. */
export async function deliverApplication(applicationId: string, revision: number, attemptsLeft: number) {
  const row = await db.application.findUnique({ where: { id: applicationId }, include });
  if (!row || row.approvalRevision !== revision) return "Superseded; nothing sent.";
  if (row.submissionState === "SENDING") {
    // A previous run stopped mid-send. The message may or may not have left.
    await transition(row, { submissionState: "UNKNOWN", failureReason: "Sending was interrupted. Check your sent mail before retrying." }, "Delivery outcome unknown");
    await notifyOutcome(row, "Check an interrupted application");
    return "Outcome unknown; not resent.";
  }
  if (row.submissionState !== "QUEUED") return "Already handled.";
  if (row.autoApproved) {
    const config = await db.automationConfig.findUnique({ where: { userId: row.userId } });
    if (!config?.autoSubmitEmailApplications || !config.discoveryEnabled) {
      await transition(row, { ...NOT_APPROVED, submissionState: "NOT_STARTED" }, "Automatic email application cancelled: standing consent disabled");
      return "Not sent: automatic email applications are disabled.";
    }
  }
  if (!row.approvedAt || previewOf(row).hash !== row.approvedHash) {
    await transition(row, { ...NOT_APPROVED, submissionState: "NOT_STARTED" }, "Not sent: content changed after approval");
    return "Not sent: approval no longer matches.";
  }
  await transition(row, { submissionState: "SENDING" }, "Sending email");
  const app = await db.application.findUniqueOrThrow({ where: { id: row.id }, include });
  const version = app.resumeVersion!;
  let messageId: string;
  try {
    messageId = await emailAdapter.send({
      jobTitle: app.job.title,
      company: app.job.company,
      applyEmail: app.job.applyEmail,
      fields: app.fields as Record<string, string>,
      coverLetter: app.coverLetter?.content ?? "",
      resume: { data: resumeData(version.content), kind: version.kind, fileName: version.resume.fileName, storageKey: version.resume.storageKey },
    });
  } catch (error) {
    const reason = error instanceof Error ? error.message : "Sending failed";
    if (definitelyNotSent(error) && attemptsLeft > 0) {
      await transition(app, { submissionState: "QUEUED" }, "Mail server unreachable; will retry", reason);
      throw error;
    }
    if (definitelyNotSent(error) || permanentlyRejected(error)) {
      await transition(app, { status: "APPLICATION_FAILED", submissionState: "FAILED", failureReason: reason.slice(0, 990), ...NOT_APPROVED }, "Delivery failed", reason);
      await notifyOutcome(app, "Application failed to send");
      return `Failed: ${reason}`;
    }
    await transition(app, { submissionState: "UNKNOWN", failureReason: `${reason}. Check your sent mail before retrying.`.slice(0, 990) }, "Delivery outcome unknown", reason);
    await notifyOutcome(app, "Check an application");
    return "Outcome unknown; not resent.";
  }
  await transition(app, { submissionState: "SENT_UNCONFIRMED", sentAt: new Date() }, "Email accepted by your mail server", `Message ID ${messageId}`);
  await notifyOutcome(app, "Application sent, awaiting confirmation");
  return "Sent, awaiting confirmation.";
}

const notifyOutcome = (app: FullApplication, title: string) =>
  notify(app.userId, {
    type: "APPLICATION",
    title,
    body: `${app.job.title} at ${app.job.company}`,
    href: `/applications/${app.id}`,
    dedupeKey: `app:${app.id}:${app.approvalRevision}:${title}`,
  });

export async function markOpened(userId: string, id: string) {
  const app = await getApplication(userId, id);
  if (app.submissionState !== "AWAITING_USER") return;
  await transition(app, { openedAt: new Date() }, "Opened the employer's page");
}

/** The user attests that the employer confirmed receipt. */
export async function confirmSubmission(userId: string, id: string, note: string) {
  const app = await getApplication(userId, id);
  if (!canConfirm(app)) throw new AppError("There is nothing awaiting confirmation.");
  await transition(
    app,
    { status: "APPLIED", submissionState: "CONFIRMED", submittedAt: app.sentAt ?? new Date(), confirmationNote: note.slice(0, 990) || null, failureReason: null },
    "Submission confirmed by you",
    note,
  );
  await audit("application.confirm", { userId, entity: "Application", entityId: id });
}

export async function reportFailure(userId: string, id: string, reason: string) {
  const app = await getApplication(userId, id);
  if (!canReportFailure(app)) throw new AppError("This application is not awaiting a result.");
  const detail = reason.trim().slice(0, 990) || "Reported as not submitted.";
  await transition(app, { status: "APPLICATION_FAILED", submissionState: "FAILED", failureReason: detail, ...NOT_APPROVED }, "Marked as failed", detail);
}

/** For applications the user submitted entirely outside JobPilot. */
export async function recordExternalApplication(userId: string, jobId: string, note: string) {
  const app = await ensureApplication(userId, jobId);
  if (!canEdit(app)) throw new AppError("This application is already tracked as submitted or in progress.");
  await transition(
    app,
    { status: "APPLIED", submissionState: "CONFIRMED", submittedAt: new Date(), confirmationNote: note.slice(0, 990) || "Recorded manually.", failureReason: null, ...NOT_APPROVED },
    "Recorded as applied outside JobPilot",
    note,
  );
  return app.id;
}

export async function setPipelineStatus(userId: string, id: string, status: string, interviewAt?: string) {
  const next = PIPELINE_STATUSES.find((s) => s === status);
  if (!next) throw new AppError("Unknown status.");
  const app = await getApplication(userId, id);
  if (!canSetPipelineStatus(app, next)) throw new AppError("Confirm the submission before updating its progress.");
  const when = interviewAt ? new Date(interviewAt) : null;
  if (when && Number.isNaN(when.getTime())) throw new AppError("Enter a valid interview date.");
  await transition(app, { status: next, ...(next === "INTERVIEW_SCHEDULED" ? { interviewAt: when } : {}) }, "Status updated", when ? `Interview: ${when.toISOString()}` : undefined);
}

export async function saveNotes(userId: string, id: string, notes: string, remindAt: string) {
  const app = await getApplication(userId, id);
  const when = remindAt ? new Date(remindAt) : null;
  if (when && Number.isNaN(when.getTime())) throw new AppError("Enter a valid reminder date.");
  await db.application.update({ where: { id: app.id }, data: { notes: notes.slice(0, 10_000), remindAt: when } });
}

export async function removeApplication(userId: string, id: string) {
  const app = await getApplication(userId, id);
  if (!canRemove(app)) throw new AppError("Submitted applications stay in your history.");
  const result = await db.application.deleteMany({ where: { id, userId, submissionState: app.submissionState } });
  if (!result.count) throw new AppError("This application just changed. Refresh and try again.");
  await audit("application.remove", { userId, entity: "Application", entityId: id });
}
