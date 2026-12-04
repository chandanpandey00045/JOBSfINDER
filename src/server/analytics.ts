import { getPlatform } from "@/lib/platforms";
import { db } from "./db";
import { getAutomation } from "./matching/service";
import { zonedParts } from "./automation/time";

export async function dashboardStats(userId: string) {
  const config = await getAutomation(userId);
  const [discovered, matching, byStatus, submitted, pendingApproval, awaiting, everInterview, saved] = await Promise.all([
    db.jobMatch.count({ where: { userId } }),
    db.jobMatch.count({ where: { userId, ignoredAt: null, score: { gte: config.minMatchScore } } }),
    db.application.groupBy({ by: ["status"], where: { userId }, _count: true }),
    db.application.count({ where: { userId, submissionState: "CONFIRMED" } }),
    db.application.count({ where: { userId, status: "READY_TO_APPLY", submissionState: "NOT_STARTED", approvedAt: null } }),
    db.application.count({ where: { userId, submissionState: { in: ["AWAITING_USER", "SENT_UNCONFIRMED", "UNKNOWN"] } } }),
    db.application.count({ where: { userId, history: { some: { status: "INTERVIEW_SCHEDULED" } } } }),
    db.savedJob.count({ where: { userId } }),
  ]);
  const status = Object.fromEntries(byStatus.map((s) => [s.status, s._count]));
  return {
    discovered, matching, submitted, pendingApproval, awaiting, saved, status,
    minMatchScore: config.minMatchScore,
    shortlisted: status.SHORTLISTED ?? 0,
    interviews: everInterview,
    interviewsScheduled: status.INTERVIEW_SCHEDULED ?? 0,
    rejected: status.REJECTED ?? 0,
    offers: status.OFFER_RECEIVED ?? 0,
  };
}

type Point = { label: string; applications: number };

function series(dates: Date[], zone: string, unit: "week" | "month", count: number, now = new Date()): Point[] {
  // Calendar days in the user's zone, handled as UTC midnights.
  const day = (d: Date) => {
    const p = zonedParts(d, zone);
    return Date.UTC(p.year, p.month - 1, p.day);
  };
  const bucket = (d: Date) => {
    const value = new Date(day(d));
    if (unit === "month") return Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), 1);
    return value.getTime() - ((value.getUTCDay() + 6) % 7) * 86_400_000;
  };
  const current = new Date(bucket(now));
  const keys = Array.from({ length: count }, (_, i) => {
    const back = count - 1 - i;
    return unit === "month"
      ? Date.UTC(current.getUTCFullYear(), current.getUTCMonth() - back, 1)
      : current.getTime() - back * 7 * 86_400_000;
  });
  const format = new Intl.DateTimeFormat("en-IN", unit === "month" ? { month: "short", year: "2-digit", timeZone: "UTC" } : { day: "numeric", month: "short", timeZone: "UTC" });
  const totals = new Map<number, number>();
  for (const d of dates) totals.set(bucket(d), (totals.get(bucket(d)) ?? 0) + 1);
  return keys.map((k) => ({ label: format.format(k), applications: totals.get(k) ?? 0 }));
}

export async function analytics(userId: string) {
  const config = await getAutomation(userId);
  const [apps, matches] = await Promise.all([
    db.application.findMany({
      where: { userId },
      select: { platform: true, submissionState: true, submittedAt: true, history: { select: { status: true, submissionState: true } } },
    }),
    db.jobMatch.findMany({ where: { userId, ignoredAt: null, scoredAt: { not: null } }, select: { score: true } }),
  ]);
  const submitted = apps.filter((a) => a.submissionState === "CONFIRMED");
  const dates = submitted.flatMap((a) => (a.submittedAt ? [a.submittedAt] : []));
  const platforms = new Map<string, number>();
  for (const a of submitted) platforms.set(getPlatform(a.platform).name, (platforms.get(getPlatform(a.platform).name) ?? 0) + 1);

  const failedAttempts = apps.reduce((n, a) => n + a.history.filter((h) => h.submissionState === "FAILED" && h.status === "APPLICATION_FAILED").length, 0);
  const reached = (status: string) => submitted.filter((a) => a.history.some((h) => h.status === status)).length;
  const responded = submitted.filter((a) =>
    a.history.some((h) => ["ASSESSMENT_PENDING", "INTERVIEW_SCHEDULED", "REJECTED", "OFFER_RECEIVED"].includes(h.status)),
  ).length;
  const rate = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : null);
  const interviews = reached("INTERVIEW_SCHEDULED");

  return {
    byPlatform: [...platforms].map(([label, applications]) => ({ label, applications })).sort((a, b) => b.applications - a.applications),
    weekly: series(dates, config.timezone, "week", 12),
    monthly: series(dates, config.timezone, "month", 12),
    distribution: Array.from({ length: 10 }, (_, i) => ({
      label: i === 9 ? "90–100" : `${i * 10}–${i * 10 + 9}`,
      jobs: matches.filter((m) => Math.min(9, Math.floor(m.score / 10)) === i).length,
    })),
    funnel: [
      { label: "Applied", applications: submitted.length },
      { label: "Assessment", applications: reached("ASSESSMENT_PENDING") },
      { label: "Interview", applications: interviews },
      { label: "Offer", applications: reached("OFFER_RECEIVED") },
    ],
    totals: { submitted: submitted.length, failedAttempts, responded, interviews, scored: matches.length },
    successRate: rate(submitted.length, submitted.length + failedAttempts),
    interviewRate: rate(interviews, submitted.length),
    responseRate: rate(responded, submitted.length),
  };
}
