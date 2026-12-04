import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatDate(value: Date | string | null | undefined, withTime = false) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
    timeZone: "Asia/Kolkata",
  }).format(new Date(value));
}

export function timeAgo(value: Date | string | null | undefined) {
  if (!value) return "Never";
  const seconds = Math.round((Date.now() - new Date(value).getTime()) / 1000);
  if (seconds < 60) return "Just now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  if (seconds < 86400 * 30) return `${Math.floor(seconds / 86400)}d ago`;
  return formatDate(value);
}

export function formatSalary(job: {
  salaryMin: number | null;
  salaryMax: number | null;
  salaryCurrency: string | null;
  salaryText?: string | null;
}) {
  const { salaryMin: min, salaryMax: max, salaryCurrency: currency } = job;
  if (!min && !max) return job.salaryText || "Not disclosed";
  const one = (n: number) => {
    if (currency === "INR") return `₹${+(n / 100000).toFixed(1)}L`;
    const amount = n >= 1000 ? `${Math.round(n / 1000)}k` : String(n);
    return `${currency ?? ""} ${amount}`.trim();
  };
  if (min && max && min !== max) return `${one(min)} – ${one(max)}`;
  return one((max ?? min)!);
}

export function formatExperience(min: number | null, max: number | null) {
  if (min == null && max == null) return "Not specified";
  if (min != null && max != null) return `${min}–${max} yrs`;
  return min != null ? `${min}+ yrs` : `Up to ${max} yrs`;
}

export function splitList(value: string | null | undefined) {
  return [...new Set((value ?? "").split(/[,\n]/).map((item) => item.trim()).filter(Boolean))];
}

export function asStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}

// Times are shown and entered in India Standard Time, whatever the browser's timezone.
/** A stored date as the value of a datetime-local input. */
export const toInputTime = (date: Date | null) => (date ? new Date(date.getTime() + 330 * 60_000).toISOString().slice(0, 16) : "");
/** A datetime-local value as an ISO timestamp. */
export const fromInputTime = (value: string) => (value ? new Date(`${value}+05:30`).toISOString() : "");
