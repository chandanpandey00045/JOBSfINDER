import { randomUUID } from "node:crypto";
import type { Prisma, ScheduledTask, TaskType } from "@/generated/prisma/client";
import { db, isUniqueViolation } from "../db";

export async function enqueue(
  type: TaskType,
  payload: Prisma.InputJsonValue,
  options: { dedupeKey: string; userId?: string; runAt?: Date; maxAttempts?: number },
) {
  try {
    return await db.scheduledTask.create({ data: { type, payload, ...options } });
  } catch (error) {
    // The same work is already queued or done: enqueueing is idempotent.
    if (isUniqueViolation(error)) return db.scheduledTask.findUniqueOrThrow({ where: { dedupeKey: options.dedupeKey } });
    throw error;
  }
}

/** Atomically takes one due task; concurrent workers cannot take the same one. */
export async function claimNext(filter: Prisma.ScheduledTaskWhereInput = {}): Promise<ScheduledTask | null> {
  for (let tries = 0; tries < 5; tries++) {
    const next = await db.scheduledTask.findFirst({
      where: { AND: [filter, { status: "PENDING", runAt: { lte: new Date() } }] },
      orderBy: [{ runAt: "asc" }, { createdAt: "asc" }],
    });
    if (!next) return null;
    const lockToken = randomUUID();
    const claimed = await db.scheduledTask.updateMany({
      where: { id: next.id, status: "PENDING" },
      data: { status: "RUNNING", lockedAt: new Date(), lockToken, attempts: { increment: 1 } },
    });
    if (claimed.count) return db.scheduledTask.findUniqueOrThrow({ where: { id: next.id } });
  }
  return null;
}

export const backoffMs = (attempt: number) => Math.min(60, 2 ** attempt) * 60_000;

export async function finishTask(task: ScheduledTask, outcome: { result?: string; error?: unknown }) {
  const failed = outcome.error !== undefined;
  const retry = failed && task.attempts < task.maxAttempts;
  const message = outcome.error instanceof Error ? outcome.error.message : String(outcome.error);
  // The lock token stops a worker whose lease expired from overwriting a newer run.
  await db.scheduledTask.updateMany({
    where: { id: task.id, lockToken: task.lockToken },
    data: {
      status: retry ? "PENDING" : failed ? "FAILED" : "SUCCEEDED",
      runAt: retry ? new Date(Date.now() + backoffMs(task.attempts)) : task.runAt,
      lockedAt: null,
      lockToken: null,
      lastError: failed ? message.slice(0, 990) : null,
      result: outcome.result?.slice(0, 990),
      completedAt: retry ? null : new Date(),
    },
  });
}

/** Returns tasks abandoned by a crashed worker to the queue, or fails them. */
export async function recoverStale(olderThanMs = 15 * 60_000) {
  const where = { status: "RUNNING" as const, lockedAt: { lt: new Date(Date.now() - olderThanMs) } };
  const stale = await db.scheduledTask.findMany({ where });
  for (const task of stale) {
    await db.scheduledTask.updateMany({
      where: { id: task.id, lockToken: task.lockToken },
      data: {
        // A send is re-run too: its handler detects the interrupted state and does not resend.
        status: task.attempts < task.maxAttempts || task.type === "SEND_APPLICATION" ? "PENDING" : "FAILED",
        lockedAt: null,
        lockToken: null,
        lastError: "The worker stopped before finishing this task.",
      },
    });
  }
  return stale.length;
}
