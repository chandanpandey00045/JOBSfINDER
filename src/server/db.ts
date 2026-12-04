import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

function createClient() {
  const url = new URL(process.env.DATABASE_URL ?? "postgresql://user:password@127.0.0.1:5432/jobpilot");
  // Preserve pg's current certificate verification without its SSL mode alias warning.
  if (!url.searchParams.has("uselibpqcompat") && ["prefer", "require", "verify-ca"].includes(url.searchParams.get("sslmode") ?? "")) {
    url.searchParams.set("sslmode", "verify-full");
  }
  const adapter = new PrismaPg({
    connectionString: url.toString(),
    max: 3,
  });
  return new PrismaClient({ adapter });
}

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };
export const db = globalForPrisma.prisma ?? createClient();
if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;

export function isUniqueViolation(error: unknown) {
  return typeof error === "object" && error !== null && "code" in error && error.code === "P2002";
}
