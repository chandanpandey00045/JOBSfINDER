import { STATUS_LABELS, SUBMISSION_LABELS, type AppStatus } from "@/lib/constants";
import { getPlatform } from "@/lib/platforms";
import { cn } from "@/lib/utils";
import { Badge, type Tone } from "./ui";

const STATUS_TONE: Record<AppStatus, Tone> = {
  DISCOVERED: "neutral", SHORTLISTED: "violet", READY_TO_APPLY: "brand", APPLIED: "blue", APPLICATION_FAILED: "red",
  ASSESSMENT_PENDING: "amber", INTERVIEW_SCHEDULED: "amber", REJECTED: "neutral", OFFER_RECEIVED: "green",
};

export const StatusBadge = ({ status }: { status: AppStatus }) => <Badge tone={STATUS_TONE[status]}>{STATUS_LABELS[status]}</Badge>;

/** Delivery detail, shown only when it says something the status does not. */
export function SubmissionBadge({ state, approved }: { state: keyof typeof SUBMISSION_LABELS; approved?: boolean }) {
  if (state === "NOT_STARTED") return approved ? <Badge tone="green">Approved</Badge> : null;
  if (state === "CONFIRMED" || state === "FAILED") return null;
  return <Badge tone={state === "UNKNOWN" ? "red" : "amber"}>{SUBMISSION_LABELS[state]}</Badge>;
}

export function PlatformMark({ platform, showName }: { platform: string; showName?: boolean }) {
  const info = getPlatform(platform);
  return (
    <span className="inline-flex items-center gap-1.5" title={info.name}>
      <span aria-hidden className="grid size-5 shrink-0 place-items-center rounded text-[10px] font-bold text-white" style={{ background: info.color }}>
        {info.mark}
      </span>
      <span className={showName ? "text-xs" : "sr-only"}>{info.name}</span>
    </span>
  );
}

export function CompanyLogo({ name, url, className }: { name: string; url?: string | null; className?: string }) {
  const initials = name.split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  const base = cn("grid size-10 shrink-0 place-items-center overflow-hidden rounded-lg border bg-surface-2 text-xs font-semibold text-muted", className);
  // Remote logos come from the job source; initials are the fallback when none is given.
  return url ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={url} alt="" referrerPolicy="no-referrer" loading="lazy" className={cn(base, "bg-white object-contain p-1")} />
  ) : (
    <span aria-hidden className={base}>{initials || "?"}</span>
  );
}

export function ScoreBadge({ score, scored = true, size = "md" }: { score: number; scored?: boolean; size?: "md" | "lg" }) {
  const color = !scored ? "var(--muted)" : score >= 75 ? "#0aac23" : score >= 55 ? "#d28e05" : "var(--muted)";
  return (
    <span
      role="img"
      aria-label={scored ? `Match score ${score} out of 100` : "Not scored yet"}
      title={scored ? `Match score ${score}/100` : "Not scored yet"}
      className={cn("grid shrink-0 place-items-center rounded-full font-semibold", size === "lg" ? "size-20 text-xl" : "size-11 text-xs")}
      style={{ background: `radial-gradient(closest-side, var(--surface) 78%, transparent 80% 100%), conic-gradient(${color} ${scored ? score : 0}%, var(--surface-2) 0)` }}
    >
      {scored ? score : "–"}
    </span>
  );
}
