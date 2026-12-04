import { Check, Download, FileSignature, Play, Trash2, Wand2 } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { approveAction, prepareAction, removeApplicationAction, revokeApprovalAction, startAction } from "@/app/actions/applications";
import { DraftEditor, NotesForm, OpenPage, OutcomeForm, StatusUpdater } from "@/components/application-controls";
import { PlatformMark, StatusBadge, SubmissionBadge } from "@/components/badges";
import { ActionButton, CopyButton } from "@/components/client";
import { buttonClass, Card, CardTitle, Notice, PageHeader } from "@/components/ui";
import { FIELD_LABELS, STATUS_LABELS, SUBMISSION_LABELS } from "@/lib/constants";
import { cn, formatDate, toInputTime } from "@/lib/utils";
import { emailAdapter } from "@/server/applications/adapters";
import { previewOf } from "@/server/applications/service";
import { canEdit, canRemove, isSubmitted } from "@/server/applications/state";
import { requireUser } from "@/server/auth/session";
import { db } from "@/server/db";
import { recommendResumeVersions } from "@/server/resumes/service";

export const metadata = { title: "Application" };

const STEPS = ["Prepare", "Review", "Approve", "Submit", "Confirmed"];

export default async function ApplicationPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const app = await db.application.findFirst({
    where: { id, userId: user.id },
    include: {
      job: { include: { skills: true } },
      resumeVersion: { include: { resume: true } },
      coverLetter: true,
      history: { orderBy: { createdAt: "desc" } },
    },
  });
  if (!app) notFound();
  const versions = await recommendResumeVersions(user.id, app.jobId);
  const preview = previewOf(app);
  const fields = (app.fields ?? {}) as Record<string, string>;
  const editable = canEdit(app);
  const state = app.submissionState;
  const drafted = app.status !== "SHORTLISTED";
  const step = isSubmitted(app) ? 5 : state !== "NOT_STARTED" && state !== "FAILED" ? 3 : app.approvedAt ? 3 : drafted && app.status !== "APPLICATION_FAILED" ? 1 : 0;
  const download = (kind: string, target: string, label: string) =>
    (["pdf", "docx"] as const).map((format) => (
      <a key={format} href={`/api/download/${kind}/${target}?format=${format}`} className={buttonClass("secondary", "sm")}>
        <Download /> {label} ({format.toUpperCase()})
      </a>
    ));

  return (
    <>
      <PageHeader
        title={app.job.title}
        description={<span className="flex flex-wrap items-center gap-2">{app.job.company} · <PlatformMark platform={app.platform} showName /> · <Link href={`/jobs/${app.jobId}`} className="text-brand-text underline">View job</Link></span>}
        actions={<><StatusBadge status={app.status} /><SubmissionBadge state={state} approved={!!app.approvedAt} /></>}
      />

      <ol className="mb-4 flex gap-1 overflow-x-auto" aria-label="Progress">
        {STEPS.map((label, i) => (
          <li key={label} aria-current={i === step ? "step" : undefined}
            className={cn("flex-1 border-t-2 pt-1.5 text-xs whitespace-nowrap", i < step ? "border-brand text-fg" : i === step ? "border-brand font-semibold text-brand-text" : "text-muted")}>
            {label}
          </li>
        ))}
      </ol>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {app.failureReason && <Notice tone="red">{app.failureReason}</Notice>}

          {state === "AWAITING_USER" && (
            <Card className="border-brand">
              <CardTitle description="JobPilot cannot fill or submit the employer's form. Open it, use the answers and files below, submit, then record the result.">
                Submit on the employer&apos;s page
              </CardTitle>
              <div className="mb-4 flex flex-wrap gap-2">
                <OpenPage appId={app.id} url={app.job.applyUrl} />
                {app.resumeVersion && (app.resumeVersion.kind === "ORIGINAL"
                  ? <a href={`/api/download/original/${app.resumeVersion.resumeId}`} className={buttonClass("secondary", "sm")}><Download /> Resume (your file)</a>
                  : download("version", app.resumeVersion.id, "Resume"))}
                {app.coverLetter && download("letter", app.coverLetter.id, "Cover letter")}
              </div>
              <ul className="divide-y rounded-lg border">
                {Object.entries(FIELD_LABELS).filter(([k]) => fields[k]).map(([key, label]) => (
                  <li key={key} className="flex items-center gap-3 px-3 py-1.5">
                    <span className="w-44 shrink-0 text-xs text-muted">{label}</span>
                    <span className="flex-1 break-all">{fields[key]}</span>
                    <CopyButton value={fields[key]} label={label} />
                  </li>
                ))}
                {app.coverLetter && (
                  <li className="flex items-center gap-3 px-3 py-1.5"><span className="flex-1 text-xs text-muted">Cover letter text</span><CopyButton value={app.coverLetter.content} label="Cover letter" /></li>
                )}
              </ul>
              <div className="mt-4 border-t pt-4"><OutcomeForm appId={app.id} /></div>
            </Card>
          )}

          {(state === "SENT_UNCONFIRMED" || state === "UNKNOWN") && (
            <Card className="border-brand">
              <CardTitle description={state === "UNKNOWN"
                ? "Check your sent mail. If the message went out, confirm once the employer acknowledges it; if not, mark it as not submitted and prepare again."
                : `Your mail server accepted the message to ${app.job.applyEmail} on ${formatDate(app.sentAt, true)}. That is not proof the employer received it.`}>
                {SUBMISSION_LABELS[state]}
              </CardTitle>
              <OutcomeForm appId={app.id} />
            </Card>
          )}

          {(state === "QUEUED" || state === "SENDING") && <Notice tone="amber">{SUBMISSION_LABELS[state]}. The worker will deliver it; refresh to see the result.</Notice>}

          {editable && app.status === "SHORTLISTED" && (
            <Card>
              <CardTitle description="Picks the best resume, drafts a cover letter and fills answers from your profile.">Prepare this application</CardTitle>
              <div className="flex flex-wrap gap-2">
                <ActionButton size="md" variant="primary" action={prepareAction.bind(null, app.jobId, {})}><FileSignature /> Prepare draft</ActionButton>
                <ActionButton size="md" action={prepareAction.bind(null, app.jobId, { tailor: true })}><Wand2 /> Prepare with a tailored resume</ActionButton>
              </div>
            </Card>
          )}

          {editable && drafted && state !== "AWAITING_USER" && (
            <>
              <Card>
                <CardTitle description="Everything that will be used. Edits cancel an earlier approval."
                  action={
                    <div className="flex flex-wrap gap-2">
                      <ActionButton action={prepareAction.bind(null, app.jobId, { tailor: true, regenerateLetter: true })} confirm="Create a tailored resume and a new cover letter?"><Wand2 /> Tailor</ActionButton>
                      <ActionButton action={prepareAction.bind(null, app.jobId, { regenerateLetter: true })} confirm="Replace the cover letter with a newly generated one?"><FileSignature /> New cover letter</ActionButton>
                    </div>
                  }>
                  Application preview
                </CardTitle>
                <DraftEditor
                  key={`${app.resumeVersionId}:${app.coverLetterId}:${app.method}:${app.updatedAt.getTime()}`}
                  appId={app.id}
                  versions={versions}
                  emailReason={emailAdapter.unavailableReason(app.job)}
                  initial={{ resumeVersionId: app.resumeVersionId ?? "", coverLetter: app.coverLetter?.content ?? "", method: app.method, fields }}
                />
              </Card>

              <Card className="border-brand">
                <CardTitle description={app.method === "EMAIL" ? `Will be emailed to ${app.job.applyEmail}.` : app.job.applyUrl}>
                  {app.approvedAt ? "Approved" : "Approve"}
                </CardTitle>
                {preview.problems.map((p) => <Notice key={p} tone="red" className="mb-2">{p}</Notice>)}
                {preview.warnings.map((p) => <Notice key={p} tone="amber" className="mb-2">{p}</Notice>)}
                {app.resumeVersion && (
                  <p className="mb-3 text-xs">
                    Resume: <a className="text-brand-text underline" href={`/api/download/${app.resumeVersion.kind === "ORIGINAL" ? `original/${app.resumeVersion.resumeId}` : `version/${app.resumeVersion.id}`}`}>
                      {app.resumeVersion.resume.title} · {app.resumeVersion.label}
                    </a> (open it before approving)
                  </p>
                )}
                {app.status === "APPLICATION_FAILED" ? (
                  <ActionButton variant="primary" size="md" action={prepareAction.bind(null, app.jobId, {})}>Prepare again</ActionButton>
                ) : app.approvedAt ? (
                  <div className="flex flex-wrap gap-2">
                    <ActionButton variant="primary" size="md" action={startAction.bind(null, [app.id])}
                      confirm={app.method === "EMAIL" ? `Send this application to ${app.job.applyEmail} now?` : undefined}>
                      <Play /> {app.method === "EMAIL" ? "Send application" : "Start submitting"}
                    </ActionButton>
                    <ActionButton size="md" action={revokeApprovalAction.bind(null, app.id)}>Withdraw approval</ActionButton>
                  </div>
                ) : (
                  <ActionButton variant="primary" size="md" disabled={!!preview.problems.length} action={approveAction.bind(null, [{ id: app.id, hash: preview.hash }])}>
                    <Check /> I reviewed it: approve
                  </ActionButton>
                )}
              </Card>
            </>
          )}

          {isSubmitted(app) && (
            <Card>
              <CardTitle>Submitted {formatDate(app.submittedAt, true)}</CardTitle>
              <p className="mb-3 text-muted">Confirmation recorded by you: {app.confirmationNote ?? "no reference noted"}</p>
              <p className="mb-3">Resume used: {app.resumeVersion ? `${app.resumeVersion.resume.title} · ${app.resumeVersion.label}` : "Not recorded"}</p>
              <div className="flex flex-wrap gap-2">
                {app.resumeVersion && download("version", app.resumeVersion.id, "Resume")}
                {app.coverLetter && download("letter", app.coverLetter.id, "Cover letter")}
              </div>
            </Card>
          )}
        </div>

        <div className="space-y-4">
          {isSubmitted(app) && (
            <Card>
              <CardTitle>Update progress</CardTitle>
              <StatusUpdater key={app.status} appId={app.id} status={app.status} interviewAt={toInputTime(app.interviewAt)} />
              {app.interviewAt && <p className="mt-2 text-xs text-muted">Interview: {formatDate(app.interviewAt, true)}</p>}
            </Card>
          )}
          <Card>
            <CardTitle>Notes and reminder</CardTitle>
            <NotesForm appId={app.id} notes={app.notes ?? ""} remindAt={toInputTime(app.remindAt)} />
          </Card>
          <Card>
            <CardTitle>History</CardTitle>
            <ol className="space-y-3 border-l pl-3">
              {app.history.map((h) => (
                <li key={h.id} className="text-xs">
                  <p className="font-medium">{h.event}</p>
                  {h.detail && <p className="break-words text-muted">{h.detail}</p>}
                  <p className="text-muted">{STATUS_LABELS[h.status]} · {formatDate(h.createdAt, true)}</p>
                </li>
              ))}
            </ol>
          </Card>
          {canRemove(app) && (
            <ActionButton variant="danger" action={removeApplicationAction.bind(null, app.id)} confirm="Remove this application and its history?">
              <Trash2 /> Remove from tracker
            </ActionButton>
          )}
        </div>
      </div>
    </>
  );
}
