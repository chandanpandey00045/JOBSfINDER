"use client";

import { useState } from "react";
import { connectPlatformAction } from "@/app/actions/account";
import type { PlatformField } from "@/lib/platforms";
import { Spinner, useAction } from "../client";
import { Button, Field, Input, Textarea } from "../ui";

export function PlatformForm({
  platform, fields, values, hasSecrets, connected,
}: {
  platform: string;
  fields: PlatformField[];
  values: Record<string, string>;
  hasSecrets: boolean;
  connected: boolean;
}) {
  const [form, setForm] = useState<Record<string, string>>(values);
  const [pending, run] = useAction();
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => connectPlatformAction(platform, form), () => setForm((f) => Object.fromEntries(Object.entries(f).filter(([k]) => !fields.find((x) => x.key === k)?.secret))));
      }}
    >
      {fields.map((field) => {
        const props = {
          value: form[field.key] ?? "",
          required: field.required && !(field.secret && hasSecrets),
          placeholder: field.secret && hasSecrets ? "Saved. Leave blank to keep it." : field.placeholder,
          onChange: (e: { target: { value: string } }) => setForm({ ...form, [field.key]: e.target.value }),
        };
        return (
          <Field key={field.key} label={field.label} hint={field.help}>
            {field.key === "urls" ? <Textarea rows={3} {...props} /> : <Input type={field.secret ? "password" : "text"} autoComplete="off" {...props} />}
          </Field>
        );
      })}
      <Button type="submit" variant="primary" size="sm" disabled={pending}>
        {pending && <Spinner />} {connected ? "Save changes" : "Connect"}
      </Button>
    </form>
  );
}
