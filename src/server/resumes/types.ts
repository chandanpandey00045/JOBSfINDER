import { z } from "zod";

const text = z.string().nullable();

export const resumeSchema = z.object({
  fullName: text,
  email: text,
  phone: text,
  location: text,
  headline: text,
  summary: text,
  totalExperienceYears: z.number().nullable(),
  skills: z.array(z.string()),
  experience: z.array(z.object({ title: z.string(), company: text, start: text, end: text, bullets: z.array(z.string()) })),
  education: z.array(z.object({ degree: z.string(), institution: text, year: text })),
  projects: z.array(z.object({ name: z.string(), description: z.string(), technologies: z.array(z.string()) })),
  certifications: z.array(z.string()),
  links: z.array(z.string()),
});

export type ResumeData = z.infer<typeof resumeSchema>;

/** Accept role-bearing lines, not employer names misidentified as experience titles. */
export function resumeSearchTitles(data: ResumeData, rawText = "") {
  const role = /^([a-z][a-z0-9+#./ &()-]{0,80}?\b(?:engineer|developer|programmer|analyst|architect|scientist|designer|manager|consultant|specialist|accountant|nurse|teacher|recruiter|writer|technician)\b(?:\s+(?:intern|trainee|i{1,3}|[1-3]))?)/i;
  const candidates = [
    data.headline ?? "",
    ...data.experience.map((entry) => entry.title),
    ...rawText.split("\n").filter((line) => line.trim().length < 150 && !/^\s*[•●▪*]/.test(line)),
  ];
  const titles = new Map<string, string>();
  for (const value of candidates.flatMap((line) => line.split(/[|;]/))) {
    const title = value.trim().match(role)?.[1]?.trim();
    if (!title || /\b(inc|ltd|pvt|company|worked|building|developed)\b/i.test(title)) continue;
    titles.set(title.toLowerCase(), title);
  }
  return [...titles.values()].slice(0, 5);
}
