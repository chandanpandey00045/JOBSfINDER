/** Presentational primitives, usable from server and client components. */
import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

const BUTTON = {
  primary: "bg-brand text-brand-fg hover:opacity-90 shadow-sm",
  secondary: "border bg-surface hover:bg-surface-2 shadow-sm",
  ghost: "hover:bg-surface-2 text-muted hover:text-fg",
  danger: "border border-red-300 text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-400 dark:hover:bg-red-950",
};
export type ButtonVariant = keyof typeof BUTTON;

export const buttonClass = (variant: ButtonVariant = "secondary", size: "sm" | "md" = "md", className?: string) =>
  cn(
    "inline-flex items-center justify-center gap-1.5 rounded-lg font-medium whitespace-nowrap transition disabled:opacity-50 disabled:cursor-not-allowed [&_svg]:size-4 [&_svg]:shrink-0",
    size === "sm" ? "h-8 px-2.5 text-xs" : "h-9 px-3.5 text-sm",
    BUTTON[variant],
    className,
  );

export function Button({ variant, size, className, ...props }: ComponentProps<"button"> & { variant?: ButtonVariant; size?: "sm" | "md" }) {
  return <button type="button" {...props} className={buttonClass(variant, size, className)} />;
}

export function LinkButton({ variant, size, className, ...props }: ComponentProps<typeof Link> & { variant?: ButtonVariant; size?: "sm" | "md" }) {
  return <Link {...props} className={buttonClass(variant, size, className)} />;
}

const CONTROL = "w-full rounded-lg border bg-surface px-3 text-sm placeholder:text-muted/70 disabled:opacity-60 aria-invalid:border-red-500";
export const Input = ({ className, ...p }: ComponentProps<"input">) => <input {...p} className={cn(CONTROL, "h-9", className)} />;
export const Select = ({ className, ...p }: ComponentProps<"select">) => <select {...p} className={cn(CONTROL, "h-9", className)} />;
export const Textarea = ({ className, ...p }: ComponentProps<"textarea">) => <textarea {...p} className={cn(CONTROL, "py-2 leading-relaxed", className)} />;
export const Checkbox = ({ className, ...p }: ComponentProps<"input">) => (
  <input {...p} type="checkbox" className={cn("size-4 shrink-0 rounded border accent-[var(--brand)]", className)} />
);

export function Field({ label, error, hint, children, className }: { label: string; error?: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <label className={cn("block space-y-1.5", className)}>
      <span className="text-xs font-medium text-muted">{label}</span>
      {children}
      {error ? <span role="alert" className="block text-xs text-red-600 dark:text-red-400">{error}</span> : hint ? <span className="block text-xs text-muted">{hint}</span> : null}
    </label>
  );
}

export const Card = ({ className, ...p }: ComponentProps<"section">) => (
  <section {...p} className={cn("rounded-xl border bg-surface p-4 shadow-xs sm:p-5", className)} />
);

export function CardTitle({ children, description, action }: { children: ReactNode; description?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
      <div>
        <h2 className="text-sm font-semibold">{children}</h2>
        {description && <p className="mt-0.5 text-xs text-muted">{description}</p>}
      </div>
      {action}
    </div>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="mt-1 text-sm text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

const TONE = {
  neutral: "bg-surface-2 text-muted",
  brand: "bg-brand-soft text-brand-text",
  green: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
  amber: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
  red: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300",
  blue: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300",
  violet: "bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-300",
};
export type Tone = keyof typeof TONE;

export const Badge = ({ tone = "neutral", className, ...p }: ComponentProps<"span"> & { tone?: Tone }) => (
  <span {...p} className={cn("inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium whitespace-nowrap", TONE[tone], className)} />
);

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-xl border border-dashed bg-surface px-6 py-12 text-center">
      <h3 className="font-semibold">{title}</h3>
      {children && <p className="mt-1 max-w-md text-muted">{children}</p>}
      {action && <div className="mt-4 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

export function Stat({ label, value, hint, href }: { label: string; value: ReactNode; hint?: string; href?: string }) {
  const body = (
    <Card className={cn("h-full !p-4", href && "transition hover:border-brand/50")}>
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-1 text-2xl font-semibold tracking-tight">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-muted">{hint}</p>}
    </Card>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

export const Notice = ({ tone = "blue", className, ...p }: ComponentProps<"div"> & { tone?: "blue" | "amber" | "red" | "green" }) => (
  <div {...p} className={cn("rounded-lg px-3.5 py-2.5 text-sm", TONE[tone], className)} />
);
