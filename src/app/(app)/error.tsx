"use client";

import { Button, EmptyState } from "@/components/ui";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <EmptyState title="Something went wrong" action={<Button variant="primary" onClick={reset}>Try again</Button>}>
      The page could not be loaded. If this keeps happening, check that the database is running.
    </EmptyState>
  );
}
