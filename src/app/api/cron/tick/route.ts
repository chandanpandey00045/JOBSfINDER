import { createHash, timingSafeEqual } from "node:crypto";
import { tick } from "@/server/automation/scheduler";

export const maxDuration = 300;

const digest = (value: string) => createHash("sha256").update(value).digest();

/** For hosts without a long-running worker: call every few minutes with the bearer secret. */
async function handle(request: Request) {
  const secret = process.env.CRON_SECRET;
  const given = request.headers.get("authorization") ?? "";
  if (!secret || !timingSafeEqual(digest(given), digest(`Bearer ${secret}`))) {
    return Response.json({ error: "Unauthorised" }, { status: 401 });
  }
  return Response.json({ processed: await tick() });
}

export const POST = handle;
export const GET = handle;
