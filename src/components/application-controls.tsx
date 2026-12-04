"use client";

import { Check, ExternalLink, X } from "lucide-react";
import { useState } from "react";
import {
  confirmAction, failAction, notesAction, openedAction, recordExternalAction, statusAction, updateDraftAction,
} from "@/app/actions/applications";
import { FIELD_LABELS, PIPELINE_STATUSES, STATUS_LABELS } from "@/lib/constants";
import { fromInputTime } from "@/lib/utils";
import { Spinner, useAction } from "./client";
import { Button, buttonClass, Field, Input, Select, Textarea } from "./ui";

export function ExternalRecord({ jobId }: { jobId: string }) {
  const [note, setNote] = useState("");
  const [pending, run] = useAction();
  return (
    <details className="mt-4 border-t pt-3">
      <summary className="text-xs text-brand-text">I already applied outside JobPilot</summary>
      <div className="mt-2 space-y-2">
        <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Reference or note (optional)" aria-label="Note" />
        <Button size="sm" disabled={pending} onClick={() => run(() => recordExternalAction(jobId, note))}>{pending && <Spinner />} Record as applied</Button>
      </div>
    </details>
  );
}

/** Asks for the real outcome. Nothing is marked applied until the user says so. */
export function OutcomeForm({ appId }: { appId: string }) {
  const [note, setNote] = useState("");
  const [pending, run] = useAction();
  return (
    <div className="space-y-2">
      <Field label="Confirmation number, message or what went wrong">
        <Input value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" size="sm" disabled={pending}
          onClick={() => window.confirm("Mark as applied only if the employer or site confirmed receipt. Continue?") && run(() => confirmAction(appId, note))}>
          {pending ? <Spinner /> : <Check />} Receipt confirmed
        </Button>
        <Button variant="danger" size="sm" disabled={pending} onClick={() => run(() => failAction(appId, note))}><X /> It was not submitted</Button>
      </div>
      <p className="text-xs text-muted">No answer yet? Leave it as it is; you will be reminded.</p>
    </div>
  );
}

export function OpenPage({ appId, url }: { appId: string; url: string }) {
  const [, run] = useAction();
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className={buttonClass("primary", "sm")} onClick={() => run(() => openedAction(appId))}>
      <ExternalLink /> Open application page
    </a>
  );
}

export interface DraftValues {
  resumeVersionId: string;
  coverLetter: string;
  method: "ASSISTED" | "EMAIL";
  fields: Record<string, string>;
}

export function DraftEditor({
  appId, initial, versions, emailReason,
}: {
  appId: string;
  initial: DraftValues;
  versions: { id: string; label: string; score: number }[];
  emailReason: string | null;
}) {
  const [draft, setDraft] = useState(initial);
  const [pending, run] = useAction();
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Resume">
          <Select value={draft.resumeVersionId} onChange={(e) => setDraft({ ...draft, resumeVersionId: e.target.value })}>
            {!draft.resumeVersionId && <option value="">Choose a resume</option>}
            {versions.map((v, i) => <option key={v.id} value={v.id}>{v.label} ({v.score}% fit{i === 0 ? ", recommended" : ""})</option>)}
          </Select>
        </Field>
        <Field label="Method" hint={emailReason ?? "Email sends the application after your approval."}>
          <Select value={draft.method} onChange={(e) => setDraft({ ...draft, method: e.target.value as DraftValues["method"] })}>
            <option value="ASSISTED">Assisted: I submit on the employer&apos;s page</option>
            <option value="EMAIL" disabled={!!emailReason}>Email the employer</option>
          </Select>
        </Field>
      </div>
      <fieldset className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <legend className="mb-2 text-xs font-semibold">Application answers</legend>
        {Object.entries(FIELD_LABELS).map(([key, label]) => (
          <Field key={key} label={label}>
            <Input value={draft.fields[key] ?? ""} onChange={(e) => setDraft({ ...draft, fields: { ...draft.fields, [key]: e.target.value } })} />
          </Field>
        ))}
      </fieldset>
      <Field label="Cover letter">
        <Textarea rows={14} value={draft.coverLetter} onChange={(e) => setDraft({ ...draft, coverLetter: e.target.value })} />
      </Field>
      <div className="flex items-center gap-3">
        <Button variant={dirty ? "primary" : "secondary"} disabled={!dirty || pending} onClick={() => run(() => updateDraftAction(appId, draft))}>
          {pending && <Spinner />} Save changes
        </Button>
        {dirty && <span className="text-xs text-amber-700 dark:text-amber-400">Unsaved changes. Save before approving.</span>}
      </div>
    </div>
  );
}

export function StatusUpdater({ appId, status, interviewAt }: { appId: string; status: string; interviewAt: string }) {
  const [next, setNext] = useState(status);
  const [when, setWhen] = useState(interviewAt);
  const [pending, run] = useAction();
  return (
    <div className="space-y-2">
      <Field label="Stage">
        <Select value={next} onChange={(e) => setNext(e.target.value)}>
          {PIPELINE_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
        </Select>
      </Field>
      {next === "INTERVIEW_SCHEDULED" && (
        <Field label="Interview date and time (IST)"><Input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} /></Field>
      )}
      <Button size="sm" variant="primary" disabled={pending} onClick={() => run(() => statusAction(appId, next, fromInputTime(when)))}>{pending && <Spinner />} Update status</Button>
    </div>
  );
}

export function NotesForm({ appId, notes, remindAt }: { appId: string; notes: string; remindAt: string }) {
  const [text, setText] = useState(notes);
  const [when, setWhen] = useState(remindAt);
  const [pending, run] = useAction();
  return (
    <div className="space-y-2">
      <Field label="Notes"><Textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} /></Field>
      <Field label="Remind me on (IST)"><Input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} /></Field>
      <Button size="sm" disabled={pending} onClick={() => run(() => notesAction(appId, text, fromInputTime(when)))}>{pending && <Spinner />} Save</Button>
    </div>
  );
}
