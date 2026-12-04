"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { changePasswordAction } from "@/app/actions/auth";
import { saveProfileAction } from "@/app/actions/account";
import { changePasswordSchema, profileSchema, type ProfileInput } from "@/lib/schemas";
import { Spinner, useAction } from "../client";
import { Button, Field, Input, Textarea } from "../ui";

const FIELDS: [keyof ProfileInput, string, string?][] = [
  ["name", "Full name"], ["headline", "Headline"], ["phone", "Phone"], ["location", "Current location"], ["currentTitle", "Current title"],
  ["currentCompany", "Current company"], ["experienceYears", "Years of experience"], ["noticePeriodDays", "Notice period (days)"],
  ["currentSalary", "Current salary (annual)"], ["expectedSalary", "Expected salary (annual)"], ["salaryCurrency", "Salary currency"],
  ["workAuthorization", "Work authorisation", "For example: Indian citizen"], ["linkedinUrl", "LinkedIn URL"], ["githubUrl", "GitHub URL"], ["portfolioUrl", "Portfolio URL"],
];

export function ProfileForm({ values }: { values: ProfileInput }) {
  const [pending, run] = useAction();
  const { register, handleSubmit, formState: { errors } } = useForm<ProfileInput>({ resolver: zodResolver(profileSchema), defaultValues: values });
  return (
    <form noValidate className="grid grid-cols-1 gap-3 sm:grid-cols-2" onSubmit={handleSubmit((v) => run(() => saveProfileAction(v)))}>
      {FIELDS.map(([name, label, placeholder]) => (
        <Field key={name} label={label} error={errors[name]?.message}><Input {...register(name)} placeholder={placeholder} aria-invalid={!!errors[name]} /></Field>
      ))}
      <Field label="Skills (comma separated)" hint="Only list skills you have. They drive matching and generated documents." className="sm:col-span-2" error={errors.skills?.message}>
        <Textarea rows={3} {...register("skills")} />
      </Field>
      <Field label="Professional summary" className="sm:col-span-2" error={errors.summary?.message}><Textarea rows={4} {...register("summary")} /></Field>
      <Button type="submit" variant="primary" disabled={pending} className="sm:justify-self-start">{pending && <Spinner />} Save profile</Button>
    </form>
  );
}

export function PasswordForm({ hasPassword }: { hasPassword: boolean }) {
  const [pending, run] = useAction();
  const { register, handleSubmit, formState: { errors } } = useForm({ resolver: zodResolver(changePasswordSchema), defaultValues: { current: "", password: "" } });
  return (
    <form noValidate className="grid max-w-md gap-3" onSubmit={handleSubmit((v) => run(() => changePasswordAction(v)))}>
      {hasPassword && <Field label="Current password" error={errors.current?.message}><Input type="password" autoComplete="current-password" {...register("current")} /></Field>}
      <Field label="New password" hint="At least 10 characters with a letter and a number. Signs you out everywhere." error={errors.password?.message}>
        <Input type="password" autoComplete="new-password" {...register("password")} />
      </Field>
      <Button type="submit" disabled={pending} className="justify-self-start">{pending && <Spinner />} {hasPassword ? "Change password" : "Set password"}</Button>
    </form>
  );
}
