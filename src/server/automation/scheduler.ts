import { db } from "../db";
import { runDueTasks } from "./handlers";
import { enqueue } from "./queue";
import { localDate, nextRunAt } from "./time";

/** Queues whatever has become due. Safe to call from several processes at once. */
export async function scheduleDue(now = new Date()) {
  const due = await db.automationConfig.findMany({
    where: { discoveryEnabled: true, OR: [{ nextRunAt: null }, { nextRunAt: { lte: now } }] },
    take: 500,
  });
  for (const config of due) {
    const next = nextRunAt(config.runHour, config.timezone, now);
    if (!config.nextRunAt) {
      await db.automationConfig.updateMany({ where: { id: config.id, nextRunAt: null }, data: { nextRunAt: next } });
      continue;
    }
    await enqueue("DAILY_DISCOVERY", {}, { userId: config.userId, dedupeKey: `discovery:${config.userId}:${localDate(config.timezone, now)}` });
    await db.automationConfig.updateMany({ where: { id: config.id, nextRunAt: config.nextRunAt }, data: { nextRunAt: next } });
  }
  await enqueue("REMINDERS", {}, { dedupeKey: `reminders:${now.toISOString().slice(0, 13)}` });
}

async function cleanUp(now = new Date()) {
  const month = new Date(now.getTime() - 30 * 86_400_000);
  await db.rateLimit.deleteMany({ where: { resetAt: { lt: now } } });
  await db.passwordResetToken.deleteMany({ where: { expiresAt: { lt: month } } });
  await db.scheduledTask.deleteMany({ where: { status: { in: ["SUCCEEDED", "CANCELLED"] }, completedAt: { lt: month } } });
}

export async function tick() {
  await scheduleDue();
  const processed = await runDueTasks({ limit: 100, deadlineMs: 240_000 });
  await cleanUp();
  return processed;
}
