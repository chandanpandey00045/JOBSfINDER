import { Download, Star, Trash2 } from "lucide-react";
import Link from "next/link";
import { defaultResumeAction, deleteResumeAction } from "@/app/actions/account";
import { ActionButton } from "@/components/client";
import { UploadForm } from "@/components/forms/upload-form";
import { Badge, buttonClass, Card, CardTitle, EmptyState, PageHeader } from "@/components/ui";
import { formatDate } from "@/lib/utils";
import { requireUser } from "@/server/auth/session";
import { db } from "@/server/db";

export const metadata = { title: "Resume Manager" };

export default async function Resumes() {
  const user = await requireUser();
  const resumes = await db.resume.findMany({
    where: { userId: user.id, archivedAt: null },
    include: { _count: { select: { versions: true } } },
    orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
  });
  return (
    <>
      <PageHeader title="Resume Manager" description="Files are encrypted at rest. Extracted details fill only empty profile fields." />
      <Card className="mb-4">
        <CardTitle>Upload a resume</CardTitle>
        <UploadForm />
      </Card>
      {resumes.length ? (
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {resumes.map((r) => (
            <li key={r.id}>
              <Card className="h-full">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <Link href={`/resumes/${r.id}`} className="font-semibold hover:text-brand-text">{r.title}</Link>
                    <p className="truncate text-xs text-muted">{r.fileName} · {Math.ceil(r.size / 1024)} KB · {formatDate(r.createdAt)}</p>
                  </div>
                  {r.isDefault && <Badge tone="brand">Default</Badge>}
                </div>
                <p className="mt-2 text-xs text-muted">{r._count.versions} version{r._count.versions === 1 ? "" : "s"} · read by the {r.parseEngine === "local" ? "local parser" : "AI parser"}</p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  <Link href={`/resumes/${r.id}`} className={buttonClass("secondary", "sm")}>Details</Link>
                  <a href={`/api/download/original/${r.id}`} className={buttonClass("secondary", "sm")}><Download /> Original</a>
                  {!r.isDefault && <ActionButton action={defaultResumeAction.bind(null, r.id)}><Star /> Make default</ActionButton>}
                  <ActionButton variant="ghost" confirm="Delete this resume? Copies attached to existing applications are kept in their history." action={deleteResumeAction.bind(null, r.id)}>
                    <Trash2 /> Delete
                  </ActionButton>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      ) : <EmptyState title="No resumes yet">Upload one to extract your skills and score jobs against it.</EmptyState>}
    </>
  );
}
