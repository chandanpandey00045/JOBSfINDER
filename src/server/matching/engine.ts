/** Deterministic, explainable compatibility scoring. Pure functions only. */
import { canonicalPlace, normalizeTitle, type WorkModeValue } from "../jobs/normalize";
import { expandSkills } from "../jobs/skills";

export interface Candidate {
  skills: string[];
  experienceYears: number | null;
  titles: string[];
  locations: string[];
  workModes: string[];
  expectedSalaryMin: number | null;
  salaryCurrency: string;
}

export interface ScorableJob {
  title: string;
  location: string | null;
  workMode: WorkModeValue;
  skills: { name: string; required: boolean }[];
  experienceMin: number | null;
  experienceMax: number | null;
  salaryMin: number | null;
  salaryMax: number | null;
  salaryCurrency: string | null;
}

export const WEIGHTS = { skills: 50, title: 25, experience: 15, location: 7, salary: 3 } as const;

export interface MatchResult {
  score: number;
  breakdown: Record<keyof typeof WEIGHTS, number>;
  matchedSkills: string[];
  missingSkills: string[];
  reasons: string[];
}

const GENERIC = new Set(["engineer", "developer"]);
const SENIORITY = new Set(["senior", "junior", "lead", "principal", "staff", "associate", "trainee", "intern", "i", "ii", "iii"]);

const titleTokens = (title: string) =>
  new Set(
    normalizeTitle(title)
      .split(" ")
      .filter((t) => t && !SENIORITY.has(t))
      .map((t) => (t === "developer" || t === "programmer" ? "engineer" : t)),
  );

/** How well a job title covers a wanted title, from 0 to 1. */
export function titleSimilarity(wanted: string, actual: string) {
  const want = titleTokens(wanted);
  const have = titleTokens(actual);
  if (!want.size || !have.size) return 0;
  const weight = (t: string) => (GENERIC.has(t) ? 0.4 : 1);
  let total = 0;
  let hit = 0;
  let shared = 0;
  for (const token of want) {
    total += weight(token);
    if (have.has(token)) {
      hit += weight(token);
      shared++;
    }
  }
  const value = 0.85 * (hit / total) + 0.15 * (shared / have.size);
  // Sharing a topic word is not enough: "Data Manager" is not a "Data Engineer" role.
  const roleMissing = [...want].some((t) => GENERIC.has(t)) && ![...have].some((t) => GENERIC.has(t));
  return roleMissing ? value * 0.55 : value;
}

export function bestTitleMatch(titles: string[], actual: string) {
  return titles.reduce(
    (best, title) => {
      const value = titleSimilarity(title, actual);
      return value > best.value ? { title, value } : best;
    },
    { title: "", value: 0 },
  );
}

function requiredYears(job: ScorableJob) {
  if (job.experienceMin != null || job.experienceMax != null) {
    return { min: job.experienceMin ?? 0, max: job.experienceMax, inferred: false };
  }
  const title = normalizeTitle(job.title);
  if (/\b(principal|staff|lead|architect|head|director|manager)\b/.test(title)) return { min: 7, max: null, inferred: true };
  if (/\bsenior\b/.test(title)) return { min: 5, max: null, inferred: true };
  if (/\b(junior|trainee|intern|fresher|graduate)\b/.test(title)) return { min: 0, max: 2, inferred: true };
  return null;
}

const OPEN_REGION = /\b(anywhere|worldwide|global|apac|asia)\b/;

function locationScore(candidate: Candidate, job: ScorableJob, reasons: string[]) {
  const wanted = candidate.locations.map(canonicalPlace).filter((l) => l && l !== "remote");
  const place = canonicalPlace(job.location ?? "");
  const modeOk = !candidate.workModes.length || candidate.workModes.includes(job.workMode);
  const placeHit = wanted.find((w) => place.includes(w));

  if (job.workMode === "REMOTE") {
    if (!modeOk) return 0.3;
    const restricted = place.replace(/\bremote\b/g, "").replace(/[^a-z]/g, "");
    if (restricted && !placeHit && !OPEN_REGION.test(place) && !/\bindia\b/.test(place) && wanted.length) {
      reasons.push(`Remote, but may be limited to "${job.location}". Check eligibility.`);
      return 0.35;
    }
    reasons.push("Remote role, which matches your work-mode preference.");
    return 1;
  }
  if (placeHit) {
    reasons.push(`Located in ${job.location}, one of your preferred places.`);
    return modeOk || job.workMode === "UNKNOWN" ? 1 : 0.6;
  }
  if (!place || !wanted.length) return 0.5;
  reasons.push(`Location "${job.location}" is outside your preferred places.`);
  return 0.1;
}

export function scoreJob(candidate: Candidate, job: ScorableJob): MatchResult {
  const reasons: string[] = [];
  const owned = expandSkills(candidate.skills);

  const matched = job.skills.filter((s) => owned.has(s.name));
  const missing = job.skills.filter((s) => !owned.has(s.name));
  const weightOf = (s: { required: boolean }) => (s.required ? 1 : 0.4);
  const totalWeight = job.skills.reduce((sum, s) => sum + weightOf(s), 0);
  const coverage = totalWeight ? matched.reduce((sum, s) => sum + weightOf(s), 0) / totalWeight : 0;
  // One or two detected skills are weak evidence, so pull the result toward a low neutral.
  const confidence = Math.min(1, job.skills.length / 4);
  const skillValue = coverage * confidence + 0.3 * (1 - confidence);

  const title = bestTitleMatch(candidate.titles, job.title);
  const titleValue = candidate.titles.length ? title.value : 0.5;

  if (job.skills.length) {
    reasons.push(
      matched.length
        ? `You have ${matched.length} of ${job.skills.length} skills found in the posting: ${matched.map((s) => s.name).slice(0, 8).join(", ")}.`
        : "None of the skills found in the posting appear in your profile.",
    );
  } else {
    reasons.push("The posting names no recognised technical skills, so skill fit is uncertain.");
  }
  if (title.value >= 0.75) reasons.push(`The title closely matches your target role "${title.title}".`);
  else if (candidate.titles.length && title.value < 0.35) reasons.push("The title is far from your target roles.");

  let experienceValue = 0.7;
  let gap = 0;
  const years = requiredYears(job);
  if (years && candidate.experienceYears != null) {
    const mine = candidate.experienceYears;
    gap = years.min - mine;
    const note = years.inferred ? " (estimated from the title)" : "";
    if (gap > 0) {
      experienceValue = Math.max(0, 1 - gap / 3);
      reasons.push(`Asks for ${years.min}+ years${note}; your profile shows ${mine}.`);
    } else if (years.max != null && mine > years.max + 2) {
      experienceValue = 0.6;
      reasons.push(`Aimed at up to ${years.max} years${note}; you have ${mine}.`);
    } else {
      experienceValue = 1;
      reasons.push(`Your ${mine} years of experience fit the requirement${note}.`);
    }
  } else if (candidate.experienceYears == null) {
    reasons.push("Add your years of experience to your profile for a more accurate score.");
  }

  const location = locationScore(candidate, job, reasons);

  let salaryValue = 0.6;
  const offered = job.salaryMax ?? job.salaryMin;
  if (candidate.expectedSalaryMin && offered && job.salaryCurrency === candidate.salaryCurrency) {
    salaryValue = offered >= candidate.expectedSalaryMin ? 1 : offered / candidate.expectedSalaryMin / 2;
    reasons.push(offered >= candidate.expectedSalaryMin ? "Salary range meets your expectation." : "Salary range is below your expectation.");
  }

  const raw = { skills: skillValue, title: titleValue, experience: experienceValue, location, salary: salaryValue };
  const breakdown = Object.fromEntries(
    Object.entries(WEIGHTS).map(([k, w]) => [k, Math.round(raw[k as keyof typeof raw] * w)]),
  ) as MatchResult["breakdown"];
  let score = Object.values(breakdown).reduce((a, b) => a + b, 0);
  // A large experience gap or an unrelated role cannot be a strong match.
  if (gap >= 3 && score > 55) {
    score = 55;
    reasons.push("Score capped because of the experience gap.");
  }
  if (candidate.titles.length && title.value < 0.2 && score > 50) {
    score = 50;
    reasons.push("Score capped because the role differs from your targets.");
  }
  // A role the user could not take from their preferred places is never a top match.
  const locationCap = location <= 0.1 ? 65 : location < 0.5 ? 70 : 100;
  if (score > locationCap) {
    score = locationCap;
    reasons.push("Score capped because of the location.");
  }

  return {
    score: Math.max(0, Math.min(100, score)),
    breakdown,
    matchedSkills: matched.map((s) => s.name),
    missingSkills: missing.sort((a, b) => Number(b.required) - Number(a.required)).map((s) => s.name),
    reasons,
  };
}

/** Used to keep company-board syncs focused on roles the user might want. */
export function isRelevant(candidate: Pick<Candidate, "titles" | "skills">, job: { title: string; skills: { name: string }[] }, resumeSearch = false) {
  if (!candidate.titles.length) return true;
  const title = bestTitleMatch(candidate.titles, job.title).value;
  if (title >= 0.5) return true;
  const owned = expandSkills(candidate.skills);
  const technical = /\b(engineer|developer|programmer|analyst|consultant|architect)\b/i.test(job.title);
  return technical && (resumeSearch || title >= 0.25) && job.skills.filter((s) => owned.has(s.name)).length >= 3;
}

export function cosine(a: number[], b: number[]) {
  if (a.length !== b.length || !a.length) return 0;
  let dot = 0, x = 0, y = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    x += a[i] ** 2;
    y += b[i] ** 2;
  }
  return x && y ? dot / Math.sqrt(x * y) : 0;
}
