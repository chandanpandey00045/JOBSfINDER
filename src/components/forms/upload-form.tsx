"use client";

import { Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef } from "react";
import { toast } from "sonner";
import { uploadResumeAction } from "@/app/actions/account";
import { Spinner, useAction } from "../client";
import { Button, Field, Input } from "../ui";

export function UploadForm() {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [pending, run] = useAction();
  return (
    <form
      ref={form}
      className="flex flex-wrap items-end gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const file = data.get("file") as File;
        // Checked here too: oversized bodies are rejected before reaching the action.
        if (file.size > 4 * 1024 * 1024) return void toast.error("Resumes must be 4 MB or smaller.");
        run(() => uploadResumeAction(data), (result) => {
          form.current?.reset();
          if (result) router.push(`/resumes/${result.id}`);
        });
      }}
    >
      <Field label="PDF or DOCX, up to 4 MB" className="min-w-64 flex-1">
        <Input type="file" name="file" required accept=".pdf,.docx" className="py-1.5" />
      </Field>
      <Field label="Name for this resume (optional)" className="min-w-52 flex-1">
        <Input name="title" maxLength={150} placeholder="Data Engineer resume" />
      </Field>
      <Button type="submit" variant="primary" disabled={pending}>{pending ? <Spinner /> : <Upload />} Upload</Button>
    </form>
  );
}
