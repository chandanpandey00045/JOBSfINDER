"use client";

import { Check, Play, Send, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { approveAction, bulkPrepareAction, startAction } from "@/app/actions/applications";
import type { ActionResult } from "@/lib/action-result";
import { OutcomeForm, OpenPage } from "./application-controls";
import { Spinner, useAction } from "./client";
import { Badge, Button, Card, CardTitle, Checkbox, LinkButton, Notice } from "./ui";

interface Result { id: string; label: string; ok: boolean; message: string }

export interface BulkItem {
  id: string;
  jobId: string;
  title: string;
  company: string;
  score: number;
  method: "ASSISTED" | "EMAIL";
  hash: string;
  problems: string[];
  warnings: string[];
  resume: string;
  coverLetter: string;
  fields: [string, string][];
  destination: string;
}

function Results({ results }: { results: Result[] }) {
  if (!results.length) return null;
  return (
    <Card>
      <CardTitle>Results</CardTitle>
      <ul className="space-y-1.5" aria-live="polite">
        {results.map((r) => (
          <li key={r.id} className="flex items-start gap-2">
            {r.ok ? <Check className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-label="Succeeded" /> : <X className="mt-0.5 size-4 shrink-0 text-red-600" aria-label="Failed" />}
            <span><span className="font-medium">{r.label}</span> <span className="text-muted">{r.message}</span></span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** A checklist with one batch action. */
function useBatch(ids: string[]) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const chosen = ids.filter((id) => selected.has(id));
  return {
    chosen,
    has: (id: string) => selected.has(id),
    toggle: (id: string) => setSelected((s) => {
      const next = new Set(s);
      if (!next.delete(id)) next.add(id);
      return next;
    }),
    all: (on: boolean) => setSelected(new Set(on ? ids : [])),
    allSelected: !!ids.length && chosen.length === ids.length,
  };
}

export function BulkWorkspace({
  candidates, review, approved, awaiting,
}: {
  candidates: { id: string; title: string; company: string; score: number; shortlisted: boolean }[];
  review: BulkItem[];
  approved: BulkItem[];
  awaiting: (BulkItem & { applyUrl: string; state: string })[];
}) {
  const [results, setResults] = useState<Result[]>([]);
  const [pending, run] = useAction();
  const prepare = useBatch(candidates.map((c) => c.id));
  const approve = useBatch(review.filter((r) => !r.problems.length).map((r) => r.id));
  const process = useBatch(approved.map((a) => a.id));
  const perform = (action: () => Promise<ActionResult<Result[]>>) => run(action, (data) => setResults(data ?? []));

  const heading = (step: number, title: string, count: number, batch: ReturnType<typeof useBatch>, button: React.ReactNode, description: string) => (
    <CardTitle
      description={description}
      action={count > 0 && (
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-1.5 text-xs"><Checkbox checked={batch.allSelected} onChange={(e) => batch.all(e.target.checked)} /> Select all</label>
          {button}
        </div>
      )}
    >
      {step}. {title} <Badge>{count}</Badge>
    </CardTitle>
  );

  return (
    <div className="space-y-4">
      {pending && <Notice><span className="flex items-center gap-2 [&_svg]:size-4"><Spinner /> Working through your selection one at a time…</span></Notice>}
      <Results results={results} />

      <Card>
        {heading(1, "Choose jobs", candidates.length, prepare,
          <Button size="sm" variant="primary" disabled={pending || !prepare.chosen.length} onClick={() => perform(() => bulkPrepareAction(prepare.chosen))}>
            Prepare {prepare.chosen.length || ""}
          </Button>,
          "Your shortlist and best unapplied matches. Preparing picks a resume and drafts a cover letter.")}
        {candidates.length ? (
          <ul className="max-h-80 divide-y overflow-y-auto">
            {candidates.map((c) => (
              <li key={c.id}>
                <label className="flex items-center gap-3 py-2">
                  <Checkbox checked={prepare.has(c.id)} onChange={() => prepare.toggle(c.id)} />
                  <span className="min-w-0 flex-1 truncate"><span className="font-medium">{c.title}</span> <span className="text-muted">· {c.company}</span></span>
                  {c.shortlisted && <Badge tone="violet">Shortlisted</Badge>}
                  <Badge tone={c.score >= 75 ? "green" : c.score >= 55 ? "amber" : "neutral"}>{c.score}</Badge>
                  <Link href={`/jobs/${c.id}`} className="text-xs text-brand-text">View</Link>
                </label>
              </li>
            ))}
          </ul>
        ) : <p className="text-muted">No candidates. <Link href="/jobs" className="text-brand-text underline">Find jobs</Link> and shortlist some.</p>}
      </Card>

      <Card>
        {heading(2, "Review and approve", review.length, approve,
          <Button size="sm" variant="primary" disabled={pending || !approve.chosen.length}
            onClick={() => perform(() => approveAction(review.filter((r) => approve.has(r.id)).map((r) => ({ id: r.id, hash: r.hash }))))}>
            <Check /> Approve {approve.chosen.length || ""}
          </Button>,
          "Open each preview. Approval covers exactly what is shown.")}
        {review.length ? (
          <ul className="divide-y">
            {review.map((item) => (
              <li key={item.id} className="flex items-start gap-3 py-2.5">
                <Checkbox className="mt-1" aria-label={`Approve ${item.title}`} disabled={!!item.problems.length} checked={approve.has(item.id)} onChange={() => approve.toggle(item.id)} />
                <details className="min-w-0 flex-1">
                  <summary>
                    <span className="font-medium">{item.title}</span> <span className="text-muted">· {item.company}</span>{" "}
                    <Badge tone={item.method === "EMAIL" ? "blue" : "neutral"}>{item.method === "EMAIL" ? "Email" : "Assisted"}</Badge>{" "}
                    {item.problems.length > 0 && <Badge tone="red">Needs attention</Badge>}
                  </summary>
                  <div className="mt-3 space-y-3 rounded-lg bg-surface-2 p-3 text-xs">
                    {item.problems.map((p) => <p key={p} className="text-red-700 dark:text-red-400">{p}</p>)}
                    {item.warnings.map((p) => <p key={p} className="text-amber-700 dark:text-amber-400">{p}</p>)}
                    <p><span className="font-medium">Destination:</span> <span className="break-all">{item.destination}</span></p>
                    <p><span className="font-medium">Resume:</span> {item.resume}</p>
                    <dl className="grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-2">
                      {item.fields.map(([k, v]) => <div key={k} className="flex gap-2"><dt className="text-muted">{k}</dt><dd className="break-all">{v}</dd></div>)}
                    </dl>
                    <div><p className="font-medium">Cover letter</p><p className="mt-1 max-h-60 overflow-y-auto whitespace-pre-line">{item.coverLetter || "None"}</p></div>
                    <LinkButton href={`/applications/${item.id}`} size="sm">Edit</LinkButton>
                  </div>
                </details>
              </li>
            ))}
          </ul>
        ) : <p className="text-muted">Nothing waiting for review.</p>}
      </Card>

      <Card>
        {heading(3, "Process approved", approved.length, process,
          <Button size="sm" variant="primary" disabled={pending || !process.chosen.length}
            onClick={() => window.confirm(`Process ${process.chosen.length} approved application(s)? Email applications are sent now.`) && perform(() => startAction(process.chosen))}>
            <Play /> Process {process.chosen.length || ""}
          </Button>,
          "Processed in order. Email ones are sent; assisted ones move to step 4.")}
        {approved.length ? (
          <ul className="divide-y">
            {approved.map((item) => (
              <li key={item.id}>
                <label className="flex items-center gap-3 py-2">
                  <Checkbox checked={process.has(item.id)} onChange={() => process.toggle(item.id)} />
                  <span className="min-w-0 flex-1 truncate"><span className="font-medium">{item.title}</span> <span className="text-muted">· {item.company}</span></span>
                  <Badge tone={item.method === "EMAIL" ? "blue" : "neutral"}>{item.method === "EMAIL" ? <><Send className="size-3" /> Email</> : "Assisted"}</Badge>
                  <Link href={`/applications/${item.id}`} className="text-xs text-brand-text">Open</Link>
                </label>
              </li>
            ))}
          </ul>
        ) : <p className="text-muted">Approved applications appear here.</p>}
      </Card>

      <Card>
        <CardTitle description="Submit assisted applications one by one, then record what the site told you.">4. Waiting for a result <Badge>{awaiting.length}</Badge></CardTitle>
        {awaiting.length ? (
          <ul className="divide-y">
            {awaiting.map((item) => (
              <li key={item.id} className="py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="flex-1"><span className="font-medium">{item.title}</span> <span className="text-muted">· {item.company}</span></span>
                  <Badge tone="amber">{item.state}</Badge>
                  {item.method === "ASSISTED" && <OpenPage appId={item.id} url={item.applyUrl} />}
                  <LinkButton href={`/applications/${item.id}`} size="sm">Copy answers and files</LinkButton>
                </div>
                <details className="mt-2"><summary className="text-xs text-brand-text">Record result</summary><div className="mt-2 max-w-lg"><OutcomeForm appId={item.id} /></div></details>
              </li>
            ))}
          </ul>
        ) : <p className="text-muted">Nothing outstanding.</p>}
      </Card>
    </div>
  );
}
