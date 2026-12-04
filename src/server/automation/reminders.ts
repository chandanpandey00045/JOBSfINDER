import { formatDate } from "@/lib/utils";
import { db } from "../db";
import { notify } from "../notifications";

const DAY = 86_400_000;

/** Creates each reminder once, thanks to notification dedupe keys. */
export async function sendReminders(now = new Date()) {
  const soon = new Date(now.getTime() + 2 * DAY);
  const apps = await db.application.findMany({
    where: {
      OR: [
        { remindAt: { lte: now } },
        { interviewAt: { gte: now, lte: new Date(now.getTime() + DAY) }, status: "INTERVIEW_SCHEDULED" },
        { status: "READY_TO_APPLY", submissionState: "NOT_STARTED", approvedAt: null, updatedAt: { lt: new Date(now.getTime() - 2 * DAY) } },
        { submissionState: { in: ["AWAITING_USER", "SENT_UNCONFIRMED", "UNKNOWN"] }, updatedAt: { lt: new Date(now.getTime() - DAY) } },
        { status: { in: ["SHORTLISTED", "READY_TO_APPLY"] }, job: { deadlineAt: { gte: now, lte: soon } } },
      ],
    },
    include: { job: true },
    orderBy: { id: "asc" },
    take: 1000,
  });

  let created = 0;
  for (const app of apps) {
    const reminders: [string, string][] = [];
    if (app.remindAt && app.remindAt <= now) reminders.push([`custom:${app.remindAt.getTime()}`, "Reminder you set"]);
    if (app.status === "INTERVIEW_SCHEDULED" && app.interviewAt && app.interviewAt >= now && app.interviewAt.getTime() - now.getTime() <= DAY) {
      reminders.push([`interview:${app.interviewAt.getTime()}`, `Interview on ${formatDate(app.interviewAt, true)}`]);
    }
    const age = now.getTime() - app.updatedAt.getTime();
    if (app.status === "READY_TO_APPLY" && app.submissionState === "NOT_STARTED" && !app.approvedAt && age > 2 * DAY) {
      reminders.push(["review", "A prepared application is waiting for your review"]);
    }
    if (["AWAITING_USER", "SENT_UNCONFIRMED", "UNKNOWN"].includes(app.submissionState) && age > DAY) {
      reminders.push([`confirm:${app.approvalRevision}`, "Was this application received? Record the result"]);
    }
    const deadline = app.job.deadlineAt;
    if (["SHORTLISTED", "READY_TO_APPLY"].includes(app.status) && deadline && deadline >= now && deadline <= soon) {
      reminders.push(["deadline", `Deadline ${formatDate(deadline)}`]);
    }
    for (const [key, title] of reminders) {
      const made = await notify(app.userId, {
        type: "REMINDER", title, body: `${app.job.title} at ${app.job.company}`, href: `/applications/${app.id}`, dedupeKey: `rem:${app.id}:${key}`,
      });
      if (made) created++;
    }
  }
  return created;
}
