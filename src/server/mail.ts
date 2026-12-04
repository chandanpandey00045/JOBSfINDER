import nodemailer from "nodemailer";

export const mailConfigured = () => Boolean(process.env.SMTP_HOST && process.env.SMTP_FROM);

export interface Mail {
  to: string;
  subject: string;
  text: string;
  replyTo?: string;
  bcc?: string;
  attachments?: { filename: string; content: Buffer }[];
}

export async function sendMail(mail: Mail) {
  if (!mailConfigured()) throw new Error("Email is not configured");
  const port = Number(process.env.SMTP_PORT || 587);
  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: port === 465,
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD } : undefined,
    connectionTimeout: 15_000,
    socketTimeout: 30_000,
  });
  // Connect and sign in separately: a failure here proves nothing was sent. Once sending
  // starts, the library reports a dropped connection the same way at every stage.
  try {
    await transport.verify();
  } catch (error) {
    throw new NotSentError(`Could not connect to the mail server: ${error instanceof Error ? error.message : "unknown error"}`);
  }
  return transport.sendMail({ from: process.env.SMTP_FROM, ...mail });
}

/** Thrown for failures that happen before anything is handed to the mail server. */
export class NotSentError extends Error {}

/**
 * True only when we know the message was not accepted by the mail server,
 * so sending it again cannot create a duplicate.
 */
export function definitelyNotSent(error: unknown) {
  if (error instanceof NotSentError) return true;
  const { responseCode } = (error ?? {}) as { responseCode?: number };
  // A temporary refusal: the server answered and did not take the message.
  return typeof responseCode === "number" && responseCode >= 400 && responseCode < 500;
}

/** True when the server explicitly refused the message. */
export function permanentlyRejected(error: unknown) {
  const { responseCode } = (error ?? {}) as { responseCode?: number };
  return typeof responseCode === "number" && responseCode >= 500;
}
