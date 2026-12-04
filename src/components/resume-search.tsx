"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { searchFromResumeAction } from "@/app/actions/account";
import { Spinner } from "./client";
import { Button, Notice } from "./ui";

export function ResumeSearch({ versionId }: { versionId: string }) {
  const router = useRouter();
  const started = useRef<string | null>(null);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const search = useCallback(() => {
    setError(null);
    start(async () => {
      try {
        const result = await searchFromResumeAction();
        if (!result.ok) {
          setError(result.error);
          toast.error(result.error);
        } else {
          setMessage(result.message ?? "Search complete.");
          router.refresh();
        }
      } catch (error) {
        console.error("Resume search request failed", error);
        const message = "Job search could not complete. Please try again.";
        setError(message);
        toast.error(message);
      }
    });
  }, [router]);
  useEffect(() => {
    if (started.current === versionId) return;
    started.current = versionId;
    search();
  }, [versionId, search]);

  return (
    <Notice className="mb-4">
      {pending ? <span className="flex items-center gap-2"><Spinner /> Finding jobs from your resume, anywhere...</span>
        : error ? <span>{error} <Button size="sm" onClick={search}>Retry search</Button></span>
        : message ?? "Search uses your resume. Location: anywhere. Filters below are optional."}
    </Notice>
  );
}
