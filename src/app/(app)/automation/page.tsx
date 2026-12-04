import { Play } from "lucide-react";
import { runDiscoveryNowAction } from "@/app/actions/account";
import { ActionButton } from "@/components/client";
import { AutomationForm } from "@/components/forms/automation-form";
import { Badge, Card, CardTitle, Notice, PageHeader, type Tone } from "@/components/ui";
import { asStringArray, formatDate, timeAgo } from "@/lib/utils";
import { requireUser } from "@/server/auth/session";
import { db } from "@/server/db";
import { mailConfigured } from "@/server/mail";
import { getAutomation } from "@/server/matching/service";

export const metadata = { title: "Automation & Scheduler" };

const TONE: Record<string, Tone> = { SUCCEEDED: "green", FAILED: "red", RUNNING: "blue", PENDING: "amber", CANCELLED: "neutral" };
const NAMES: Record<string, string> = {
  DAILY_DISCOVERY: "Daily discovery", SYNC_PLATFORM: "Platform sync", MATCH_JOBS: "Match scoring", SEND_APPLICATION: "Send application", SEND_EMAIL: "Notification email", REMINDERS: "Reminders",
};

export default async function Automation() {
  const user = await requireUser();
  const config = await getAutomation(user.id);
  const [resumes, tasks] = await Promise.all([
    db.resume.findMany({ where: { userId: user.id, archivedAt: null }, select: { id: true, title: true } }),
    db.scheduledTask.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 15 }),
  ]);
  const overdue = config.discoveryEnabled && config.nextRunAt && config.nextRunAt.getTime() < Date.now() - 15 * 60_000;
  return (
    <>
      <PageHeader title="Automation & Scheduler" description="Control job discovery, draft preparation and optional email-only automatic applications."
        actions={<ActionButton size="md" variant="primary" action={runDiscoveryNowAction}><Play /> Run discovery now</ActionButton>} />
      {overdue && <Notice tone="amber" className="mb-4">A scheduled run is overdue. On Vercel, make sure the configured Cron Job can reach <code>/api/cron/tick</code>.</Notice>}
      {!mailConfigured() && <Notice className="mb-4">Email is not configured on this server, so notifications appear only in the app.</Notice>}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <AutomationForm
            key={config.updatedAt.getTime()}
            resumes={resumes}
            values={{
              discoveryEnabled: config.discoveryEnabled, autoPrepare: config.autoPrepare,
              autoSubmitEmailApplications: config.autoSubmitEmailApplications, emailNotifications: config.emailNotifications,
              useResumeForSearch: config.useResumeForSearch,
              preferredTitles: asStringArray(config.preferredTitles).join("\n"), preferredLocations: asStringArray(config.preferredLocations).join(", "),
              workModes: asStringArray(config.workModes) as ("REMOTE" | "HYBRID" | "ONSITE")[],
              expectedSalaryMin: config.expectedSalaryMin?.toString() ?? "", experienceYears: config.experienceYears?.toString() ?? "",
              minMatchScore: config.minMatchScore, dailyApplyLimit: config.dailyApplyLimit, preferredResumeId: config.preferredResumeId ?? "",
              runHour: config.runHour, timezone: config.timezone,
            }}
          />
        </div>
        <div className="space-y-4">
          <Card>
            <CardTitle>Schedule</CardTitle>
            <dl className="space-y-2">
              <div className="flex justify-between"><dt className="text-muted">Last run</dt><dd>{timeAgo(config.lastRunAt)}</dd></div>
              <div className="flex justify-between"><dt className="text-muted">Next run</dt><dd>{config.discoveryEnabled ? formatDate(config.nextRunAt, true) : "Off"}</dd></div>
            </dl>
          </Card>
          <Card>
            <CardTitle>Recent background tasks</CardTitle>
            {tasks.length ? (
              <ul className="space-y-3">
                {tasks.map((t) => (
                  <li key={t.id} className="text-xs">
                    <div className="flex items-center justify-between gap-2"><span className="font-medium">{NAMES[t.type]}</span><Badge tone={TONE[t.status]}>{t.status.toLowerCase()}</Badge></div>
                    <p className="text-muted break-words">{t.lastError ?? t.result ?? "Waiting"}</p>
                    <p className="text-muted">{timeAgo(t.createdAt)}{t.attempts > 1 && ` · ${t.attempts} attempts`}</p>
                  </li>
                ))}
              </ul>
            ) : <p className="text-muted">Nothing has run yet.</p>}
          </Card>
        </div>
      </div>
    </>
  );
}
