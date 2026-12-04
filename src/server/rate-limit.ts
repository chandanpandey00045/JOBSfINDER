import { db } from "./db";
import { sha256 } from "./crypto";
import { AppError } from "./errors";

/** Fixed-window limiter stored in the database so it holds across instances. */
export async function rateLimit(name: string, subject: string, limit: number, windowSeconds: number) {
  const key = `${name}:${sha256(subject).slice(0, 40)}`;
  const now = new Date();
  const resetAt = new Date(now.getTime() + windowSeconds * 1000);
  // RETURNING reads this request's count atomically, without acquiring a transaction.
  const [row] = await db.$queryRaw<{ count: number; resetAt: Date }[]>`
    INSERT INTO "RateLimit" ("key", "count", "resetAt", "createdAt", "updatedAt")
    VALUES (${key}, 1, ${resetAt}, ${now}, ${now})
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN "RateLimit"."resetAt" <= ${now} THEN 1 ELSE "RateLimit"."count" + 1 END,
      "resetAt" = CASE WHEN "RateLimit"."resetAt" <= ${now} THEN EXCLUDED."resetAt" ELSE "RateLimit"."resetAt" END,
      "updatedAt" = EXCLUDED."updatedAt"
    RETURNING "count", "resetAt"`;
  if (!row) throw new Error("Rate limit query returned no row.");
  if (row.count > limit) {
    const minutes = Math.max(1, Math.ceil((row.resetAt.getTime() - now.getTime()) / 60000));
    throw new AppError(`Too many attempts. Try again in about ${minutes} minute${minutes === 1 ? "" : "s"}.`);
  }
}
