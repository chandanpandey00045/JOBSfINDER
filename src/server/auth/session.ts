import { cache } from "react";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { db } from "../db";
import { isAdminEmail } from "./accounts";

/** The signed-in user, verified against the database so revoked sessions stop working. */
export const getCurrentUser = cache(async () => {
  const session = (await auth()) as { uid?: string; sv?: number } | null;
  if (!session?.uid) return null;
  const user = await db.user.findUnique({
    where: { id: session.uid },
    select: { id: true, name: true, email: true, image: true, role: true, sessionVersion: true, passwordHash: true, emailVerified: true },
  });
  if (!user || user.sessionVersion !== session.sv) return null;
  const { passwordHash, ...safe } = user;
  // An admin address counts only once its ownership is proven.
  const isAdmin = user.role === "ADMIN" || (!!user.emailVerified && isAdminEmail(user.email));
  return { ...safe, hasPassword: !!passwordHash, isAdmin };
});

export async function requireUser() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}
