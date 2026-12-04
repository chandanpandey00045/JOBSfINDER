"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Controller, useForm, useWatch } from "react-hook-form";
import { saveAutomationAction } from "@/app/actions/account";
import { WORK_MODE_LABELS } from "@/lib/constants";
import { automationSchema, type AutomationInput } from "@/lib/schemas";
import { Spinner, useAction } from "../client";
import { Button, Card, CardTitle, Checkbox, Field, Input, Select, Textarea } from "../ui";

const ZONES = ["Asia/Kolkata", "Asia/Dubai", "Asia/Singapore", "Europe/London", "Europe/Berlin", "America/New_York", "America/Los_Angeles", "Australia/Sydney", "UTC"];

export function AutomationForm({ values, resumes }: { values: AutomationInput; resumes: { id: string; title: string }[] }) {
  const [pending, run] = useAction();
  const { register, control, handleSubmit, formState: { errors } } = useForm<AutomationInput>({ resolver: zodResolver(automationSchema), defaultValues: values });
  const useResumeForSearch = useWatch({ control, name: "useResumeForSearch" });
  const toggle = (name: "discoveryEnabled" | "autoPrepare" | "autoSubmitEmailApplications" | "emailNotifications" | "useResumeForSearch", label: string, hint: string) => (
    <label className="flex gap-3">
      <Checkbox className="mt-0.5" {...register(name)} />
      <span><span className="font-medium">{label}</span><span className="block text-xs text-muted">{hint}</span></span>
    </label>
  );
  const text = (name: "expectedSalaryMin" | "experienceYears", label: string, hint?: string) => (
    <Field label={label} hint={hint} error={errors[name]?.message}><Input inputMode="decimal" {...register(name)} /></Field>
  );
  return (
    <form noValidate className="space-y-4" onSubmit={handleSubmit((v) => run(() => saveAutomationAction(v)))}>
      <Card className="space-y-3">
        <CardTitle description="Automatic email applications require your explicit, ongoing opt-in. You can turn it off at any time.">Automation</CardTitle>
        {toggle("discoveryEnabled", "Daily job discovery", "Sync connected sources, merge duplicates, score and recommend once a day.")}
        {toggle("autoPrepare", "Prepare drafts automatically", "Prepare drafts for matching jobs. Drafts stay unapproved and unsent unless email auto-apply is separately enabled.")}
        {toggle("autoSubmitEmailApplications", "Automatically apply by email", "Standing consent: email-apply to matching jobs that explicitly list an application email, without per-job review. Uses your selected resume, profile, match-score threshold and daily limit. Requires daily discovery and SMTP. Website forms, including Naukri, are never submitted automatically.")}
        {toggle("emailNotifications", "Email notifications", "Daily digest, reminders and application results. Needs SMTP on the server.")}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Run daily at">
            <Select {...register("runHour", { valueAsNumber: true })}>
              {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{String(h).padStart(2, "0")}:00</option>)}
            </Select>
          </Field>
          <Field label="Timezone">
            <Select {...register("timezone")}>{[...new Set([values.timezone, ...ZONES])].map((z) => <option key={z}>{z}</option>)}</Select>
          </Field>
        </div>
      </Card>

      <Card className="space-y-3">
        <CardTitle description="Used to search sources and to score every job.">Job preferences</CardTitle>
        {toggle("useResumeForSearch", "Search automatically from my resume", "Use roles, skills and experience from the selected or default resume. Location is anywhere; no search details are required.")}
        {!useResumeForSearch && <>
          <Field label="Preferred job titles (one per line or comma separated)" error={errors.preferredTitles?.message}>
            <Textarea rows={4} {...register("preferredTitles")} />
          </Field>
          <Field label="Preferred locations" hint="Leave empty for anywhere"><Input {...register("preferredLocations")} /></Field>
        </>}
        <fieldset>
          <legend className="mb-1.5 text-xs font-medium text-muted">Work mode</legend>
          <Controller control={control} name="workModes" render={({ field }) => (
            <div className="flex flex-wrap gap-4">
              {(["REMOTE", "HYBRID", "ONSITE"] as const).map((mode) => (
                <label key={mode} className="flex items-center gap-2">
                  <Checkbox checked={field.value.includes(mode)} onChange={(e) => field.onChange(e.target.checked ? [...field.value, mode] : field.value.filter((m) => m !== mode))} />
                  {WORK_MODE_LABELS[mode]}
                </label>
              ))}
            </div>
          )} />
        </fieldset>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {text("expectedSalaryMin", "Minimum expected salary (annual)", "In your profile currency")}
          {!useResumeForSearch && text("experienceYears", "Experience level (years)", "Leave empty to use your profile")}
          <Field label="Minimum match score" error={errors.minMatchScore?.message}><Input type="number" min={0} max={100} {...register("minMatchScore", { valueAsNumber: true })} /></Field>
          <Field label="Daily application limit" error={errors.dailyApplyLimit?.message}><Input type="number" min={1} max={50} {...register("dailyApplyLimit", { valueAsNumber: true })} /></Field>
          <Field label="Preferred resume" className="sm:col-span-2">
            <Select {...register("preferredResumeId")}>
              <option value="">Use my default resume</option>
              {resumes.map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}
            </Select>
          </Field>
        </div>
      </Card>
      <Button type="submit" variant="primary" disabled={pending}>{pending && <Spinner />} Save settings</Button>
    </form>
  );
}
