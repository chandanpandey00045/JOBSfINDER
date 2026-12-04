import { AlignmentType, Document, HeadingLevel, Packer, Paragraph, TextRun } from "docx";
import { PDFDocument, StandardFonts, type PDFFont } from "pdf-lib";
import type { ResumeData } from "./types";

type Block = { kind: "name" | "meta" | "heading" | "sub" | "text" | "bullet" | "gap"; text: string };

export function resumeBlocks(r: ResumeData): Block[] {
  const blocks: Block[] = [];
  const add = (kind: Block["kind"], text: string | null | undefined) => text && blocks.push({ kind, text });
  const section = (title: string, any: boolean, body: () => void) => {
    if (!any) return;
    add("heading", title);
    body();
  };
  add("name", r.fullName || "Resume");
  add("meta", r.headline);
  add("meta", [r.email, r.phone, r.location].filter(Boolean).join("  |  "));
  add("meta", r.links.join("  |  "));
  section("Summary", !!r.summary, () => add("text", r.summary));
  section("Skills", !!r.skills.length, () => add("text", r.skills.join(", ")));
  section("Experience", !!r.experience.length, () => {
    for (const e of r.experience) {
      add("sub", [e.title, e.company, [e.start, e.end].filter(Boolean).join(" – ")].filter(Boolean).join("  |  "));
      e.bullets.forEach((b) => add("bullet", b));
    }
  });
  section("Projects", !!r.projects.length, () => {
    for (const p of r.projects) {
      add("sub", p.name);
      add("text", p.description);
    }
  });
  section("Education", !!r.education.length, () => r.education.forEach((e) => add("text", [e.degree, e.institution, e.year].filter(Boolean).join(", "))));
  section("Certifications", !!r.certifications.length, () => r.certifications.forEach((c) => add("bullet", c)));
  return blocks;
}

export const letterBlocks = (content: string): Block[] =>
  content.split("\n").map((line) => (line.trim() ? { kind: "text", text: line } : { kind: "gap", text: "" }));

export function toDocx(blocks: Block[]) {
  const children = blocks.map((b) => {
    if (b.kind === "name") return new Paragraph({ heading: HeadingLevel.TITLE, alignment: AlignmentType.CENTER, children: [new TextRun(b.text)] });
    if (b.kind === "meta") return new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: b.text, size: 18 })] });
    if (b.kind === "heading") return new Paragraph({ heading: HeadingLevel.HEADING_2, spacing: { before: 200 }, children: [new TextRun(b.text)] });
    if (b.kind === "sub") return new Paragraph({ spacing: { before: 80 }, children: [new TextRun({ text: b.text, bold: true })] });
    return new Paragraph({ bullet: b.kind === "bullet" ? { level: 0 } : undefined, children: [new TextRun(b.text)] });
  });
  return Packer.toBuffer(new Document({ sections: [{ children }] }));
}

/** The built-in PDF fonts cannot encode every character; substitute rather than fail. */
function encodable(font: PDFFont, text: string) {
  const mapped = text.replace(/₹/g, "INR ").replace(/[‣●▪◦∙]/g, "•").replace(/\t/g, " ");
  return [...mapped]
    .map((char) => {
      try {
        font.encodeText(char);
        return char;
      } catch {
        return "?";
      }
    })
    .join("");
}

export async function toPdf(blocks: Block[]) {
  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const [width, height, margin] = [595.28, 841.89, 50];
  let page = pdf.addPage([width, height]);
  let y = height - margin;

  for (const block of blocks) {
    if (block.kind === "gap") {
      y -= 8;
      continue;
    }
    const font = ["name", "heading", "sub"].includes(block.kind) ? bold : regular;
    const size = block.kind === "name" ? 18 : block.kind === "heading" ? 12 : block.kind === "meta" ? 9 : 10;
    const indent = block.kind === "bullet" ? 12 : 0;
    if (block.kind === "heading") y -= 8;
    const max = width - margin * 2 - indent;
    const lines: string[] = [];
    let line = "";
    for (const word of encodable(font, block.text).split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(next, size) <= max) line = next;
      else {
        if (line) lines.push(line);
        line = word;
        while (font.widthOfTextAtSize(line, size) > max) {
          let cut = line.length - 1;
          while (cut > 1 && font.widthOfTextAtSize(line.slice(0, cut), size) > max) cut--;
          lines.push(line.slice(0, cut));
          line = line.slice(cut);
        }
      }
    }
    if (line) lines.push(line);
    lines.forEach((text, index) => {
      if (y < margin + size) {
        page = pdf.addPage([width, height]);
        y = height - margin;
      }
      y -= size * 1.35;
      if (block.kind === "bullet" && index === 0) page.drawText("•", { x: margin + 2, y, size, font });
      page.drawText(text, { x: margin + indent, y, size, font });
    });
  }
  return Buffer.from(await pdf.save());
}
