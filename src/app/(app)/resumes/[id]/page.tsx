import { Download } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { StatusBadge } from "@/components/badges";
import { Badge, buttonClass, Card, CardTitle, LinkButton, Notice, PageHeader } from "@/components/ui";
import { formatDate } from "@/lib/utils";
import { requireUser } from "@/server/auth/session";
import { db } from "@/server/db";
import { resumeData } from "@/server/resumes/service";

export const metadata = { title: "Resume" };

export default async function ResumePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ version?: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const resume = await db.resume.findFirst({
    where: { id, userId: user.id, archivedAt: null },
    include: { versions: { orderBy: { createdAt: "asc" }, include: { applications: { include: { job: true } } } } },
  });
  if (!resume) notFound();
  const wanted = (await searchParams).version;
  const version = resume.versions.find((v) => v.id === wanted) ?? resume.versions[0];
  const data = resumeData(version.content);
  const used = resume.versions.flatMap((v) => v.applications.map((a) => ({ ...a, label: v.label })));

  return (
    <>
      <PageHeader title={resume.title} description={resume.fileName} actions={<LinkButton href="/resumes">All resumes</LinkButton>} />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="space-y-4">
          <Card>
            <CardTitle description="Create tailored versions from any job page.">Versions</CardTitle>
            <ul className="space-y-1">
              {resume.versions.map((v) => (
                <li key={v.id}>
                  <Link href={`/resumes/${id}?version=${v.id}`} aria-current={v.id === version.id || undefined}
                    className={`block rounded-lg p-2 ${v.id === version.id ? "bg-brand-soft" : "hover:bg-surface-2"}`}>
                    <span className="font-medium">{v.label}</span>
                    <span className="block text-xs text-muted">{v.kind === "TAILORED" ? "Tailored" : "From your file"} · {v.engine === "local" ? "local engine" : v.engine} · {formatDate(v.createdAt)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
          <Card>
            <CardTitle>Used in applications</CardTitle>
            {used.length ? (
              <ul className="space-y-2">
                {used.map((a) => (
                  <li key={a.id} className="text-xs">
                    <Link href={`/applications/${a.id}`} className="font-medium hover:text-brand-text">{a.job.title} · {a.job.company}</Link>
                    <p className="mt-0.5 flex items-center gap-2 text-muted"><StatusBadge status={a.status} /> {a.label}</p>
                  </li>
                ))}
              </ul>
            ) : <p className="text-muted">Not used yet.</p>}
          </Card>
        </div>

        <Card className="lg:col-span-2">
          <CardTitle
            description="Check this against your file. Correct your profile in Settings if anything was misread."
            action={
              <div className="flex gap-2">
                {(["pdf", "docx"] as const).map((f) => <a key={f} href={`/api/download/version/${version.id}?format=${f}`} className={buttonClass("secondary", "sm")}><Download /> {f.toUpperCase()}</a>)}
              </div>
            }>
            Extracted details
          </CardTitle>
          {version.kind === "TAILORED" && <Notice tone="amber" className="mb-4">Review tailored content before sending it. It reorders and rephrases your own details.</Notice>}
          <div className="space-y-5">
            <div>
              <p className="text-lg font-semibold">{data.fullName ?? "Name not found"}</p>
              <p className="text-muted">{data.headline}</p>
              <p className="text-xs text-muted">{[data.email, data.phone, data.location].filter(Boolean).join(" · ")}</p>
              {data.totalExperienceYears != null && <p className="text-xs text-muted">{data.totalExperienceYears} years of experience</p>}
            </div>
            {data.summary && <section><h3 className="mb-1 font-semibold">Summary</h3><p>{data.summary}</p></section>}
            <section>
              <h3 className="mb-1.5 font-semibold">Skills</h3>
              <div className="flex flex-wrap gap-1.5">{data.skills.map((s) => <Badge key={s} tone="brand">{s}</Badge>)}</div>
            </section>
            <section>
              <h3 className="mb-1.5 font-semibold">Experience</h3>
              {data.experience.length ? data.experience.map((e, i) => (
                <div key={i} className="mb-3">
                  <p className="font-medium">{e.title}{e.company && ` · ${e.company}`}</p>
                  <p className="text-xs text-muted">{[e.start, e.end].filter(Boolean).join(" – ")}</p>
                  <ul className="mt-1 list-disc pl-5">{e.bullets.map((b, n) => <li key={n}>{b}</li>)}</ul>
                </div>
              )) : <p className="text-muted">None found.</p>}
            </section>
            <section>
              <h3 className="mb-1.5 font-semibold">Projects</h3>
              {data.projects.length ? data.projects.map((p, i) => (
                <div key={i} className="mb-2"><p className="font-medium">{p.name}</p><p>{p.description}</p></div>
              )) : <p className="text-muted">None found.</p>}
            </section>
            <section>
              <h3 className="mb-1.5 font-semibold">Education</h3>
              {data.education.length ? data.education.map((e, i) => <p key={i}>{[e.degree, e.institution, e.year].filter(Boolean).join(", ")}</p>) : <p className="text-muted">None found.</p>}
            </section>
            {data.certifications.length > 0 && <section><h3 className="mb-1 font-semibold">Certifications</h3><ul className="list-disc pl-5">{data.certifications.map((c) => <li key={c}>{c}</li>)}</ul></section>}
          </div>
        </Card>
      </div>
    </>
  );
}
