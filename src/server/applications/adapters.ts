/**
 * Authorised ways of delivering an application. Add a new official integration here.
 * An adapter never reports success: at most it reports that something was sent.
 */
import { mailConfigured, NotSentError, sendMail } from "../mail";
import { storage } from "../storage";
import { resumeBlocks, toPdf } from "../resumes/export";
import type { ResumeData } from "../resumes/types";

export interface Delivery {
  jobTitle: string;
  company: string;
  applyEmail: string | null;
  fields: Record<string, string>;
  coverLetter: string;
  resume: { data: ResumeData; kind: "ORIGINAL" | "TAILORED"; fileName: string; storageKey: string };
}

export interface ApplyAdapter {
  method: "ASSISTED" | "EMAIL";
  /** Why this method cannot be used, or null when it can. */
  unavailableReason(job: { applyEmail: string | null }): string | null;
}

export const assistedAdapter: ApplyAdapter = { method: "ASSISTED", unavailableReason: () => null };

export const emailAdapter: ApplyAdapter & { send(delivery: Delivery): Promise<string> } = {
  method: "EMAIL",
  unavailableReason(job) {
    if (!job.applyEmail) return "This posting does not ask for applications by email.";
    if (!mailConfigured()) return "Email sending is not configured (SMTP settings).";
    return null;
  },
  async send(d) {
    // The original upload is sent as is; tailored versions are rendered to PDF.
    let attachment;
    try {
      attachment =
        d.resume.kind === "ORIGINAL"
          ? { filename: d.resume.fileName, content: await storage.get(d.resume.storageKey) }
          : { filename: `${(d.fields.fullName || "").replace(/[^\w ]/g, "").trim() || "Candidate"} - resume.pdf`, content: await toPdf(resumeBlocks(d.resume.data)) };
    } catch (error) {
      throw new NotSentError(`The resume file could not be prepared: ${error instanceof Error ? error.message : "unknown error"}`);
    }
    const contact = [d.fields.fullName, d.fields.email, d.fields.phone, d.fields.linkedinUrl].filter(Boolean).join("\n");
    const result = await sendMail({
      to: d.applyEmail!,
      replyTo: d.fields.email,
      // The applicant receives a copy as their own record.
      bcc: d.fields.email,
      subject: `Application for ${d.jobTitle} - ${d.fields.fullName}`.replace(/[\r\n]+/g, " ").slice(0, 200),
      text: `${d.coverLetter}\n\n--\n${contact}`,
      attachments: [attachment],
    });
    if (!result.accepted.map(String).some((a) => a.toLowerCase() === d.applyEmail!.toLowerCase())) {
      throw Object.assign(new Error("The mail server rejected the recipient."), { responseCode: 550 });
    }
    return result.messageId;
  },
};

export const adapterFor = (method: "ASSISTED" | "EMAIL") => (method === "EMAIL" ? emailAdapter : assistedAdapter);
