import { getCurrentUser } from "@/server/auth/session";
import { db } from "@/server/db";
import { DOCX_MIME } from "@/server/resumes/extract";
import { letterBlocks, resumeBlocks, toDocx, toPdf } from "@/server/resumes/export";
import { resumeData } from "@/server/resumes/service";
import { storage } from "@/server/storage";

const notFound = () => new Response("Not found", { status: 404 });

function file(data: Buffer, name: string, type: string) {
  const ascii = name.replace(/[^\w .()-]/g, "_");
  return new Response(new Uint8Array(data), {
    headers: {
      "content-type": type,
      "content-disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      "cache-control": "private, no-store",
    },
  });
}

/** kind: "original" (uploaded file), "version" (resume version) or "letter". */
export async function GET(request: Request, context: { params: Promise<{ kind: string; id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return new Response("Sign in required", { status: 401 });
  const { kind, id } = await context.params;
  const format = new URL(request.url).searchParams.get("format") === "docx" ? "docx" : "pdf";
  const type = format === "docx" ? DOCX_MIME : "application/pdf";
  const render = format === "docx" ? toDocx : toPdf;

  if (kind === "original") {
    const resume = await db.resume.findFirst({ where: { id, userId: user.id } });
    return resume ? file(await storage.get(resume.storageKey), resume.fileName, resume.mimeType) : notFound();
  }
  if (kind === "version") {
    const version = await db.resumeVersion.findFirst({ where: { id, resume: { userId: user.id } }, include: { resume: true } });
    if (!version) return notFound();
    const name = `${version.resume.title} - ${version.label}`.slice(0, 100);
    return file(await render(resumeBlocks(resumeData(version.content))), `${name}.${format}`, type);
  }
  if (kind === "letter") {
    const letter = await db.coverLetter.findFirst({ where: { id, userId: user.id }, include: { job: true } });
    if (!letter) return notFound();
    return file(await render(letterBlocks(letter.content)), `Cover letter - ${letter.job.company}.${format}`.slice(0, 120), type);
  }
  return notFound();
}
