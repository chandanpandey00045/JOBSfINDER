import "server-only";
import { unstable_rethrow } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionResult } from "@/lib/action-result";
import { requireUser } from "@/server/auth/session";
import { AppError } from "@/server/errors";

export function failure(error: unknown): ActionResult<never> {
  // Redirects and not-found are control flow, not failures.
  unstable_rethrow(error);
  if (error instanceof AppError) return { ok: false, error: error.message };
  if (error instanceof z.ZodError) return { ok: false, error: error.issues[0]?.message ?? "Check the values you entered." };
  console.error(error);
  return { ok: false, error: "Something went wrong. Please try again." };
}

export async function guard<T = undefined>(run: () => Promise<{ message?: string; data?: T } | string | void>): Promise<ActionResult<T>> {
  try {
    const value = await run();
    revalidatePath("/", "layout");
    return typeof value === "string" ? { ok: true, message: value } : { ok: true, ...value };
  } catch (error) {
    return failure(error);
  }
}

/** Every action that touches user data goes through this. */
export const withUser = <T = undefined>(run: (userId: string) => Promise<{ message?: string; data?: T } | string | void>) =>
  guard<T>(async () => run((await requireUser()).id));
