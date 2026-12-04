import { Send } from "lucide-react";
import { ThemeToggle } from "@/components/client";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center p-4">
      <div className="absolute top-3 right-3"><ThemeToggle /></div>
      <div className="mb-6 flex items-center gap-2 text-lg font-semibold tracking-tight">
        <span className="grid size-9 place-items-center rounded-xl bg-brand text-brand-fg"><Send className="size-4" /></span>
        JobPilot
      </div>
      <div className="w-full max-w-sm rounded-2xl border bg-surface p-6 shadow-sm">{children}</div>
      <p className="mt-4 max-w-sm text-center text-xs text-muted">One place to find jobs, prepare applications and track every outcome.</p>
    </div>
  );
}
