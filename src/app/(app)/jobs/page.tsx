import { RefreshCw } from "lucide-react";
import { syncPlatformAction } from "@/app/actions/account";
import { PlatformMark } from "@/components/badges";
import { ActionButton } from "@/components/client";
import { JobList } from "@/components/job-list";
import { ResumeSearch } from "@/components/resume-search";
import { Button, Card, EmptyState, Field, Input, LinkButton, Notice, PageHeader, Select } from "@/components/ui";
import { EMPLOYMENT_LABELS, EMPLOYMENT_TYPES, WORK_MODE_LABELS, WORK_MODES } from "@/lib/constants";
import { getPlatform, MANUAL_PLATFORM, PLATFORMS } from "@/lib/platforms";
import { requireUser } from "@/server/auth/session";
import { FETCHERS } from "@/server/connectors";
import { db } from "@/server/db";
import { parseSearch, searchJobs } from "@/server/jobs/search";
import { toJobCard } from "@/server/jobs/view";
import { buildCandidate } from "@/server/matching/service";

export const metadata = { title: "Find Jobs" };

type Params = Record<string, string | string[] | undefined>;

export default async function FindJobs({ searchParams }: { searchParams: Promise<Params> }) {
  const user = await requireUser();
  const params = parseSearch(await searchParams);
  const [result, connections, candidate] = await Promise.all([
    searchJobs(user.id, params),
    db.connectedPlatform.findMany({ where: { userId: user.id, status: "CONNECTED" } }),
    buildCandidate(user.id),
  ]);
  const syncable = connections.filter((c) => FETCHERS[c.platform]);
  const href = (changes: Record<string, string | number>) => {
    const query = new URLSearchParams(
      Object.entries({ ...params, ...changes }).filter(([, v]) => v !== undefined && v !== "").map(([k, v]) => [k, String(v)]),
    );
    return `/jobs?${query}`;
  };
  const filtered = Object.entries(params).some(([k, v]) => v !== undefined && !["view", "sort", "dir", "page"].includes(k));
  const text = (name: "q" | "skills" | "company" | "location" | "qualification", label: string, placeholder = "") => (
    <Field label={label}><Input name={name} defaultValue={params[name] ?? ""} placeholder={placeholder} /></Field>
  );

  return (
    <>
      <PageHeader
        title="Find Jobs"
        description={`${result.total} job${result.total === 1 ? "" : "s"} from your sources, duplicates merged.`}
        actions={<><LinkButton href="/jobs/import">Import a job</LinkButton><LinkButton href="/platforms" variant="primary">Manage sources</LinkButton></>}
      />

      {candidate.config.useResumeForSearch && (
        candidate.resumeVersionId
          ? <ResumeSearch versionId={candidate.resumeVersionId} />
          : <Notice className="mb-4">Upload a resume to search automatically, anywhere. <LinkButton href="/resumes">Upload resume</LinkButton></Notice>
      )}

      {syncable.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted">Sync now:</span>
          {syncable.map((c) => (
            <ActionButton key={c.id} action={syncPlatformAction.bind(null, c.platform)}>
              <RefreshCw /> {getPlatform(c.platform).name}
            </ActionButton>
          ))}
        </div>
      )}

      <Card className="mb-4">
        <details open={filtered || !candidate.config.useResumeForSearch || undefined}>
          <summary className="mb-3 text-sm font-medium text-brand-text">Optional search filters</summary>
        <form action="/jobs" key={JSON.stringify(params)}>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {text("q", "Title or keyword", "Data Engineer")}
            {text("skills", "Skills (all required)", "Python, SQL")}
            {text("location", "Location", "Anywhere")}
            {text("company", "Company")}
          </div>
          <details className="mt-3" open={filtered || undefined}>
            <summary className="text-xs font-medium text-brand-text">More filters</summary>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="Your experience (years)"><Input name="experience" type="number" min="0" step="0.5" defaultValue={params.experience} /></Field>
              <Field label="Minimum salary (annual)" hint="Hides jobs without a salary"><Input name="salaryMin" type="number" min="0" step="10000" defaultValue={params.salaryMin} /></Field>
              <Field label="Work mode">
                <Select name="workMode" defaultValue={params.workMode ?? ""}>
                  <option value="">Any</option>
                  {WORK_MODES.map((m) => <option key={m} value={m}>{WORK_MODE_LABELS[m]}</option>)}
                </Select>
              </Field>
              <Field label="Employment type">
                <Select name="employmentType" defaultValue={params.employmentType ?? ""}>
                  <option value="">Any</option>
                  {EMPLOYMENT_TYPES.map((m) => <option key={m} value={m}>{EMPLOYMENT_LABELS[m]}</option>)}
                </Select>
              </Field>
              <Field label="Date posted">
                <Select name="days" defaultValue={params.days ?? ""}>
                  <option value="">Any time</option>
                  {[1, 3, 7, 14, 30].map((d) => <option key={d} value={d}>Last {d} day{d > 1 ? "s" : ""}</option>)}
                </Select>
              </Field>
              <Field label="Source platform">
                <Select name="platform" defaultValue={params.platform ?? ""}>
                  <option value="">All</option>
                  {[...PLATFORMS, MANUAL_PLATFORM].map((p) => <option key={p.key} value={p.key}>{p.name}</option>)}
                </Select>
              </Field>
              {text("qualification", "Qualification", "B.Tech")}
              <Field label="Minimum match score"><Input name="minScore" type="number" min="0" max="100" defaultValue={params.minScore} /></Field>
            </div>
          </details>
          <div className="mt-3 flex flex-wrap items-end gap-2">
            <Field label="Show">
              <Select name="view" defaultValue={params.view}>
                <option value="all">Active jobs</option>
                <option value="saved">Saved for later</option>
                <option value="ignored">Ignored</option>
              </Select>
            </Field>
            <Field label="Sort by">
              <Select name="sort" defaultValue={params.sort}>
                <option value="score">Best match</option>
                <option value="posted">Newest</option>
                <option value="salary">Highest salary</option>
                <option value="company">Company A–Z</option>
                <option value="title">Title A–Z</option>
              </Select>
            </Field>
            <Button type="submit" variant="primary">Search</Button>
            <LinkButton href="/jobs" variant="ghost">Reset</LinkButton>
          </div>
        </form>
        </details>
      </Card>

      {result.items.length ? (
        <JobList jobs={result.items.map(toJobCard)} />
      ) : (
        <EmptyState
          title={filtered || params.view !== "all" ? "No jobs match these filters" : "No jobs yet"}
          action={<><LinkButton href="/platforms" variant="primary">Connect a source</LinkButton><LinkButton href="/jobs/import">Import a job</LinkButton></>}
        >
          {filtered ? "Try removing a filter." : candidate.config.useResumeForSearch
            ? "JobPilot searches from your resume automatically. Remotive provides remote listings by default; connect additional sources for more jobs."
            : "Connect a job source and sync, or import a job you found."}
        </EmptyState>
      )}

      {result.pages > 1 && (
        <nav aria-label="Pages" className="mt-4 flex items-center justify-between">
          {params.page > 1 ? <LinkButton href={href({ page: params.page - 1 })}>Previous</LinkButton> : <span />}
          <span className="text-muted">Page {params.page} of {result.pages}</span>
          {params.page < result.pages ? <LinkButton href={href({ page: params.page + 1 })}>Next</LinkButton> : <span />}
        </nav>
      )}

      <p className="mt-6 flex flex-wrap items-center gap-2 text-xs text-muted">
        Sources:
        {connections.length ? connections.map((c) => <PlatformMark key={c.id} platform={c.platform} showName />) : "none connected"}
      </p>
    </>
  );
}
