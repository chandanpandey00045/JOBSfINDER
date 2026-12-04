import { ExternalLink, Sparkles, Wand2 } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { tailorAction } from "@/app/actions/account";
import { prepareAction, shortlistAction } from "@/app/actions/applications";
import { analyzeMatchAction } from "@/app/actions/jobs";
import { CompanyLogo, PlatformMark, ScoreBadge, StatusBadge } from "@/components/badges";
import { ActionButton } from "@/components/client";
import { ExternalRecord } from "@/components/application-controls";
import { JobActions } from "@/components/job-list";
import { Badge, Card, CardTitle, Notice, PageHeader } from "@/components/ui";
import { EMPLOYMENT_LABELS, WORK_MODE_LABELS } from "@/lib/constants";
import { formatDate, formatExperience, formatSalary } from "@/lib/utils";
import { aiEnabled } from "@/server/ai/client";
import { requireUser } from "@/server/auth/session";
import { getJobForUser } from "@/server/jobs/search";
import { toJobCard } from "@/server/jobs/view";
import { WEIGHTS } from "@/server/matching/engine";
import type { Analysis } from "@/server/matching/service";
import { recommendResumeVersions } from "@/server/resumes/service";

export const metadata = { title: "Job" };

const LABELS = { skills: "Skills", title: "Role fit", experience: "Experience", location: "Location", salary: "Salary" } as const;

export default async function JobPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const match = await getJobForUser(user.id, id);
  if (!match) notFound();
  const { job } = match;
  const card = toJobCard(match);
  const versions = await recommendResumeVersions(user.id, id);
  const breakdown = match.breakdown as Record<keyof typeof WEIGHTS, number> | null;
  const analysis = match.aiAnalysis as Analysis | null;
  const details: [string, string][] = [
    ["Location", job.location ?? "Not stated"],
    ["Work mode", WORK_MODE_LABELS[job.workMode]],
    ["Employment", EMPLOYMENT_LABELS[job.employmentType]],
    ["Salary", formatSalary(job)],
    ["Experience", formatExperience(job.experienceMin, job.experienceMax)],
    ["Posted", formatDate(job.postedAt)],
    ["Deadline", formatDate(job.deadlineAt)],
    ["Apply by email", job.applyEmail ?? "—"],
  ];

  return (
    <>
      <div className="mb-4 flex items-start gap-3">
        <CompanyLogo name={job.company} url={job.companyLogoUrl} className="size-12" />
        <div className="flex-1">
          <PageHeader title={job.title} description={job.company} actions={card.application && <StatusBadge status={card.application.status} />} />
        </div>
      </div>
      <div className="mb-4"><JobActions job={card} /></div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {details.map(([k, v]) => (
                <div key={k}><dt className="text-xs text-muted">{k}</dt><dd className="font-medium break-words">{v}</dd></div>
              ))}
            </dl>
          </Card>
          <Card>
            <CardTitle description="Green skills are in your profile.">Skills required</CardTitle>
            <div className="flex flex-wrap gap-1.5">
              {job.skills.length ? job.skills.map((s) => (
                <Badge key={s.id} tone={card.matched.includes(s.name) ? "green" : "neutral"}>{s.name}{!s.required && " (nice to have)"}</Badge>
              )) : <span className="text-muted">No recognised skills in the posting.</span>}
            </div>
            {job.qualifications && (
              <>
                <h3 className="mt-4 mb-1 text-xs font-medium text-muted">Qualifications mentioned</h3>
                <p className="whitespace-pre-line">{job.qualifications}</p>
              </>
            )}
          </Card>
          <Card>
            <CardTitle>Job description</CardTitle>
            <div className="leading-relaxed break-words whitespace-pre-line">{job.description || "The source provided no description. Open the original posting."}</div>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardTitle description={match.scoredAt ? `Engine: ${match.engine === "local" ? "local rules" : match.engine}` : "Not scored yet. Use AI resume match."}>Compatibility</CardTitle>
            <div className="flex items-center gap-4">
              <ScoreBadge score={match.score} scored={!!match.scoredAt} size="lg" />
              {breakdown && (
                <dl className="flex-1 space-y-1.5">
                  {(Object.keys(WEIGHTS) as (keyof typeof WEIGHTS)[]).map((k) => (
                    <div key={k}>
                      <div className="flex justify-between text-xs"><dt className="text-muted">{LABELS[k]}</dt><dd className="tabular-nums">{breakdown[k]}/{WEIGHTS[k]}</dd></div>
                      <div className="h-1.5 rounded-full bg-surface-2"><div className="h-full rounded-full bg-brand" style={{ width: `${(breakdown[k] / WEIGHTS[k]) * 100}%` }} /></div>
                    </div>
                  ))}
                </dl>
              )}
            </div>
            {card.reasons.length > 0 && <ul className="mt-4 list-disc space-y-1 pl-4 text-xs text-muted">{card.reasons.map((r) => <li key={r}>{r}</li>)}</ul>}
            {card.missing.length > 0 && (
              <div className="mt-3">
                <h3 className="mb-1.5 text-xs font-medium">Missing skills</h3>
                <div className="flex flex-wrap gap-1.5">{card.missing.map((s) => <Badge key={s} tone="amber">{s}</Badge>)}</div>
              </div>
            )}
          </Card>

          <Card>
            <CardTitle action={aiEnabled() && <ActionButton action={analyzeMatchAction.bind(null, job.id)}><Sparkles /> {analysis ? "Refresh" : "Analyse"}</ActionButton>}>
              AI analysis
            </CardTitle>
            {analysis ? (
              <div className="space-y-3 text-xs">
                <p><Badge tone={analysis.verdict === "strong" ? "green" : analysis.verdict === "possible" ? "amber" : "neutral"}>{analysis.verdict} fit</Badge></p>
                <p>{analysis.fitSummary}</p>
                {([["Strengths", analysis.strengths], ["Gaps", analysis.gaps], ["Resume tips", analysis.resumeTips], ["Interview topics", analysis.interviewTopics]] as const).map(([title, items]) =>
                  items.length ? (
                    <div key={title}><h3 className="font-medium">{title}</h3><ul className="list-disc pl-4 text-muted">{items.map((i) => <li key={i}>{i}</li>)}</ul></div>
                  ) : null,
                )}
              </div>
            ) : (
              <p className="text-xs text-muted">
                {aiEnabled() ? "Ask Gemini for strengths, gaps and interview topics." : "Add GEMINI_API_KEY on the server to enable written analysis. The score above works without it."}
              </p>
            )}
          </Card>

          <Card>
            <CardTitle description="Ranked by skill coverage and role fit.">Recommended resume</CardTitle>
            {versions.length ? (
              <ul className="space-y-2">
                {versions.slice(0, 4).map((v, i) => (
                  <li key={v.id} className="flex items-center gap-2 text-xs">
                    <span className="flex-1">
                      <span className="font-medium">{v.label}</span> {i === 0 && <Badge tone="brand">Best</Badge>}
                      <span className="block text-muted">Covers {v.covered} of {v.total} skills</span>
                    </span>
                    <ActionButton action={prepareAction.bind(null, job.id, { resumeVersionId: v.id })}>Use</ActionButton>
                  </li>
                ))}
              </ul>
            ) : <p className="text-xs text-muted"><Link href="/resumes" className="text-brand-text underline">Upload a resume</Link> to get a recommendation.</p>}
            {versions.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-2">
                <ActionButton action={tailorAction.bind(null, job.id, undefined)}><Wand2 /> Create tailored version</ActionButton>
                {!card.application && <ActionButton action={shortlistAction.bind(null, job.id)}>Shortlist</ActionButton>}
              </div>
            )}
          </Card>

          <Card>
            <CardTitle>Sources</CardTitle>
            <ul className="space-y-2">
              {job.sources.map((s) => (
                <li key={s.id}>
                  <a href={s.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 hover:text-brand-text">
                    <PlatformMark platform={s.platform} showName />
                    <ExternalLink className="size-3.5" />
                    <span className="sr-only">Original posting</span>
                  </a>
                </li>
              ))}
            </ul>
            {(!card.application || ["SHORTLISTED", "READY_TO_APPLY", "APPLICATION_FAILED"].includes(card.application.status)) && <ExternalRecord jobId={job.id} />}
          </Card>
          {job.ownerKey === user.id && <Notice>This job was imported by you and is visible only to you.</Notice>}
        </div>
      </div>
    </>
  );
}
