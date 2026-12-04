import Link from "next/link";
import { PlatformMark, StatusBadge, SubmissionBadge } from "@/components/badges";
import { Button, EmptyState, Input, LinkButton, PageHeader, Select } from "@/components/ui";
import { APPLICATION_STATUSES, STATUS_LABELS, type AppStatus } from "@/lib/constants";
import { cn, formatDate } from "@/lib/utils";
import type { Prisma } from "@/generated/prisma/client";
import { requireUser } from "@/server/auth/session";
import { db } from "@/server/db";

export const metadata = { title: "My Applications" };

const SIZE = 25;
const COLUMNS = [
  ["title", "Role"], ["company", "Company"], ["platform", "Source"], ["status", "Status"], ["submitted", "Submitted"], ["updated", "Updated"],
] as const;
type Sort = (typeof COLUMNS)[number][0];

export default async function Applications({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser();
  const query = await searchParams;
  const status = APPLICATION_STATUSES.find((s) => s === query.status);
  const q = query.q?.trim().slice(0, 100) ?? "";
  const sort: Sort = COLUMNS.find(([k]) => k === query.sort)?.[0] ?? "updated";
  const dir = query.dir === "asc" ? "asc" : query.dir === "desc" ? "desc" : sort === "updated" || sort === "submitted" ? "desc" : "asc";
  const page = Math.max(1, Math.floor(Number(query.page)) || 1);

  const where: Prisma.ApplicationWhereInput = {
    userId: user.id,
    ...(status ? { status } : {}),
    ...(q ? { job: { OR: [{ title: { contains: q } }, { company: { contains: q } }] } } : {}),
  };
  const orderBy: Prisma.ApplicationOrderByWithRelationInput =
    sort === "title" || sort === "company" ? { job: { [sort]: dir } }
    : sort === "submitted" ? { submittedAt: dir }
    : sort === "updated" ? { updatedAt: dir }
    : { [sort]: dir };
  const [apps, total, counts] = await Promise.all([
    db.application.findMany({ where, include: { job: true }, orderBy: [orderBy, { id: "asc" }], skip: (page - 1) * SIZE, take: SIZE }),
    db.application.count({ where }),
    db.application.groupBy({ by: ["status"], where: { userId: user.id }, _count: true }),
  ]);
  const count = new Map(counts.map((c) => [c.status as AppStatus, c._count]));
  const href = (changes: Record<string, string | undefined>) => {
    const next = new URLSearchParams(Object.entries({ status, q, sort, dir, ...changes }).filter((e): e is [string, string] => !!e[1]));
    return `/applications?${next}`;
  };
  const chip = (active: boolean) => cn("rounded-full border px-3 py-1 text-xs font-medium whitespace-nowrap", active ? "border-brand bg-brand-soft text-brand-text" : "bg-surface text-muted hover:text-fg");

  return (
    <>
      <PageHeader title="My Applications" description="Every application in one place, with its real delivery state." />
      <div className="mb-3 flex gap-2 overflow-x-auto pb-1">
        <Link href={href({ status: undefined, page: undefined })} className={chip(!status)}>All {counts.reduce((n, c) => n + c._count, 0)}</Link>
        {APPLICATION_STATUSES.filter((s) => s !== "DISCOVERED").map((s) => (
          <Link key={s} href={href({ status: s, page: undefined })} className={chip(status === s)}>{STATUS_LABELS[s]} {count.get(s) ?? 0}</Link>
        ))}
      </div>
      <form action="/applications" className="mb-3 flex flex-wrap gap-2" key={`${q}${status}${sort}`}>
        <Input name="q" defaultValue={q} placeholder="Search role or company" aria-label="Search applications" className="max-w-xs" />
        <Select name="status" defaultValue={status ?? ""} aria-label="Status" className="w-auto">
          <option value="">All statuses</option>
          {APPLICATION_STATUSES.filter((s) => s !== "DISCOVERED").map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
        </Select>
        <input type="hidden" name="sort" value={sort} />
        <input type="hidden" name="dir" value={dir} />
        <Button type="submit">Search</Button>
      </form>

      {apps.length ? (
        <div className="overflow-x-auto rounded-xl border bg-surface">
          <table className="w-full min-w-[760px] text-left">
            <thead className="bg-surface-2 text-xs text-muted">
              <tr>
                {COLUMNS.map(([key, label]) => (
                  <th key={key} className="px-4 py-2.5 font-medium" aria-sort={sort === key ? (dir === "asc" ? "ascending" : "descending") : undefined}>
                    <Link href={href({ sort: key, dir: sort === key && dir === "asc" ? "desc" : "asc", page: undefined })} className="hover:text-fg">
                      {label} {sort === key && (dir === "asc" ? "↑" : "↓")}
                    </Link>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y">
              {apps.map((a) => (
                <tr key={a.id} className="hover:bg-surface-2/60">
                  <td className="px-4 py-3"><Link href={`/applications/${a.id}`} className="font-medium hover:text-brand-text">{a.job.title}</Link></td>
                  <td className="px-4 py-3">{a.job.company}</td>
                  <td className="px-4 py-3"><PlatformMark platform={a.platform} showName /></td>
                  <td className="px-4 py-3"><span className="flex flex-wrap gap-1"><StatusBadge status={a.status} /><SubmissionBadge state={a.submissionState} approved={!!a.approvedAt} /></span></td>
                  <td className="px-4 py-3 text-muted">{formatDate(a.submittedAt)}</td>
                  <td className="px-4 py-3 text-muted">{formatDate(a.updatedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState title={q || status ? "Nothing matches" : "No applications yet"} action={<LinkButton href="/jobs" variant="primary">Find jobs</LinkButton>}>
          Shortlist a job or choose Apply now to start tracking it.
        </EmptyState>
      )}
      {total > SIZE && (
        <nav aria-label="Pages" className="mt-4 flex items-center justify-between">
          {page > 1 ? <LinkButton href={href({ page: String(page - 1) })}>Previous</LinkButton> : <span />}
          <span className="text-muted">Page {page} of {Math.ceil(total / SIZE)}</span>
          {page * SIZE < total ? <LinkButton href={href({ page: String(page + 1) })}>Next</LinkButton> : <span />}
        </nav>
      )}
    </>
  );
}
