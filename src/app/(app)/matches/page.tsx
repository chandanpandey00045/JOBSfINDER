import { RefreshCw } from "lucide-react";
import { rescoreAllAction } from "@/app/actions/jobs";
import { ActionButton } from "@/components/client";
import { JobList } from "@/components/job-list";
import { Badge, Card, CardTitle, EmptyState, LinkButton, PageHeader } from "@/components/ui";
import { asStringArray } from "@/lib/utils";
import { requireUser } from "@/server/auth/session";
import { db } from "@/server/db";
import { parseSearch, searchJobs } from "@/server/jobs/search";
import { toJobCard } from "@/server/jobs/view";
import { getAutomation } from "@/server/matching/service";

export const metadata = { title: "AI Job Matches" };

export default async function Matches({ searchParams }: { searchParams: Promise<{ page?: string; all?: string }> }) {
  const user = await requireUser();
  const query = await searchParams;
  const config = await getAutomation(user.id);
  const minScore = query.all ? 0 : config.minMatchScore;
  const [result, top] = await Promise.all([
    searchJobs(user.id, parseSearch({ minScore: String(minScore), sort: "score", page: query.page })),
    db.jobMatch.findMany({ where: { userId: user.id, ignoredAt: null, score: { gte: minScore } }, select: { missingSkills: true }, orderBy: { score: "desc" }, take: 200 }),
  ]);
  const gaps = new Map<string, number>();
  for (const match of top) for (const skill of asStringArray(match.missingSkills)) gaps.set(skill, (gaps.get(skill) ?? 0) + 1);
  const common = [...gaps].sort((a, b) => b[1] - a[1]).slice(0, 12);
  const page = Number(query.page) || 1;
  const link = (p: number) => `/matches?page=${p}${query.all ? "&all=1" : ""}`;

  return (
    <>
      <PageHeader
        title="AI Job Matches"
        description={query.all ? "All jobs ranked by compatibility." : `${result.total} jobs scoring ${config.minMatchScore} or higher, ranked by compatibility.`}
        actions={
          <>
            <LinkButton href={query.all ? "/matches" : "/matches?all=1"}>{query.all ? "Matching only" : "Show all"}</LinkButton>
            <ActionButton size="md" variant="primary" action={rescoreAllAction}><RefreshCw /> Re-score all</ActionButton>
          </>
        }
      />
      {common.length > 0 && (
        <Card className="mb-4">
          <CardTitle description="Skills these jobs ask for that are not in your profile. Add only the ones you really have.">Most common skill gaps</CardTitle>
          <div className="flex flex-wrap gap-1.5">{common.map(([skill, count]) => <Badge key={skill} tone="amber">{skill} · {count}</Badge>)}</div>
        </Card>
      )}
      {result.items.length ? (
        <JobList jobs={result.items.map(toJobCard)} explain />
      ) : (
        <EmptyState
          title="No matches yet"
          action={<><LinkButton href="/platforms" variant="primary">Sync a source</LinkButton><LinkButton href="/automation">Adjust preferences</LinkButton></>}
        >
          Upload a resume, set target titles, and sync or import jobs. You can also lower the minimum score.
        </EmptyState>
      )}
      {result.pages > 1 && (
        <nav aria-label="Pages" className="mt-4 flex items-center justify-between">
          {page > 1 ? <LinkButton href={link(page - 1)}>Previous</LinkButton> : <span />}
          <span className="text-muted">Page {page} of {result.pages}</span>
          {page < result.pages ? <LinkButton href={link(page + 1)}>Next</LinkButton> : <span />}
        </nav>
      )}
    </>
  );
}
