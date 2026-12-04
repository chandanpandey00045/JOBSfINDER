"use client";

import { Bookmark, BookmarkCheck, ExternalLink, EyeOff, FileSignature, RotateCcw, Send, Sparkles } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { applyNowAction, bulkPrepareAction, coverLetterAction } from "@/app/actions/applications";
import { matchResumeAction, setIgnoredAction, setSavedAction } from "@/app/actions/jobs";
import type { AppStatus } from "@/lib/constants";
import { ActionButton, Spinner, useAction } from "./client";
import { CompanyLogo, PlatformMark, ScoreBadge, StatusBadge } from "./badges";
import { Badge, Button, buttonClass, Checkbox } from "./ui";

export interface JobCard {
  id: string;
  title: string;
  company: string;
  logo: string | null;
  applyUrl: string;
  meta: string[];
  posted: string;
  deadline: string | null;
  score: number;
  scored: boolean;
  matched: string[];
  missing: string[];
  skills: string[];
  reasons: string[];
  platforms: string[];
  saved: boolean;
  ignored: boolean;
  application: { id: string; status: AppStatus } | null;
}

export function JobActions({ job }: { job: Pick<JobCard, "id" | "applyUrl" | "saved" | "ignored" | "application"> }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      <a href={job.applyUrl} target="_blank" rel="noopener noreferrer" className={buttonClass("secondary", "sm")}>
        <ExternalLink /> View job
      </a>
      {job.application && job.application.status !== "SHORTLISTED" ? (
        <Link href={`/applications/${job.application.id}`} className={buttonClass("primary", "sm")}>Open application</Link>
      ) : (
        <ActionButton variant="primary" action={() => applyNowAction(job.id)}><Send /> Apply now</ActionButton>
      )}
      <ActionButton action={() => matchResumeAction(job.id)}><Sparkles /> AI resume match</ActionButton>
      {(!job.application || ["SHORTLISTED", "READY_TO_APPLY", "APPLICATION_FAILED"].includes(job.application.status)) && (
        <ActionButton action={() => coverLetterAction(job.id)}><FileSignature /> Cover letter</ActionButton>
      )}
      <ActionButton variant="ghost" action={() => setSavedAction(job.id, !job.saved)}>
        {job.saved ? <><BookmarkCheck /> Saved</> : <><Bookmark /> Save for later</>}
      </ActionButton>
      <ActionButton variant="ghost" action={() => setIgnoredAction(job.id, !job.ignored)}>
        {job.ignored ? <><RotateCcw /> Restore</> : <><EyeOff /> Ignore</>}
      </ActionButton>
    </div>
  );
}

export function JobList({ jobs, explain }: { jobs: JobCard[]; explain?: boolean }) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [problems, setProblems] = useState<string[]>([]);
  const [pending, run] = useAction();
  const selectable = jobs.filter((j) => !j.application || ["SHORTLISTED", "READY_TO_APPLY", "APPLICATION_FAILED"].includes(j.application.status));
  const chosen = selectable.filter((j) => selected.has(j.id)).map((j) => j.id);
  const toggle = (id: string) => setSelected((s) => {
    const next = new Set(s);
    if (!next.delete(id)) next.add(id);
    return next;
  });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-surface px-4 py-2.5">
        <label className="flex items-center gap-2">
          <Checkbox
            checked={!!selectable.length && chosen.length === selectable.length}
            onChange={(e) => setSelected(new Set(e.target.checked ? selectable.map((j) => j.id) : []))}
          />
          Select all on this page
        </label>
        <span className="text-muted">{chosen.length} selected</span>
        <Button
          variant="primary"
          size="sm"
          className="ml-auto"
          disabled={!chosen.length || pending}
          onClick={() => run(() => bulkPrepareAction(chosen), (results) => {
            setProblems(results?.filter((r) => !r.ok).map((r) => r.message) ?? []);
            setSelected(new Set());
          })}
        >
          {pending ? <Spinner /> : <Send />} Prepare selected
        </Button>
        <Link href="/bulk-apply" className={buttonClass("secondary", "sm")}>Review in Bulk Apply</Link>
      </div>
      {problems.length > 0 && <p role="alert" className="text-red-600 dark:text-red-400">{[...new Set(problems)].join(" ")}</p>}

      <ul className="space-y-3">
        {jobs.map((job) => (
          <li key={job.id} className="rounded-xl border bg-surface p-4 shadow-xs transition hover:border-brand/40">
            <div className="flex items-start gap-3">
              <Checkbox
                className="mt-3"
                aria-label={`Select ${job.title} at ${job.company}`}
                disabled={!selectable.includes(job)}
                checked={selected.has(job.id)}
                onChange={() => toggle(job.id)}
              />
              <CompanyLogo name={job.company} url={job.logo} className="hidden sm:grid" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Link href={`/jobs/${job.id}`} className="font-semibold hover:text-brand-text">{job.title}</Link>
                  {job.application && <StatusBadge status={job.application.status} />}
                </div>
                <p className="text-muted">{job.company}</p>
                <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">
                  {job.meta.map((m) => <span key={m}>{m}</span>)}
                  <span>Posted {job.posted}</span>
                  {job.deadline && <span className="font-medium text-amber-700 dark:text-amber-400">Apply by {job.deadline}</span>}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  {job.platforms.map((p) => <PlatformMark key={p} platform={p} showName />)}
                  {job.skills.slice(0, 8).map((s) => (
                    <Badge key={s} tone={job.matched.includes(s) ? "green" : "neutral"} title={job.matched.includes(s) ? "In your profile" : "Not in your profile"}>
                      {s}
                    </Badge>
                  ))}
                  {job.skills.length > 8 && <Badge>+{job.skills.length - 8}</Badge>}
                </div>
                {explain && (
                  <div className="mt-3 rounded-lg bg-surface-2 p-3 text-xs">
                    <p className="font-medium">Why this matches</p>
                    <ul className="mt-1 list-disc space-y-0.5 pl-4 text-muted">{job.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
                    {job.missing.length > 0 && <p className="mt-2"><span className="font-medium">Missing skills:</span> <span className="text-muted">{job.missing.join(", ")}</span></p>}
                  </div>
                )}
                <div className="mt-3"><JobActions job={job} /></div>
              </div>
              <ScoreBadge score={job.score} scored={job.scored} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
