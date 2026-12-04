import { db } from "./db";
import type { Prisma } from "@/generated/prisma/client";

export async function audit(
  action: string,
  options: { userId?: string | null; entity?: string; entityId?: string; ip?: string; metadata?: Prisma.InputJsonValue } = {},
) {
  try {
    await db.auditLog.create({ data: { action, ...options } });
  } catch (error) {
    // Auditing must not break the action being audited, but the failure must be visible.
    console.error("Audit log write failed", action, error);
  }
}
