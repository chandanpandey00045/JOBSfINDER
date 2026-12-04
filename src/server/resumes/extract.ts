import mammoth from "mammoth";
import { extractText, getDocumentProxy } from "unpdf";
import { AppError } from "../errors";

export const MAX_RESUME_BYTES = 4 * 1024 * 1024;
export const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

/** Type is decided from file content, not from the name or the browser's claim. */
export function detectResumeType(data: Buffer): "pdf" | "docx" | null {
  if (data.subarray(0, 5).toString() === "%PDF-") return "pdf";
  // DOCX is a ZIP archive containing word/document.xml.
  if (data.length > 4 && data.readUInt32LE(0) === 0x04034b50 && data.includes("word/document.xml")) return "docx";
  return null;
}

export async function extractResumeText(data: Buffer) {
  if (!data.length) throw new AppError("The file is empty.");
  if (data.length > MAX_RESUME_BYTES) throw new AppError("Resumes must be 4 MB or smaller.");
  const type = detectResumeType(data);
  if (!type) throw new AppError("Upload a PDF or DOCX file.");
  let text: string;
  try {
    if (type === "pdf") {
      const pdf = await getDocumentProxy(new Uint8Array(data));
      if (pdf.numPages > 15) throw new AppError("That PDF has too many pages for a resume.");
      const result = await extractText(pdf, { mergePages: false });
      text = result.text.join("\n");
    } else {
      text = (await mammoth.extractRawText({ buffer: data })).value;
    }
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError("The file could not be read. It may be damaged or password protected.");
  }
  text = text.replace(/\u0000/g, "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  if (text.length < 100) {
    throw new AppError("No readable text was found. Scanned or image-only resumes are not supported.");
  }
  return { type, text: text.slice(0, 60_000) };
}
