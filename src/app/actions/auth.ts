"use server";

import { headers } from "next/headers";
import { AuthError } from "next-auth";
import { signIn, signOut } from "@/auth";
import { changePasswordSchema, forgotSchema, loginSchema, registerSchema, resetSchema } from "@/lib/schemas";
import { changePassword, deleteAccount, registerUser, requestPasswordReset, resetPassword, signOutEverywhere } from "@/server/auth/accounts";
import { requireUser } from "@/server/auth/session";
import { AppError } from "@/server/errors";
import { rateLimit } from "@/server/rate-limit";
import { guard, withUser } from "./run";

/** Only a proxy we control may be believed about the client address. */
async function clientKey() {
  if (process.env.TRUST_PROXY !== "true" && !process.env.VERCEL) return "all";
  return (await headers()).get("x-forwarded-for")?.split(",").at(-1)?.trim() || "unknown";
}

async function limitByClient(name: string, limit: number, seconds: number) {
  const key = await clientKey();
  // Without a trusted address everyone shares one bucket, so allow more.
  await rateLimit(name, key, key === "all" ? limit * 10 : limit, seconds);
}

async function passwordSignIn(email: string, password: string) {
  try {
    await signIn("credentials", { email, password, redirectTo: "/dashboard" });
  } catch (error) {
    if (error instanceof AuthError) {
      const cause = error.cause?.err;
      if (cause instanceof AppError) throw cause;
      throw new AppError("Incorrect email or password.");
    }
    throw error;
  }
}

export async function loginAction(input: unknown) {
  return guard(async () => {
    const { email, password } = loginSchema.parse(input);
    await limitByClient("login-ip", 30, 15 * 60);
    await passwordSignIn(email, password);
  });
}

export async function registerAction(input: unknown) {
  return guard(async () => {
    const data = registerSchema.parse(input);
    await limitByClient("register", 5, 60 * 60);
    await registerUser(data);
    await passwordSignIn(data.email, data.password);
  });
}

export async function googleSignInAction() {
  await signIn("google", { redirectTo: "/dashboard" });
}

export async function linkGoogleAction() {
  await requireUser();
  await signIn("google", { redirectTo: "/settings" });
}

export async function signOutAction() {
  await signOut({ redirectTo: "/login" });
}

export async function forgotPasswordAction(input: unknown) {
  return guard(async () => {
    const { email } = forgotSchema.parse(input);
    await limitByClient("forgot-ip", 10, 60 * 60);
    await rateLimit("forgot", email, 3, 60 * 60);
    await requestPasswordReset(email);
    return "If an account exists for that email, a reset link has been sent.";
  });
}

export async function resetPasswordAction(input: unknown) {
  return guard(async () => {
    const { token, password } = resetSchema.parse(input);
    await limitByClient("reset", 10, 60 * 60);
    await resetPassword(token, password);
    return "Password updated. You can sign in now.";
  });
}

export async function changePasswordAction(input: unknown) {
  return withUser(async (userId) => {
    const { current, password } = changePasswordSchema.parse(input);
    await rateLimit("change-password", userId, 5, 15 * 60);
    await changePassword(userId, current, password);
    await signOut({ redirectTo: "/login?changed=1" });
  });
}

export async function signOutEverywhereAction() {
  return withUser(async (userId) => {
    await signOutEverywhere(userId);
    await signOut({ redirectTo: "/login" });
  });
}

export async function deleteAccountAction(confirmation: string) {
  return guard(async () => {
    const user = await requireUser();
    if (confirmation.trim().toLowerCase() !== user.email.toLowerCase()) throw new AppError("Type your email address exactly to confirm.");
    await deleteAccount(user.id);
    await signOut({ redirectTo: "/register" });
  });
}
