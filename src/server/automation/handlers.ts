import type { ScheduledTask } from "@/generated/prisma/client";
import { db } from "../db";
import { autoSubmitEmailApplication, deliverApplication, prepareApplication, dailyAllowance } from "../applications/service";
import { mailConfigured, sendMail } from "../mail";
import { scoreMatches } from "../matching/service";
import { notify } from "../notifications";
import { discoverJobs, syncPlatform } from "../platforms";
import { sendReminders } from "./reminders";
import { claimNext, finishTask, recoverStale } from "./queue";
import { localDate } from "./time";
import type { Prisma } from "@/generated/prisma/client";

/** Sync, score, recommend, and perform the actions explicitly enabled by the user. */
export async function runDailyDiscovery(userId: string) {
  const config = await db.automationConfig.findUniqueOrThrow({ where: { userId } });
  const { added, errors } = await discoverJobs(userId);

  const recommendationWhere = {
    userId, ignoredAt: null, score: { gte: config.minMatchScore },
    job: { applications: { none: { userId } }, OR: [{ deadlineAt: null }, { deadlineAt: { gte: new Date() } }] },
  } satisfies Prisma.JobMatchWhereInput;
  const recommended = await db.jobMatch.findMany({
    where: recommendationWhere,
    include: { job: true },
    orderBy: [{ score: "desc" }, { createdAt: "desc" }],
    take: config.dailyApplyLimit,
  });
  const emailMatches = config.autoSubmitEmailApplications && mailConfigured()
    ? await db.jobMatch.findMany({
      where: { ...recommendationWhere, job: { ...recommendationWhere.job, applyEmail: { not: null } } },
      include: { job: true },
      orderBy: [{ score: "desc" }, { createdAt: "desc" }],
      take: config.dailyApplyLimit,
    })
    : [];
  let autoQueued = 0;
  if (config.autoSubmitEmailApplications) {
    if (!mailConfigured()) {
      errors.push("Automatic email applications are enabled, but SMTP is not configured.");
    } else {
      const { remaining } = await dailyAllowance(userId);
      for (const match of emailMatches.slice(0, remaining)) {
        try {
          const id = await prepareApplication(userId, match.jobId);
          await autoSubmitEmailApplication(userId, id);
          autoQueued++;
        } catch (error) {
          errors.push(error instanceof Error ? `${match.job.title}: ${error.message}` : `${match.job.title}: automatic email application failed.`);
        }
      }
    }
  }

  const emailJobIds = new Set(emailMatches.map((match) => match.jobId));
  const draftRecommendations = recommended.filter((match) => !emailJobIds.has(match.jobId));
  let prepared = 0;
  if (config.autoPrepare && draftRecommendations.length) {
    const { remaining } = await dailyAllowance(userId);
    for (const match of draftRecommendations.slice(0, remaining)) {
      try {
        await prepareApplication(userId, match.jobId);
        prepared++;
      } catch (error) {
        errors.push(error instanceof Error ? error.message : "A draft could not be prepared.");
      }
    }
  }

  if (added || recommended.length || errors.length || autoQueued) {
    await notify(userId, {
      type: "DIGEST",
      title: `Daily update: ${added} new, ${recommended.length} recommended${autoQueued ? `, ${autoQueued} email applications queued` : ""}${prepared ? `, ${prepared} drafts ready` : ""}`,
      body: errors.length ? `Some steps had problems: ${errors.join("; ")}` : "Open your recommendations or applications to review the update.",
      href: autoQueued ? "/applications" : prepared ? "/bulk-apply" : "/matches",
      dedupeKey: `digest:${localDate(config.timezone)}`,
    });
  }
  await db.automationConfig.update({ where: { userId }, data: { lastRunAt: new Date() } });
  return `${added} new, ${recommended.length} recommended, ${autoQueued} email applications queued, ${prepared} prepared${errors.length ? `, ${errors.length} problems` : ""}.`;
}

async function sendNotificationEmail(notificationId: string) {
  const item = await db.notification.findUnique({ where: { id: notificationId }, include: { user: true } });
  if (!item) return "Notification removed.";
  if (!mailConfigured()) return "Email is not configured.";
  const base = (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");
  await sendMail({ to: item.user.email, subject: `JobPilot: ${item.title}`, text: `${item.title}\n\n${item.body}\n\n${base}${item.href ?? ""}` });
  return "Email sent.";
}

async function handle(task: ScheduledTask) {
  const payload = (task.payload ?? {}) as Prisma.JsonObject;
  switch (task.type) {
    case "DAILY_DISCOVERY":
      return runDailyDiscovery(task.userId!);
    case "SYNC_PLATFORM":
      return (await syncPlatform(task.userId!, String(payload.platform))).message;
    case "MATCH_JOBS":
      return `Scored ${(await scoreMatches(task.userId!)).scored} jobs.`;
    case "SEND_APPLICATION":
      return deliverApplication(String(payload.applicationId), Number(payload.revision), task.maxAttempts - task.attempts);
    case "SEND_EMAIL":
      return sendNotificationEmail(String(payload.notificationId));
    case "REMINDERS":
      return `${await sendReminders()} reminders created.`;
  }
}

/** Runs due tasks one at a time. */
export async function runDueTasks(options: { limit?: number; filter?: Prisma.ScheduledTaskWhereInput; deadlineMs?: number } = {}) {
  const started = Date.now();
  let processed = 0;
  await recoverStale();
  while (processed < (options.limit ?? 25) && Date.now() - started < (options.deadlineMs ?? 240_000)) {
    const task = await claimNext(options.filter);
    if (!task) break;
    try {
      await finishTask(task, { result: await handle(task) });
    } catch (error) {
      console.error(`Task ${task.type} ${task.id} failed`, error instanceof Error ? error.message : error);
      await finishTask(task, { error });
    }
    processed++;
  }
  return processed;
}
