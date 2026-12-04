"use client";

import { Copy, Loader2, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { useState, useSyncExternalStore, useTransition, type ReactNode } from "react";
import { toast } from "sonner";
import type { ActionResult } from "@/lib/action-result";
import { Button, type ButtonVariant } from "./ui";

/** Runs a server action with a pending state and shows its outcome. */
export function useAction() {
  const [pending, start] = useTransition();
  function run<T>(action: () => Promise<ActionResult<T> | undefined>, onSuccess?: (data: T | undefined) => void) {
    start(async () => {
      // A redirecting action resolves to nothing.
      const result = await action();
      if (!result) return;
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      if (result.message) toast.success(result.message);
      onSuccess?.(result.data);
    });
  }
  return [pending, run] as const;
}

export function ActionButton({
  action, children, variant, size = "sm", confirm, disabled, title,
}: {
  action: () => Promise<ActionResult<unknown>>;
  children: ReactNode;
  variant?: ButtonVariant;
  size?: "sm" | "md";
  confirm?: string;
  disabled?: boolean;
  title?: string;
}) {
  const [pending, run] = useAction();
  return (
    <Button
      variant={variant}
      size={size}
      title={title}
      disabled={disabled || pending}
      onClick={() => {
        if (confirm && !window.confirm(confirm)) return;
        run(action);
      }}
    >
      {pending && <Loader2 className="animate-spin" />}
      {children}
    </Button>
  );
}

export function Spinner() {
  return <Loader2 className="animate-spin" aria-label="Working" />;
}

export function CopyButton({ value, label }: { value: string; label: string }) {
  return (
    <Button
      variant="ghost"
      size="sm"
      aria-label={`Copy ${label}`}
      onClick={() => navigator.clipboard.writeText(value).then(() => toast.success(`${label} copied`), () => toast.error("Could not copy"))}
    >
      <Copy />
    </Button>
  );
}

const noop = () => () => {};
/** False during server rendering and hydration, true afterwards. */
export const useMounted = () => useSyncExternalStore(noop, () => true, () => false);

export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const dark = useMounted() && resolvedTheme === "dark";
  return (
    <Button variant="ghost" size="sm" aria-label="Toggle dark mode" onClick={() => setTheme(dark ? "light" : "dark")}>
      {dark ? <Sun /> : <Moon />}
    </Button>
  );
}

export function ThemePicker() {
  const { theme, setTheme } = useTheme();
  const mounted = useMounted();
  return (
    <div className="flex gap-2" role="group" aria-label="Theme">
      {["light", "dark", "system"].map((option) => (
        <Button key={option} size="sm" variant={mounted && theme === option ? "primary" : "secondary"} onClick={() => setTheme(option)} className="capitalize">
          {option}
        </Button>
      ))}
    </div>
  );
}

/** A destructive action confirmed by typing a value. */
export function TypedConfirm({ expected, action, label }: { expected: string; label: string; action: (value: string) => Promise<ActionResult<unknown>> }) {
  const [value, setValue] = useState("");
  const [pending, run] = useAction();
  return (
    <div className="flex flex-wrap gap-2">
      <input
        aria-label={`Type ${expected} to confirm`}
        placeholder={`Type ${expected} to confirm`}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        className="h-9 w-72 max-w-full rounded-lg border bg-surface px-3"
      />
      <Button variant="danger" disabled={pending || value.trim().toLowerCase() !== expected.toLowerCase()} onClick={() => run(() => action(value))}>
        {pending && <Loader2 className="animate-spin" />}
        {label}
      </Button>
    </div>
  );
}
