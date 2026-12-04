import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

function key() {
  const decoded = Buffer.from(process.env.ENCRYPTION_KEY ?? "", "base64");
  if (decoded.length !== 32) throw new Error("ENCRYPTION_KEY must be 32 random bytes, base64 encoded. Run `npm run setup:env`.");
  return decoded;
}

/** AES-256-GCM. Output layout: iv (12) | auth tag (16) | ciphertext. */
export function encryptBytes(data: Buffer): Buffer {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([cipher.update(data), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]);
}

export function decryptBytes(payload: Buffer): Buffer {
  const decipher = createDecipheriv("aes-256-gcm", key(), payload.subarray(0, 12));
  decipher.setAuthTag(payload.subarray(12, 28));
  return Buffer.concat([decipher.update(payload.subarray(28)), decipher.final()]);
}

export const encryptJson = (value: unknown) => encryptBytes(Buffer.from(JSON.stringify(value))).toString("base64");
export const decryptJson = <T>(value: string) => JSON.parse(decryptBytes(Buffer.from(value, "base64")).toString("utf8")) as T;

export const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

/** JSON with sorted keys, so equal content always hashes the same. */
export function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.entries(value)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}
