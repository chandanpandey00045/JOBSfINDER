import { document, structured, withFallback } from "../ai/client";
import { canonicalSkill, extractSkills } from "../jobs/skills";
import { resumeSchema, type ResumeData } from "./types";

type Section = "head" | "summary" | "experience" | "education" | "projects" | "skills" | "certifications" | "other";

const HEADINGS: [Section, RegExp][] = [
  ["summary", /^(professional |career )?(summary|profile|objective|about( me)?)$/i],
  ["experience", /^((work|professional|relevant) )?(experience|employment( history)?)$|^work history$|^internships?$/i],
  ["education", /^(education(al)?( (background|qualifications?|details))?|academics?|academic (background|details|qualifications?))$/i],
  ["projects", /^((academic|personal|key|selected) )?projects?$/i],
  ["skills", /^((technical|key|core|professional) )?(skills( (&|and) (tools|technologies))?|competencies)$|^technologies$|^tech stack$/i],
  ["certifications", /^(certifications?|certificates?|licen[sc]es?( (&|and) certifications?)?|courses)$/i],
  ["other", /^(achievements?|awards?|languages|interests|hobbies|publications|declaration|references|personal details)$/i],
];

const BULLET = /^[•●▪◦‣∙*·-]\s*/;
const DEGREE = /\b(bachelor|master|ph\.?d|b\.?\s?tech|m\.?\s?tech|b\.\s?e\.?|bca|mca|b\.?\s?sc|m\.?\s?sc|b\.?\s?com|mba|diploma|higher secondary|intermediate|hsc|ssc)\b/i;
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const DATE = "(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?,?\\s*|\\d{1,2}/)?(?:19|20)\\d{2}";
const RANGE = new RegExp(`(${DATE})\\s*(?:-|–|—|to)\\s*(${DATE}|present|current|now|till date)`, "i");

function splitSections(lines: string[]) {
  const sections: Record<Section, string[]> = { head: [], summary: [], experience: [], education: [], projects: [], skills: [], certifications: [], other: [] };
  let current: Section = "head";
  for (const line of lines) {
    const heading = line.replace(/[:\s]+$/, "");
    const found = heading.length < 45 && HEADINGS.find(([, pattern]) => pattern.test(heading));
    if (found) current = found[0];
    else sections[current].push(line);
  }
  return sections;
}

function monthIndex(value: string, now: Date, end: boolean) {
  if (/present|current|now|till/i.test(value)) return now.getFullYear() * 12 + now.getMonth();
  const year = Number(value.match(/(19|20)\d{2}/)![0]);
  const named = MONTHS.findIndex((m) => value.toLowerCase().startsWith(m));
  const numeric = value.match(/^(\d{1,2})\//);
  const month = named >= 0 ? named : numeric ? Number(numeric[1]) - 1 : end ? 11 : 0;
  return year * 12 + month;
}

/** Sums date ranges, counting overlapping months once. */
export function yearsFromRanges(lines: string[], now = new Date()) {
  const months = new Set<number>();
  for (const line of lines) {
    const match = line.match(RANGE);
    if (!match) continue;
    const start = monthIndex(match[1], now, false);
    const end = Math.min(monthIndex(match[2], now, true), now.getFullYear() * 12 + now.getMonth());
    for (let m = start; m < end && m - start < 600; m++) months.add(m);
  }
  return months.size ? Math.round((months.size / 12) * 10) / 10 : null;
}

function experienceEntries(lines: string[]): ResumeData["experience"] {
  const entries: ResumeData["experience"] = [];
  let header: string[] = [];
  const open = () => {
    const joined = header.join(" | ");
    const range = joined.match(RANGE);
    const parts = joined.replace(RANGE, "").split(/\s+\|\s+|\s+[–—]\s+|\s+-\s+|\s+at\s+|,\s+/).map((p) => p.replace(/[()|]/g, "").trim()).filter(Boolean);
    entries.push({ title: parts[0] ?? "Role", company: parts[1] ?? null, start: range?.[1] ?? null, end: range?.[2] ?? null, bullets: [] });
    header = [];
  };
  for (const line of lines) {
    if (BULLET.test(line)) {
      if (header.length || !entries.length) open();
      entries.at(-1)!.bullets.push(line.replace(BULLET, ""));
    } else if (entries.length && !header.length && /^[a-z(]/.test(line) && entries.at(-1)!.bullets.length) {
      // A wrapped bullet continues on the next line.
      entries.at(-1)!.bullets[entries.at(-1)!.bullets.length - 1] += ` ${line}`;
    } else {
      header.push(line);
      if (header.length >= 3 || (header.length === 2 && RANGE.test(header.join(" ")))) open();
    }
  }
  if (header.length) open();
  return entries;
}

function projectEntries(lines: string[]): ResumeData["projects"] {
  const entries: { name: string; body: string[] }[] = [];
  for (const line of lines) {
    const bullet = BULLET.test(line);
    const last = entries.at(-1);
    if (!bullet && line.length < 100 && !/^[a-z]/.test(line) && !/\.$/.test(line)) entries.push({ name: line, body: [] });
    else if (last) last.body.push(line.replace(BULLET, ""));
    else entries.push({ name: line.replace(BULLET, "").slice(0, 80), body: [line.replace(BULLET, "")] });
  }
  return entries.map((e) => ({ name: e.name, description: e.body.join(" "), technologies: extractSkills(`${e.name} ${e.body.join(" ")}`) }));
}

/** Any common grouping, as long as it has a plausible number of digits. */
export function findPhone(text: string) {
  const candidates = text.match(/(?:\+|(?<![\w/]))\(?\d[\d ().-]{7,18}\d(?![\w/])/g) ?? [];
  return candidates.find((c) => {
    const digits = c.replace(/\D/g, "").length;
    return digits >= 10 && digits <= 14 && !/(19|20)\d{2}\s*[-–.]\s*(19|20)\d{2}/.test(c);
  })?.trim() ?? null;
}

export function parseResumeLocally(text: string): ResumeData {
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const sections = splitSections(lines);
  const email = text.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/)?.[0] ?? null;
  const phone = findPhone(text);
  const links = [...new Set(text.match(/(?:https?:\/\/)?(?:www\.)?(?:linkedin\.com\/in|github\.com)\/[\w%./-]+|https?:\/\/[^\s|,)]+/gi) ?? [])]
    .map((l) => (l.startsWith("http") ? l : `https://${l}`).replace(/[./]+$/, ""));
  const fullName = sections.head.find((l) => /^[\p{L}][\p{L}.' -]{2,60}$/u.test(l) && l.split(/\s+/).length <= 5) ?? null;
  const headline = sections.head.find((l) => l !== fullName && !/@|\d{5}|http|linkedin|github/i.test(l) && l.length < 120) ?? null;
  const location = sections.head.join(" | ").match(/\b(Bengaluru|Bangalore|Hyderabad|Pune|Chennai|Mumbai|Delhi|Gurugram|Gurgaon|Noida|Kolkata|Ahmedabad|Kochi|Jaipur|Indore|Coimbatore)\b[^|]*/i)?.[0]?.trim() ?? null;

  // Skills listed explicitly may fall outside the taxonomy, so keep those too.
  const listed = sections.skills
    .flatMap((line) => line.replace(BULLET, "").replace(/^[^:]{1,40}:/, "").split(/[,;|•]/))
    .map((s) => s.trim().replace(/\.$/, ""))
    .filter((s) => s.length > 1 && s.length <= 30 && s.split(/\s+/).length <= 4 && !/[()]/.test(s));
  const skills = [...new Set([...extractSkills(text), ...listed.map(canonicalSkill)])].slice(0, 60);

  const stated = text.match(/\b(\d{1,2}(?:\.\d)?)\+?\s*(?:years?|yrs?)(?:\s+of)?(?:\s+[\w/-]+){0,3}?\s+experience\b/i)?.[1];

  return {
    fullName,
    email,
    phone,
    location,
    headline,
    summary: sections.summary.join(" ").slice(0, 1500) || null,
    totalExperienceYears: stated ? Number(stated) : yearsFromRanges(sections.experience),
    skills,
    experience: experienceEntries(sections.experience),
    education: sections.education
      .filter((l) => DEGREE.test(l))
      .map((line) => {
        const index = sections.education.indexOf(line);
        const next = sections.education[index + 1];
        const year = `${line} ${next ?? ""}`.match(/(19|20)\d{2}(?!.*(19|20)\d{2})/)?.[0] ?? null;
        const [degree, ...rest] = line.replace(BULLET, "").split(/\s+[|–—-]\s+|,\s+/);
        return { degree, institution: rest.find((p) => !/^\d/.test(p)) ?? (next && !DEGREE.test(next) ? next : null), year };
      }),
    projects: projectEntries(sections.projects),
    certifications: sections.certifications.map((l) => l.replace(BULLET, "")).slice(0, 20),
    links: links.slice(0, 8),
  };
}

export async function parseResume(text: string) {
  const { result, engine } = await withFallback(
    () =>
      structured(
        resumeSchema,
        "Extract the resume into the schema. Copy facts exactly as written. Use null or an empty list for anything not present. Never infer employers, skills, degrees or dates that are not stated.",
        document("resume", text, 40_000),
      ),
    () => parseResumeLocally(text),
  );
  return { data: { ...result, skills: [...new Set(result.skills.map(canonicalSkill))] }, engine };
}
