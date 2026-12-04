import { ExternalLink, RefreshCw, Unplug } from "lucide-react";
import { disconnectPlatformAction, syncPlatformAction } from "@/app/actions/account";
import { PlatformMark } from "@/components/badges";
import { ActionButton } from "@/components/client";
import { PlatformForm } from "@/components/forms/platform-form";
import { Badge, buttonClass, Card, LinkButton, PageHeader, type Tone } from "@/components/ui";
import { PLATFORMS, type PlatformInfo } from "@/lib/platforms";
import { timeAgo } from "@/lib/utils";
import { requireUser } from "@/server/auth/session";
import { db } from "@/server/db";
import { searchTerms } from "@/server/platforms";

export const metadata = { title: "Connected Platforms" };

const HEALTH: Record<string, Tone> = { HEALTHY: "green", DEGRADED: "amber", ERROR: "red", UNKNOWN: "neutral" };
const GROUPS = [
  ["Automatic discovery", "Official or public APIs. These sync on demand and on your schedule.", ["api", "careers"]],
  ["Assisted platforms", "No API is available to job seekers. Search there, import here, apply with assistance.", ["assisted"]],
] as const;

export default async function Platforms() {
  const user = await requireUser();
  const [connections, sources, terms] = await Promise.all([
    db.connectedPlatform.findMany({ where: { userId: user.id } }),
    db.jobSource.groupBy({ by: ["platform"], where: { job: { matches: { some: { userId: user.id } } }, ownerKey: { in: ["public", user.id] } }, _count: true }),
    searchTerms(user.id),
  ]);
  const counts = new Map(sources.map((s) => [s.platform, s._count]));
  const title = terms.titles[0] ?? "";
  const location = terms.locations.find((l) => !/remote/i.test(l)) ?? "";

  const card = (p: PlatformInfo) => {
    const c = connections.find((x) => x.platform === p.key);
    const connected = c?.status === "CONNECTED";
    const automatic = p.category !== "assisted";
    return (
      <li key={p.key}>
        <Card className="flex h-full flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 font-semibold"><PlatformMark platform={p.key} />{p.name}</h3>
            <Badge tone={connected ? "green" : "neutral"}>{connected ? "Connected" : "Not connected"}</Badge>
          </div>
          <p className="text-xs text-muted">
            {p.access} {p.docsUrl && <a href={p.docsUrl} target="_blank" rel="noopener noreferrer" className="text-brand-text underline">API documentation</a>}
          </p>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
            {connected && c.accountLabel && <><dt className="text-muted">Account</dt><dd className="truncate" title={c.accountLabel}>{c.accountLabel}</dd></>}
            <dt className="text-muted">Jobs</dt><dd>{counts.get(p.key) ?? 0}</dd>
            {connected && (
              <>
                <dt className="text-muted">Health</dt>
                <dd>{automatic ? <Badge tone={HEALTH[c.health]}>{c.health.toLowerCase()}</Badge> : "Assisted"}</dd>
                {automatic && <><dt className="text-muted">Last sync</dt><dd>{timeAgo(c.lastSyncedAt)}</dd></>}
                {automatic && c.lastSyncSummary && <><dt className="text-muted">Result</dt><dd>{c.lastSyncSummary}</dd></>}
                {automatic && c.health !== "HEALTHY" && c.healthMessage && <><dt className="text-muted">Detail</dt><dd className="break-words">{c.healthMessage}</dd></>}
              </>
            )}
          </dl>
          <div className="mt-auto flex flex-wrap gap-1.5">
            {connected && automatic && <ActionButton variant="primary" action={syncPlatformAction.bind(null, p.key)}><RefreshCw /> Sync now</ActionButton>}
            {p.searchUrl && (
              <a href={p.searchUrl({ title, location })} target="_blank" rel="noopener noreferrer" className={buttonClass("secondary", "sm")}>
                <ExternalLink /> Search {title || "jobs"}
              </a>
            )}
            {p.category === "assisted" && <LinkButton href="/jobs/import" size="sm">Import a job</LinkButton>}
            {connected && <ActionButton variant="ghost" confirm={`Disconnect ${p.name}? Stored settings and keys are deleted; imported jobs remain.`} action={disconnectPlatformAction.bind(null, p.key)}><Unplug /> Disconnect</ActionButton>}
          </div>
          <details>
            <summary className="text-xs font-medium text-brand-text">{connected ? "Settings" : "Connect"}</summary>
            <div className="mt-3">
              <PlatformForm
                key={`${c?.updatedAt.getTime() ?? 0}`}
                platform={p.key}
                fields={p.fields}
                values={connected ? ((c.config ?? {}) as Record<string, string>) : {}}
                hasSecrets={connected && !!c.secretCipher}
                connected={connected}
              />
            </div>
          </details>
        </Card>
      </li>
    );
  };

  return (
    <>
      <PageHeader title="Connected Platforms" description="JobPilot never asks for your passwords. API keys are encrypted and never shown again." />
      {GROUPS.map(([name, description, categories]) => (
        <section key={name} className="mb-8">
          <h2 className="font-semibold">{name}</h2>
          <p className="mb-3 text-xs text-muted">{description}</p>
          <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {PLATFORMS.filter((p) => (categories as readonly string[]).includes(p.category)).map(card)}
          </ul>
        </section>
      ))}
    </>
  );
}
