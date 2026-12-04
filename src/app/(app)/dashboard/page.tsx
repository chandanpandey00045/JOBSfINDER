import { CheckCircle2, Circle } from "lucide-react";
import Link from "next/link";
import { CompanyLogo, ScoreBadge } from "@/components/badges";
import { Bars } from "@/components/charts";
import { Card, CardTitle, EmptyState, LinkButton, PageHeader, Stat } from "@/components/ui";
import { SUBMISSION_LABELS } from "@/lib/constants";
import { timeAgo } from "@/lib/utils";
import { analytics, dashboardStats } from "@/server/analytics";
import { requireUser } from "@/server/auth/session";
import { db } from "@/server/db";

export const metadata = { title: "Dashboard" };

export default async function Dashboard() {
  const user = await requireUser();
  const [stats, charts, top, activity, resumes, sources] = await Promise.all([
    dashboardStats(user.id),
    analytics(user.id),
    db.jobMatch.findMany({
      where: { userId: user.id, ignoredAt: null, scoredAt: { not: null }, job: { applications: { none: { userId: user.id } } } },
      include: { job: true },
      orderBy: { score: "desc" },
      take: 5,
    }),
    db.applicationHistory.findMany({
      where: { application: { userId: user.id } },
      include: { application: { include: { job: true } } },
      orderBy: { createdAt: "desc" },
      take: 6,
    }),
    db.resume.count({ where: { userId: user.id, archivedAt: null } }),
    db.connectedPlatform.count({ where: { userId: user.id, status: "CONNECTED" } }),
  ]);
  const steps = [
    { done: resumes > 0, label: "Upload your resume", href: "/resumes" },
    { done: sources > 0, label: "Connect a job source", href: "/platforms" },
    { done: stats.discovered > 0, label: "Sync or import your first jobs", href: "/platforms" },
  ];

  return (
    <>
      <PageHeader
        title={`Welcome${user.name ? `, ${user.name.split(" ")[0]}` : ""}`}
        description="Your job search at a glance."
        actions={<><LinkButton href="/jobs/import">Import a job</LinkButton><LinkButton href="/matches" variant="primary">View matches</LinkButton></>}
      />

      {steps.some((s) => !s.done) && (
        <Card className="mb-4">
          <CardTitle>Get set up</CardTitle>
          <ol className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {steps.map((s) => (
              <li key={s.label}>
                <Link href={s.href} className="flex items-center gap-2 rounded-lg border p-3 hover:border-brand/50">
                  {s.done ? <CheckCircle2 className="size-4 text-emerald-600" aria-label="Done" /> : <Circle className="size-4 text-muted" aria-label="To do" />}
                  <span className={s.done ? "text-muted line-through" : "font-medium"}>{s.label}</span>
                </Link>
              </li>
            ))}
          </ol>
        </Card>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Jobs discovered" value={stats.discovered} href="/jobs" />
        <Stat label="Matching jobs" value={stats.matching} hint={`Score ${stats.minMatchScore} or higher`} href="/matches" />
        <Stat label="Shortlisted" value={stats.shortlisted} href="/applications?status=SHORTLISTED" />
        <Stat label="Applications submitted" value={stats.submitted} hint="Confirmed only" href="/applications" />
        <Stat label="Pending approval" value={stats.pendingApproval} hint={stats.awaiting ? `${stats.awaiting} awaiting confirmation` : undefined} href="/bulk-apply" />
        <Stat label="Interviews scheduled" value={stats.interviewsScheduled} href="/applications?status=INTERVIEW_SCHEDULED" />
        <Stat label="Rejections" value={stats.rejected} href="/applications?status=REJECTED" />
        <Stat label="Offers received" value={stats.offers} href="/applications?status=OFFER_RECEIVED" />
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardTitle action={<LinkButton href="/matches" size="sm" variant="ghost">All matches</LinkButton>}>Top recommendations</CardTitle>
          {top.length ? (
            <ul className="divide-y">
              {top.map((m) => (
                <li key={m.id}>
                  <Link href={`/jobs/${m.jobId}`} className="flex items-center gap-3 py-2.5 hover:text-brand-text">
                    <CompanyLogo name={m.job.company} url={m.job.companyLogoUrl} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{m.job.title}</span>
                      <span className="block truncate text-xs text-muted">{m.job.company} · {m.job.location ?? "Location not stated"}</span>
                    </span>
                    <ScoreBadge score={m.score} />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="No recommendations yet" action={<LinkButton href="/platforms" variant="primary">Connect a source</LinkButton>}>
              Jobs you sync or import are scored against your profile and appear here.
            </EmptyState>
          )}
        </Card>
        <Card className="lg:col-span-2">
          <CardTitle>Recent activity</CardTitle>
          {activity.length ? (
            <ul className="space-y-3">
              {activity.map((a) => (
                <li key={a.id} className="text-xs">
                  <Link href={`/applications/${a.applicationId}`} className="font-medium hover:text-brand-text">{a.event}</Link>
                  <p className="text-muted">{a.application.job.title} · {a.application.job.company}</p>
                  <p className="text-muted">{SUBMISSION_LABELS[a.submissionState]} · {timeAgo(a.createdAt)}</p>
                </li>
              ))}
            </ul>
          ) : <p className="text-muted">Application activity appears here.</p>}
        </Card>
        <Card className="lg:col-span-5">
          <CardTitle description="Confirmed submissions per week" action={<LinkButton href="/analytics" size="sm" variant="ghost">Analytics</LinkButton>}>Applications</CardTitle>
          <Bars data={charts.weekly} valueKey="applications" valueName="Applications" title="Confirmed applications per week" />
        </Card>
      </div>
    </>
  );
}
