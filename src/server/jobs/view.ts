import { EMPLOYMENT_LABELS, WORK_MODE_LABELS, type AppStatus } from "@/lib/constants";
import type { JobCard } from "@/components/job-list";
import { asStringArray, formatDate, formatExperience, formatSalary, timeAgo } from "@/lib/utils";
import type { searchJobs } from "./search";

type Match = Awaited<ReturnType<typeof searchJobs>>["items"][number];

/** Plain, serialisable view of a match for client components. */
export function toJobCard(match: Match): JobCard {
  const { job } = match;
  const application = job.applications[0];
  const salary = formatSalary(job);
  return {
    id: job.id,
    title: job.title,
    company: job.company,
    logo: job.companyLogoUrl,
    applyUrl: job.applyUrl,
    meta: [
      job.location ?? "Location not stated",
      job.workMode === "UNKNOWN" ? null : WORK_MODE_LABELS[job.workMode],
      job.employmentType === "UNKNOWN" ? null : EMPLOYMENT_LABELS[job.employmentType],
      `Salary: ${salary}`,
      `Experience: ${formatExperience(job.experienceMin, job.experienceMax)}`,
    ].filter((v): v is string => !!v),
    posted: job.postedAt ? timeAgo(job.postedAt) : "date unknown",
    deadline: job.deadlineAt ? formatDate(job.deadlineAt) : null,
    score: match.score,
    scored: !!match.scoredAt,
    skills: job.skills.map((s) => s.name),
    matched: asStringArray(match.matchedSkills),
    missing: asStringArray(match.missingSkills),
    reasons: asStringArray(match.reasons),
    platforms: [...new Set(job.sources.map((s) => s.platform))],
    saved: job.savedBy.length > 0,
    ignored: !!match.ignoredAt,
    application: application ? { id: application.id, status: application.status as AppStatus } : null,
  };
}
