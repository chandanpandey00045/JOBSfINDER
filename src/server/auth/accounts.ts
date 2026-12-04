import { randomBytes } from "node:crypto";
import { DEFAULT_SKILLS } from "@/lib/constants";
import { audit } from "../audit";
import { sha256 } from "../crypto";
import { db, isUniqueViolation } from "../db";
import { AppError } from "../errors";
import { mailConfigured, sendMail } from "../mail";
import { getAutomation } from "../matching/service";
import { storage } from "../storage";
import { hashPassword, verifyPassword } from "./password";

export const isAdminEmail = (email: string) =>
  (process.env.ADMIN_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).includes(email.toLowerCase());

/** Starter data for a new account; the user can change all of it. */
export async function initialiseAccount(userId: string) {
  await db.userProfile.upsert({ where: { userId }, create: { userId }, update: {} });
  await db.userSkill.createMany({ data: DEFAULT_SKILLS.map((name) => ({ userId, name })), skipDuplicates: true });
  await getAutomation(userId);
}

export async function registerUser(input: { name: string; email: string; password: string }) {
  const passwordHash = await hashPassword(input.password);
  let user;
  try {
    user = await db.user.create({ data: { name: input.name, email: input.email, passwordHash } });
  } catch (error) {
    if (isUniqueViolation(error)) throw new AppError("An account with this email already exists. Sign in or reset your password.");
    throw error;
  }
  await initialiseAccount(user.id);
  await audit("auth.register", { userId: user.id });
  return user;
}

/** Always resolves the same way, so it cannot be used to discover accounts. */
export async function requestPasswordReset(email: string) {
  const user = await db.user.findUnique({ where: { email } });
  if (!user) return;
  const token = randomBytes(32).toString("base64url");
  await db.passwordResetToken.create({ data: { userId: user.id, tokenHash: sha256(token), expiresAt: new Date(Date.now() + 3_600_000) } });
  const link = `${(process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "")}/reset-password?token=${token}`;
  if (mailConfigured()) {
    await sendMail({ to: email, subject: "Reset your JobPilot password", text: `Use this link within one hour to choose a new password:\n\n${link}\n\nIf you did not ask for this, ignore this email.` })
      .catch((error) => console.error("Password reset email failed", error instanceof Error ? error.message : error));
  } else if (process.env.NODE_ENV !== "production") {
    console.info(`\n[development] Password reset link for ${email}:\n${link}\n`);
  } else {
    console.error("A password reset was requested but SMTP is not configured.");
  }
  await audit("auth.reset_requested", { userId: user.id });
}

export async function resetPassword(token: string, password: string) {
  const record = await db.passwordResetToken.findUnique({ where: { tokenHash: sha256(token) } });
  const invalid = new AppError("This reset link is invalid or has expired. Request a new one.");
  if (!record) throw invalid;
  const passwordHash = await hashPassword(password);
  await db.$transaction(async (tx) => {
    const used = await tx.passwordResetToken.updateMany({
      where: { id: record.id, usedAt: null, expiresAt: { gt: new Date() } },
      data: { usedAt: new Date() },
    });
    if (!used.count) throw invalid;
    await tx.passwordResetToken.updateMany({ where: { userId: record.userId, usedAt: null }, data: { usedAt: new Date() } });
    // Signs out every session and removes sign-in links someone else may have added.
    await tx.account.deleteMany({ where: { userId: record.userId } });
    await tx.user.update({ where: { id: record.userId }, data: { passwordHash, sessionVersion: { increment: 1 }, emailVerified: new Date() } });
  });
  await audit("auth.password_reset", { userId: record.userId });
}

export async function changePassword(userId: string, current: string, next: string) {
  const user = await db.user.findUniqueOrThrow({ where: { id: userId } });
  if (user.passwordHash && !(await verifyPassword(current, user.passwordHash))) throw new AppError("Your current password is not correct.");
  await db.user.update({ where: { id: userId }, data: { passwordHash: await hashPassword(next), sessionVersion: { increment: 1 } } });
  await audit("auth.password_changed", { userId });
}

export async function signOutEverywhere(userId: string) {
  await db.user.update({ where: { id: userId }, data: { sessionVersion: { increment: 1 } } });
  await audit("auth.sessions_revoked", { userId });
}

export async function deleteAccount(userId: string) {
  const resumes = await db.resume.findMany({ where: { userId }, select: { storageKey: true } });
  await db.$transaction([
    db.job.deleteMany({ where: { ownerKey: userId } }),
    db.jobSource.deleteMany({ where: { ownerKey: userId } }),
    db.user.delete({ where: { id: userId } }),
  ]);
  await Promise.allSettled(resumes.map((r) => storage.remove(r.storageKey)));
  await audit("auth.account_deleted", { metadata: { userId } });
}
