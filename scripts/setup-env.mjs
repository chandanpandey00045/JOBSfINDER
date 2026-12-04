// Creates .env from .env.example with freshly generated secrets. Never overwrites.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";

if (existsSync(".env")) {
  console.log(".env already exists; leaving it unchanged.");
} else {
  const values = {
    DATABASE_URL: "postgresql://USER:PASSWORD@YOUR-NEON-HOST/neondb?sslmode=verify-full",
    AUTH_SECRET: randomBytes(32).toString("base64"),
    ENCRYPTION_KEY: randomBytes(32).toString("base64"),
    CRON_SECRET: randomBytes(24).toString("hex"),
  };
  let text = readFileSync(".env.example", "utf8");
  for (const [key, value] of Object.entries(values)) {
    text = text.replace(new RegExp(`^${key}=.*$`, "m"), () => `${key}="${value}"`);
  }
  writeFileSync(".env", text, { flag: "wx" });
  console.log("Created .env with generated secrets. Replace the Neon URL placeholder, and back up ENCRYPTION_KEY.");
}
