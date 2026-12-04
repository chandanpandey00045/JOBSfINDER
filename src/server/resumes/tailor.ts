/** Role-specific resumes and cover letters. Both may reorder and rephrase, never invent. */
import { z } from "zod";
import { document, structured, withFallback } from "../ai/client";
import { expandSkills, extractSkills } from "../jobs/skills";
import type { ResumeData } from "./types";

export interface TargetJob {
  title: string;
  company: string;
  description: string;
  skills: string[];
}

/** Technical skills mentioned in generated text that the candidate does not have. */
export function unsupportedClaims(text: string, ownedSkills: string[]) {
  const owned = expandSkills(ownedSkills);
  return extractSkills(text).filter((s) => !owned.has(s) && s !== "Data Engineering");
}

const relevance = (text: string, wanted: Set<string>) => extractSkills(text).filter((s) => wanted.has(s)).length;
const byRelevance = <T>(items: T[], text: (item: T) => string, wanted: Set<string>) =>
  [...items].sort((a, b) => relevance(text(b), wanted) - relevance(text(a), wanted));

export function tailorLocally(base: ResumeData, job: TargetJob): ResumeData {
  const wanted = new Set(job.skills);
  const owned = expandSkills(base.skills);
  const shared = job.skills.filter((s) => owned.has(s));
  const years = base.totalExperienceYears;
  const intro = shared.length
    ? `${base.headline || "Candidate"}${years ? ` with ${years} years of experience` : ""}. Skills relevant to the ${job.title} role: ${shared.slice(0, 8).join(", ")}.`
    : null;
  return {
    ...base,
    headline: base.headline,
    summary: [intro, base.summary].filter(Boolean).join(" ") || null,
    skills: [...base.skills.filter((s) => wanted.has(s)), ...base.skills.filter((s) => !wanted.has(s))],
    experience: base.experience.map((e) => ({ ...e, bullets: byRelevance(e.bullets, (b) => b, wanted) })),
    projects: byRelevance(base.projects, (p) => `${p.name} ${p.description} ${p.technologies.join(" ")}`, wanted),
  };
}

const rewriteSchema = z.object({
  summary: z.string(),
  skillOrder: z.array(z.string()),
  experienceBullets: z.array(z.array(z.string())),
});

/** Merges a model rewrite into the original, keeping only claims the original supports. */
export function applyRewrite(base: ResumeData, job: TargetJob, rewrite: z.infer<typeof rewriteSchema>, profileSkills: string[]): ResumeData {
  const owned = [...base.skills, ...profileSkills];
  const local = tailorLocally(base, job);
  const supported = (text: string) => unsupportedClaims(text, owned).length === 0;
  const numbers = (text: string) => text.match(/\d+(?:[.,]\d+)*/g) ?? [];
  const sourceNumbers = new Set(numbers(JSON.stringify(base)));
  const honest = (text: string) => supported(text) && numbers(text).every((n) => sourceNumbers.has(n));
  const ordered = rewrite.skillOrder.filter((s) => base.skills.includes(s));
  return {
    ...local,
    summary: rewrite.summary && honest(rewrite.summary) ? rewrite.summary : local.summary,
    skills: [...new Set([...ordered, ...local.skills])],
    // Titles, employers and dates always come from the original.
    experience: base.experience.map((entry, i) => {
      const bullets = rewrite.experienceBullets[i];
      const usable = bullets?.length && bullets.length <= entry.bullets.length && bullets.every(honest);
      return { ...entry, bullets: usable ? bullets : local.experience[i].bullets };
    }),
  };
}

export async function tailorResume(base: ResumeData, job: TargetJob, profileSkills: string[]) {
  return withFallback(
    async () => {
      const rewrite = await structured(
        rewriteSchema,
        "Tailor the resume to the job. Rephrase and reorder only. Never add a skill, tool, number, employer or achievement the resume does not already contain. experienceBullets must have one list per experience entry, in the same order, with no more bullets than the original.",
        `${document("resume", JSON.stringify(base))}\n${document("job", `${job.title} at ${job.company}\n${job.description}`)}`,
      );
      return applyRewrite(base, job, rewrite, profileSkills);
    },
    () => tailorLocally(base, job),
  );
}

export function coverLetterLocally(base: ResumeData, job: TargetJob, name: string, profileSkills: string[]) {
  const owned = expandSkills([...base.skills, ...profileSkills]);
  const shared = job.skills.filter((s) => owned.has(s));
  const recent = base.experience[0];
  const project = tailorLocally(base, job).projects[0];
  const paragraphs = [
    `Dear ${job.company} hiring team,`,
    `I am writing to apply for the ${job.title} position at ${job.company}.${
      base.totalExperienceYears ? ` I bring ${base.totalExperienceYears} years of professional experience.` : ""
    }`,
    shared.length ? `My background includes ${shared.slice(0, 6).join(", ")}, which your posting asks for.` : "",
    recent ? `Most recently I worked as ${recent.title}${recent.company ? ` at ${recent.company}` : ""}.${recent.bullets[0] ? ` Highlights of that work: ${tailorLocally(base, job).experience[0].bullets[0].replace(/\.$/, "")}.` : ""}` : "",
    project ? `A relevant project is ${project.name.replace(/\.$/, "")}.` : "",
    "I would welcome the chance to discuss how I can contribute to your team. My resume is attached.",
    `Sincerely,\n${name}`,
  ];
  return paragraphs.filter(Boolean).join("\n\n");
}

export async function writeCoverLetter(base: ResumeData, job: TargetJob, name: string, profileSkills: string[]) {
  return withFallback(
    async () => {
      const { letter } = await structured(
        z.object({ letter: z.string() }),
        `Write a concise cover letter (180-260 words) from ${JSON.stringify(name)}. Use only facts in the resume. Do not mention any skill or tool the candidate lacks. No placeholders in brackets.`,
        `${document("resume", JSON.stringify(base))}\n${document("job", `${job.title} at ${job.company}\n${job.description}`)}`,
      );
      const invented = unsupportedClaims(letter, [...base.skills, ...profileSkills]);
      if (invented.length || /\[[^\]]+\]/.test(letter)) throw new Error(`Rejected generated letter (${invented.join(", ") || "placeholder"})`);
      return letter.trim();
    },
    () => coverLetterLocally(base, job, name, profileSkills),
  );
}
