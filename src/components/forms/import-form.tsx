"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { importJobAction } from "@/app/actions/jobs";
import { EMPLOYMENT_LABELS, EMPLOYMENT_TYPES, WORK_MODE_LABELS, WORK_MODES } from "@/lib/constants";
import { importJobSchema, type ImportJobInput } from "@/lib/schemas";
import { Spinner, useAction } from "../client";
import { Button, Field, Input, Select, Textarea } from "../ui";

export function ImportForm() {
  const router = useRouter();
  const [pending, run] = useAction();
  const { register, handleSubmit, formState: { errors } } = useForm<ImportJobInput>({
    resolver: zodResolver(importJobSchema),
    defaultValues: { url: "", title: "", company: "", location: "", workMode: "UNKNOWN", employmentType: "FULL_TIME", salaryText: "", applyEmail: "", deadline: "", description: "" },
  });
  const text = (name: "url" | "title" | "company" | "location" | "salaryText" | "applyEmail" | "deadline", label: string, props: React.ComponentProps<"input"> = {}) => (
    <Field label={label} error={errors[name]?.message} className={name === "url" ? "sm:col-span-2" : undefined}>
      <Input {...props} {...register(name)} aria-invalid={!!errors[name]} />
    </Field>
  );
  return (
    <form noValidate className="grid grid-cols-1 gap-3 sm:grid-cols-2"
      onSubmit={handleSubmit((values) => run(() => importJobAction(values), (data) => data && router.push(`/jobs/${data.jobId}`)))}>
      {text("url", "Job link *", { placeholder: "https://…", type: "url" })}
      {text("title", "Job title *")}
      {text("company", "Company *")}
      {text("location", "Location", { placeholder: "Pune, India" })}
      {text("salaryText", "Salary as written", { placeholder: "8 - 12 LPA" })}
      <Field label="Work mode">
        <Select {...register("workMode")}>{WORK_MODES.map((m) => <option key={m} value={m}>{WORK_MODE_LABELS[m]}</option>)}</Select>
      </Field>
      <Field label="Employment type">
        <Select {...register("employmentType")}>{EMPLOYMENT_TYPES.map((m) => <option key={m} value={m}>{EMPLOYMENT_LABELS[m]}</option>)}</Select>
      </Field>
      {text("applyEmail", "Application email (only if the posting gives one)", { type: "email" })}
      {text("deadline", "Application deadline", { type: "date" })}
      <Field label="Job description *" error={errors.description?.message} className="sm:col-span-2">
        <Textarea rows={12} {...register("description")} aria-invalid={!!errors.description} placeholder="Paste the full description" />
      </Field>
      <Button type="submit" variant="primary" disabled={pending} className="sm:col-span-2 sm:justify-self-start">
        {pending && <Spinner />} Import job
      </Button>
    </form>
  );
}
