import { BulkWorkspace, type BulkItem } from "@/components/bulk";
import { PageHeader } from "@/components/ui";
import { FIELD_LABELS, SUBMISSION_LABELS } from "@/lib/constants";
import { dailyAllowance, previewOf, type FullApplication } from "@/server/applications/service";
import { requireUser } from "@/server/auth/session";
import { db } from "@/server/db";
import { getAutomation } from "@/server/matching/service";

export const metadata = { title: "Bulk Apply" };

function toItem(app: FullApplication, scores: Map<string, number>): BulkItem {
  const preview = previewOf(app);
  const fields = (app.fields ?? {}) as Record<string, string>;
  return {
    id: app.id,
    jobId: app.jobId,
    title: app.job.title,
    company: app.job.company,
    score: scores.get(app.jobId) ?? 0,
    method: app.method,
    hash: preview.hash,
    problems: preview.problems,
    warnings: preview.warnings,
    resume: app.resumeVersion ? `${app.resumeVersion.resume.title} · ${app.resumeVersion.label}` : "None",
    coverLetter: app.coverLetter?.content ?? "",
    fields: Object.entries(FIELD_LABELS).filter(([k]) => fields[k]).map(([k, label]) => [label, fields[k]]),
    destination: app.method === "EMAIL" ? `Email to ${app.job.applyEmail}` : app.job.applyUrl,
  };
}

export default async function BulkApply() {
  const user = await requireUser();
  const config = await getAutomation(user.id);
  const [apps, shortlisted, matches, allowance] = await Promise.all([
    db.application.findMany({
      where: { userId: user.id, OR: [{ status: "READY_TO_APPLY" }, { submissionState: { in: ["AWAITING_USER", "SENT_UNCONFIRMED", "UNKNOWN", "QUEUED", "SENDING"] } }] },
      include: { job: { include: { skills: true } }, resumeVersion: { include: { resume: true } }, coverLetter: true },
      orderBy: { updatedAt: "desc" },
      take: 200,
    }),
    db.jobMatch.findMany({
      where: { userId: user.id, ignoredAt: null, job: { applications: { some: { userId: user.id, status: "SHORTLISTED" } } } },
      include: { job: true },
      orderBy: { score: "desc" },
      take: 50,
    }),
    db.jobMatch.findMany({
      where: { userId: user.id, ignoredAt: null, score: { gte: config.minMatchScore }, job: { applications: { none: { userId: user.id } } } },
      include: { job: true },
      orderBy: { score: "desc" },
      take: 50,
    }),
    dailyAllowance(user.id),
  ]);
  const scores = new Map(
    (await db.jobMatch.findMany({ where: { userId: user.id, jobId: { in: apps.map((a) => a.jobId) } }, select: { jobId: true, score: true } })).map((m) => [m.jobId, m.score]),
  );
  const idle = apps.filter((a) => a.submissionState === "NOT_STARTED");

  return (
    <>
      <PageHeader
        title="Bulk Apply"
        description={`Per-job approval is required unless you enabled standing email auto-apply consent. ${allowance.remaining} of ${allowance.limit} applications left today.`}
      />
      <BulkWorkspace
        candidates={[
          ...shortlisted.map((m) => ({ id: m.jobId, title: m.job.title, company: m.job.company, score: m.score, shortlisted: true })),
          ...matches.map((m) => ({ id: m.jobId, title: m.job.title, company: m.job.company, score: m.score, shortlisted: false })),
        ]}
        review={idle.filter((a) => !a.approvedAt).map((a) => toItem(a, scores))}
        approved={idle.filter((a) => a.approvedAt).map((a) => toItem(a, scores))}
        awaiting={apps.filter((a) => a.submissionState !== "NOT_STARTED" && a.submissionState !== "FAILED").map((a) => ({
          ...toItem(a, scores), applyUrl: a.job.applyUrl, state: SUBMISSION_LABELS[a.submissionState],
        }))}
      />
    </>
  );
}
