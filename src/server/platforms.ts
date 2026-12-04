/** Connecting, disconnecting and synchronising job sources. */
import { getPlatform, PLATFORMS, platformForUrl } from "@/lib/platforms";
import type { ImportJobInput } from "@/lib/schemas";
import { audit } from "./audit";
import { FETCHERS } from "./connectors";
import { decryptJson, encryptJson, sha256 } from "./crypto";
import { db } from "./db";
import { AppError } from "./errors";
import { ingestJob, normalizeRaw } from "./jobs/ingest";
import { canonicalUrl } from "./jobs/normalize";
import { isRelevant } from "./matching/engine";
import { buildCandidate, scoreMatches } from "./matching/service";

const MAX_PER_SYNC = 400;

function platformInfo(key: string) {
  const info = PLATFORMS.find((p) => p.key === key);
  if (!info) throw new AppError("Unknown platform.");
  return info;
}

export async function connectPlatform(userId: string, key: string, values: Record<string, string>) {
  const info = platformInfo(key);
  const existing = await db.connectedPlatform.findUnique({ where: { userId_platform: { userId, platform: key } } });
  const previous = existing?.secretCipher ? decryptJson<Record<string, string>>(existing.secretCipher) : {};
  const config: Record<string, string> = {};
  const secrets: Record<string, string> = {};
  for (const field of info.fields) {
    // A blank secret keeps the stored one, which is never sent back to the browser.
    const value = (values[field.key] ?? "").trim().slice(0, 2000) || (field.secret ? (previous[field.key] ?? "") : "");
    if (field.required && !value) throw new AppError(`${field.label} is required.`);
    if (!value) continue;
    (field.secret ? secrets : config)[field.key] = value;
  }
  if (info.category === "assisted" && /password|passwd/i.test(config.accountLabel ?? "")) {
    throw new AppError("Do not enter passwords. JobPilot never needs them.");
  }
  const data = {
    status: "CONNECTED" as const,
    accountLabel: config.accountLabel ?? config.boards?.slice(0, 480) ?? config.urls?.slice(0, 480) ?? null,
    config,
    secretCipher: Object.keys(secrets).length ? encryptJson(secrets) : null,
    health: "UNKNOWN" as const,
    healthMessage: FETCHERS[key] ? "Not synced yet." : "Assisted: no automatic sync.",
    lastSyncedAt: null,
    lastSyncSummary: null,
  };
  await db.connectedPlatform.upsert({
    where: { userId_platform: { userId, platform: key } },
    create: { userId, platform: key, ...data },
    update: data,
  });
  await audit("platform.connect", { userId, entity: "ConnectedPlatform", entityId: key });
}

export async function disconnectPlatform(userId: string, key: string) {
  await db.connectedPlatform.updateMany({
    where: { userId, platform: key },
    data: { status: "DISCONNECTED", config: {}, secretCipher: null, accountLabel: null, health: "UNKNOWN", healthMessage: null },
  });
  await audit("platform.disconnect", { userId, entity: "ConnectedPlatform", entityId: key });
}

export async function syncPlatform(userId: string, key: string) {
  const info = platformInfo(key);
  const fetcher = FETCHERS[key];
  if (!fetcher) throw new AppError(`${info.name} cannot be synced automatically. Import jobs from it instead.`);
  const connection = await db.connectedPlatform.findUnique({ where: { userId_platform: { userId, platform: key } } });
  if (!connection || connection.status !== "CONNECTED") throw new AppError(`Connect ${info.name} first.`);

  // Claiming the timestamp enforces the minimum interval even across concurrent requests.
  const cutoff = new Date(Date.now() - info.minSyncMinutes * 60_000);
  const claimed = await db.connectedPlatform.updateMany({
    where: { id: connection.id, OR: [{ lastSyncedAt: null }, { lastSyncedAt: { lt: cutoff } }] },
    data: { lastSyncedAt: new Date() },
  });
  if (!claimed.count) {
    const wait = Math.ceil((connection.lastSyncedAt!.getTime() + info.minSyncMinutes * 60_000 - Date.now()) / 60_000);
    return { skipped: true as const, message: `${info.name} was synced recently. Next sync allowed in ${wait} min.` };
  }

  try {
    const { candidate, config } = await buildCandidate(userId);
    const result = await fetcher({
      config: (connection.config ?? {}) as Record<string, string>,
      secrets: connection.secretCipher ? decryptJson(connection.secretCipher) : {},
      query: { titles: candidate.titles, locations: candidate.locations },
    });
    let jobs = result.jobs;
    if (result.needsFilter) {
      jobs = jobs.filter((raw) => {
        const item = normalizeRaw(raw);
        return item && isRelevant(candidate, { title: item.data.title, skills: item.skills }, config.useResumeForSearch);
      });
    }
    jobs = jobs.slice(0, MAX_PER_SYNC);
    const ids: string[] = [];
    let added = 0;
    let merged = 0;
    let failed = 0;
    for (const raw of jobs) {
      try {
        const stored = await ingestJob(userId, key, raw);
        if (!stored) continue;
        ids.push(stored.jobId);
        if (stored.newToUser) added++;
        if (stored.outcome === "merged") merged++;
      } catch (error) {
        failed++;
        console.error(`Could not store a ${key} job`, error);
      }
    }
    if (ids.length) await scoreMatches(userId, ids);
    const summary = `${result.jobs.length} fetched, ${jobs.length} relevant, ${added} new, ${merged} duplicates merged${failed ? `, ${failed} failed` : ""}.`;
    const problems = result.warnings.concat(failed ? [`${failed} jobs could not be saved.`] : []);
    await db.connectedPlatform.update({
      where: { id: connection.id },
      data: { health: problems.length ? "DEGRADED" : "HEALTHY", healthMessage: problems.join(" ").slice(0, 990) || "Working.", lastSyncSummary: summary },
    });
    return { skipped: false as const, message: summary, added, jobIds: ids };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Sync failed.";
    await db.connectedPlatform.update({
      where: { id: connection.id },
      // A failed attempt may be retried after five minutes.
      data: {
        health: "ERROR",
        healthMessage: message.slice(0, 990),
        lastSyncedAt: new Date(Date.now() - Math.max(0, info.minSyncMinutes - 5) * 60_000),
      },
    });
    throw new AppError(message);
  }
}

/** A job the user found themselves, on any platform. Visible only to them. */
export async function importJob(userId: string, input: ImportJobInput) {
  const platform = platformForUrl(input.url);
  const stored = await ingestJob(
    userId,
    platform,
    {
      externalId: sha256(canonicalUrl(input.url)),
      title: input.title,
      company: input.company,
      url: input.url,
      location: input.location || null,
      description: input.description,
      workMode: input.workMode,
      employmentType: input.employmentType,
      salaryText: input.salaryText || null,
      applyEmail: input.applyEmail || null,
      deadlineAt: input.deadline || null,
      postedAt: null,
    },
    { isPrivate: true },
  );
  if (!stored) throw new AppError("The job could not be saved. Check the URL, title and company.");
  await scoreMatches(userId, [stored.jobId]);
  await audit("job.import", { userId, entity: "Job", entityId: stored.jobId, metadata: { platform } });
  return { ...stored, platformName: getPlatform(platform).name };
}

export async function searchTerms(userId: string) {
  const { candidate } = await buildCandidate(userId);
  return {
    titles: candidate.titles,
    locations: candidate.locations,
  };
}

/** Discovery only: this path never prepares, approves or submits an application. */
export async function discoverJobs(userId: string) {
  const platforms = await db.connectedPlatform.findMany({ where: { userId, status: "CONNECTED" } });
  let added = 0;
  const errors: string[] = [];
  for (const platform of platforms.filter((p) => FETCHERS[p.platform])) {
    try {
      const result = await syncPlatform(userId, platform.platform);
      if (!result.skipped) added += result.added;
    } catch (error) {
      errors.push(`${platform.platform}: ${error instanceof Error ? error.message : "failed"}`);
    }
  }
  await scoreMatches(userId);
  return { added, errors };
}

export async function discoverFromResume(userId: string) {
  const { config, resumeVersionId, candidate } = await buildCandidate(userId);
  if (!config.useResumeForSearch) throw new AppError("Enable resume-based search in Automation & Scheduler.");
  if (!resumeVersionId) throw new AppError("Upload a resume first so JobPilot can search from it.");
  if (!candidate.skills.length && !candidate.titles.length) {
    throw new AppError("No roles or skills were found in your resume. Check its extracted details or upload a text-based resume.");
  }
  const connections = await db.connectedPlatform.findMany({ where: { userId } });
  if (!connections.some((c) => c.status === "CONNECTED" && FETCHERS[c.platform])) {
    if (connections.some((c) => c.platform === "remotive")) {
      throw new AppError("Connect a job source to search. Your disconnected sources will not be reconnected automatically.");
    }
    await connectPlatform(userId, "remotive", {});
  }
  const { added, errors } = await discoverJobs(userId);
  if (errors.length) throw new AppError(`${added} new jobs. Some sources failed: ${errors.join("; ")}`);
  const total = await db.jobMatch.count({ where: { userId, ignoredAt: null } });
  return total
    ? `${total} jobs available, ${added} new. Ranked using your resume; location: anywhere.`
    : "No matching jobs were returned by your connected sources. Add another source for broader coverage. Sources are refreshed at their permitted intervals.";
}
