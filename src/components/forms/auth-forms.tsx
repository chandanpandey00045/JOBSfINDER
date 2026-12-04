"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useState } from "react";
import { useForm, type FieldValues, type Path, type UseFormReturn } from "react-hook-form";
import { forgotPasswordAction, loginAction, registerAction, resetPasswordAction } from "@/app/actions/auth";
import type { ActionResult } from "@/lib/action-result";
import { forgotSchema, loginSchema, registerSchema, resetSchema } from "@/lib/schemas";
import { Spinner, useMounted } from "../client";
import { Button, Field, Input, Notice } from "../ui";

/** Shows errors and success messages inline, next to the form. */
function useSubmit() {
  const [state, setState] = useState<{ error?: string; message?: string }>({});
  return {
    state,
    async submit(action: () => Promise<ActionResult<unknown> | undefined>) {
      setState({});
      const result = await action();
      if (result) setState(result.ok ? { message: result.message } : { error: result.error });
    },
  };
}

function Form<T extends FieldValues>({
  form, onValid, fields, button, state, children,
}: {
  form: UseFormReturn<T>;
  onValid: (values: T) => Promise<void>;
  fields: { name: Path<T>; label: string; type: string; autoComplete: string; hint?: string }[];
  button: string;
  state: { error?: string; message?: string };
  children?: React.ReactNode;
}) {
  // Disabled until hydrated, so a password is never sent by a plain HTML submit.
  const ready = useMounted();
  const { errors, isSubmitting } = form.formState;
  return (
    <form method="post" noValidate className="space-y-3" onSubmit={form.handleSubmit((values) => onValid(values as T))}>
      {state.error && <Notice tone="red" role="alert">{state.error}</Notice>}
      {state.message && <Notice tone="green" role="status">{state.message}</Notice>}
      {fields.map((f) => (
        <Field key={f.name} label={f.label} hint={f.hint} error={errors[f.name]?.message as string | undefined}>
          <Input type={f.type} autoComplete={f.autoComplete} aria-invalid={!!errors[f.name]} {...form.register(f.name)} />
        </Field>
      ))}
      {children}
      <Button type="submit" variant="primary" className="w-full" disabled={!ready || isSubmitting}>{isSubmitting && <Spinner />} {button}</Button>
    </form>
  );
}

export function LoginForm() {
  const form = useForm({ resolver: zodResolver(loginSchema), defaultValues: { email: "", password: "" } });
  const { state, submit } = useSubmit();
  return (
    <Form form={form} state={state} button="Sign in" onValid={(v) => submit(() => loginAction(v))}
      fields={[
        { name: "email", label: "Email", type: "email", autoComplete: "email" },
        { name: "password", label: "Password", type: "password", autoComplete: "current-password" },
      ]}>
      <p className="text-right"><Link href="/forgot-password" className="text-xs text-brand-text">Forgot password?</Link></p>
    </Form>
  );
}

export function RegisterForm() {
  const form = useForm({ resolver: zodResolver(registerSchema), defaultValues: { name: "", email: "", password: "" } });
  const { state, submit } = useSubmit();
  return (
    <Form form={form} state={state} button="Create account" onValid={(v) => submit(() => registerAction(v))}
      fields={[
        { name: "name", label: "Name", type: "text", autoComplete: "name" },
        { name: "email", label: "Email", type: "email", autoComplete: "email" },
        { name: "password", label: "Password", type: "password", autoComplete: "new-password", hint: "At least 10 characters with a letter and a number" },
      ]} />
  );
}

export function ForgotForm() {
  const form = useForm({ resolver: zodResolver(forgotSchema), defaultValues: { email: "" } });
  const { state, submit } = useSubmit();
  return (
    <Form form={form} state={state} button="Send reset link" onValid={(v) => submit(() => forgotPasswordAction(v))}
      fields={[{ name: "email", label: "Email", type: "email", autoComplete: "email" }]} />
  );
}

export function ResetForm({ token }: { token: string }) {
  const form = useForm({ resolver: zodResolver(resetSchema), defaultValues: { token, password: "" } });
  const { state, submit } = useSubmit();
  return (
    <Form form={form} state={state} button="Set new password" onValid={(v) => submit(() => resetPasswordAction(v))}
      fields={[{ name: "password", label: "New password", type: "password", autoComplete: "new-password", hint: "At least 10 characters with a letter and a number" }]} />
  );
}
