import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import { PrismaAdapter } from "@auth/prisma-adapter";
import type { Adapter } from "next-auth/adapters";
import { loginSchema } from "@/lib/schemas";
import { audit } from "@/server/audit";
import { initialiseAccount } from "@/server/auth/accounts";
import { verifyPassword } from "@/server/auth/password";
import { db } from "@/server/db";
import { rateLimit } from "@/server/rate-limit";

export const googleEnabled = () => Boolean(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET);

const base = PrismaAdapter(db as unknown as Parameters<typeof PrismaAdapter>[0]);
const adapter: Adapter = {
  ...base,
  // Sign-in is all Google is used for, so its tokens are never written to the database.
  linkAccount: async (account) => {
    const { userId, type, provider, providerAccountId } = account;
    await base.linkAccount!({ userId, type, provider, providerAccountId });
  },
};

export const { handlers, auth, signIn, signOut } = NextAuth(() => ({
  adapter,
  session: { strategy: "jwt", maxAge: 60 * 60 * 24 * 14, updateAge: 60 * 60 * 24 },
  pages: { signIn: "/login", error: "/login" },
  providers: [
    Credentials({
      credentials: { email: {}, password: {} },
      async authorize(credentials) {
        const parsed = loginSchema.safeParse(credentials);
        if (!parsed.success) return null;
        const { email, password } = parsed.data;
        // Limited here so direct calls to the callback endpoint are covered too.
        await rateLimit("login", email, 10, 15 * 60);
        const user = await db.user.findUnique({ where: { email } });
        if (!(await verifyPassword(password, user?.passwordHash))) {
          await audit("auth.login_failed", { userId: user?.id });
          return null;
        }
        return { id: user!.id, name: user!.name, email: user!.email };
      },
    }),
    ...(googleEnabled() ? [Google] : []),
  ],
  callbacks: {
    async signIn({ account, profile }) {
      if (account?.provider !== "google") return true;
      if (profile?.email_verified !== true) return false;
      // Auth.js links a new Google account to whoever the session cookie names. A revoked
      // cookie must not be able to do that, or it could be used to get back in.
      const session = (await auth()) as { uid?: string; sv?: number } | null;
      if (!session?.uid) return true;
      const user = await db.user.findUnique({ where: { id: session.uid }, select: { sessionVersion: true } });
      if (user && user.sessionVersion === session.sv) return true;
      const { provider, providerAccountId } = account;
      return !!(await db.account.findUnique({ where: { provider_providerAccountId: { provider, providerAccountId } } }));
    },
    async jwt({ token, user }) {
      if (user?.id) {
        const record = await db.user.findUniqueOrThrow({ where: { id: user.id }, select: { sessionVersion: true } });
        token.uid = user.id;
        token.sv = record.sessionVersion;
      }
      return token;
    },
    session({ session, token }) {
      return { ...session, uid: token.uid as string, sv: token.sv as number };
    },
  },
  events: {
    async createUser({ user }) {
      await initialiseAccount(user.id!);
      await audit("auth.register", { userId: user.id, metadata: { provider: "google" } });
    },
    async signIn({ user, account }) {
      await audit("auth.login", { userId: user.id, metadata: { provider: account?.provider ?? "unknown" } });
    },
  },
}));
