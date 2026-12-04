import { deleteAccountAction, linkGoogleAction, signOutEverywhereAction } from "@/app/actions/auth";
import { ActionButton, ThemePicker, TypedConfirm } from "@/components/client";
import { PasswordForm, ProfileForm } from "@/components/forms/profile-form";
import { Badge, Button, Card, CardTitle, PageHeader } from "@/components/ui";
import { formatDate } from "@/lib/utils";
import { googleEnabled } from "@/auth";
import { aiEnabled, aiModel } from "@/server/ai/client";
import { requireUser } from "@/server/auth/session";
import { db } from "@/server/db";
import { mailConfigured } from "@/server/mail";

export const metadata = { title: "Settings" };

export default async function Settings() {
  const user = await requireUser();
  const [profile, skills, google, logs, queue] = await Promise.all([
    db.userProfile.findUnique({ where: { userId: user.id } }),
    db.userSkill.findMany({ where: { userId: user.id }, orderBy: { createdAt: "asc" } }),
    db.account.count({ where: { userId: user.id, provider: "google" } }),
    db.auditLog.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 15 }),
    user.isAdmin ? db.scheduledTask.groupBy({ by: ["status"], _count: true }) : [],
  ]);
  const s = (v: string | number | null | undefined) => v?.toString() ?? "";
  const system: [string, boolean, string][] = [
    ["Gemini AI", aiEnabled(), aiEnabled() ? aiModel() : "GEMINI_API_KEY not set"],
    ["Email (SMTP)", mailConfigured(), "SMTP_HOST and SMTP_FROM"],
    ["Google sign-in", googleEnabled(), "AUTH_GOOGLE_ID and AUTH_GOOGLE_SECRET"],
    ["File storage", true, process.env.STORAGE_DRIVER === "s3" ? "S3-compatible bucket" : "Local encrypted disk"],
    ["Cron endpoint", !!process.env.CRON_SECRET, "CRON_SECRET"],
  ];

  return (
    <>
      <PageHeader title="Settings" description="Your profile, security and preferences." />
      <div className="space-y-4">
        <Card>
          <CardTitle description="Used to fill application answers after you review them.">Profile</CardTitle>
          <ProfileForm
            key={profile?.updatedAt.getTime()}
            values={{
              name: s(user.name), headline: s(profile?.headline), summary: s(profile?.summary), phone: s(profile?.phone), location: s(profile?.location),
              experienceYears: s(profile?.experienceYears), currentTitle: s(profile?.currentTitle), currentCompany: s(profile?.currentCompany),
              noticePeriodDays: s(profile?.noticePeriodDays), currentSalary: s(profile?.currentSalary), expectedSalary: s(profile?.expectedSalary),
              salaryCurrency: profile?.salaryCurrency ?? "INR", linkedinUrl: s(profile?.linkedinUrl), githubUrl: s(profile?.githubUrl),
              portfolioUrl: s(profile?.portfolioUrl), workAuthorization: s(profile?.workAuthorization), skills: skills.map((k) => k.name).join(", "),
            }}
          />
        </Card>
        <Card><CardTitle>Appearance</CardTitle><ThemePicker /></Card>
        <Card>
          <CardTitle description={`Signed in as ${user.email}`}>Security</CardTitle>
          <div className="space-y-5">
            <PasswordForm hasPassword={user.hasPassword} />
            {googleEnabled() && (
              <div className="flex items-center gap-3">
                {google ? <Badge tone="green">Google linked</Badge> : <form action={linkGoogleAction}><Button type="submit">Link Google account</Button></form>}
              </div>
            )}
            <ActionButton size="md" action={signOutEverywhereAction} confirm="Sign out of every device, including this one?">Sign out everywhere</ActionButton>
          </div>
        </Card>
        {user.isAdmin && (
          <Card>
            <CardTitle description="Visible to administrators. Secrets are configured as server environment variables.">System status</CardTitle>
            <ul className="space-y-2">
              {system.map(([name, ok, detail]) => (
                <li key={name} className="flex items-center gap-3"><span className="w-36">{name}</span><Badge tone={ok ? "green" : "neutral"}>{ok ? "Configured" : "Not configured"}</Badge><span className="text-xs text-muted">{detail}</span></li>
              ))}
              <li className="text-xs text-muted">Task queue: {queue.map((q) => `${q.status.toLowerCase()} ${q._count}`).join(", ") || "empty"}</li>
            </ul>
          </Card>
        )}
        <Card>
          <CardTitle>Recent account activity</CardTitle>
          <ul className="divide-y">
            {logs.map((l) => <li key={l.id} className="flex justify-between gap-3 py-1.5 text-xs"><span>{l.action}</span><span className="text-muted">{formatDate(l.createdAt, true)}</span></li>)}
          </ul>
        </Card>
        <Card className="border-red-300 dark:border-red-900">
          <CardTitle description="Permanently removes your profile, resumes, applications and imported jobs.">Delete account</CardTitle>
          <TypedConfirm expected={user.email} label="Delete my account" action={deleteAccountAction} />
        </Card>
      </div>
    </>
  );
}
