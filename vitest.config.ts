import "dotenv/config";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const path = (value: string) => fileURLToPath(new URL(value, import.meta.url));

/** Integration tests use a separate database and never touch external services. */
function testDatabaseUrl() {
  if (process.env.TEST_DATABASE_URL) return process.env.TEST_DATABASE_URL;
  const url = new URL(process.env.DATABASE_URL ?? "postgresql://user:password@127.0.0.1:5432/jobpilot");
  url.pathname = `${url.pathname}_test`;
  return url.toString();
}

export default defineConfig({
  resolve: { alias: { "@": path("./src"), "server-only": path("./tests/empty.ts") } },
  test: {
    include: ["tests/**/*.test.ts"],
    globalSetup: ["tests/setup-db.ts"],
    fileParallelism: false,
    testTimeout: 30_000,
    env: {
      DATABASE_URL: testDatabaseUrl(),
      DIRECT_URL: testDatabaseUrl(),
      ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"),
      STORAGE_DRIVER: "local",
      STORAGE_LOCAL_DIR: join(tmpdir(), "jobpilot-test-storage"),
      GEMINI_API_KEY: "",
      SMTP_HOST: "",
      SMTP_FROM: "",
    },
  },
});
