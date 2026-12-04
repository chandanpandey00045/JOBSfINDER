"use client";

import {
  BarChart3, Bell, Bot, FileText, LayoutDashboard, ListChecks, LogOut, Menu, Plug, Search, Send, Settings, Sparkles, X,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { signOutAction } from "@/app/actions/auth";
import { cn } from "@/lib/utils";
import { ThemeToggle } from "./client";
import { Button } from "./ui";

const NAV = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/jobs", label: "Find Jobs", icon: Search },
  { href: "/matches", label: "AI Job Matches", icon: Sparkles },
  { href: "/bulk-apply", label: "Bulk Apply", icon: Send },
  { href: "/applications", label: "My Applications", icon: ListChecks },
  { href: "/resumes", label: "Resume Manager", icon: FileText },
  { href: "/platforms", label: "Connected Platforms", icon: Plug },
  { href: "/automation", label: "Automation & Scheduler", icon: Bot },
  { href: "/analytics", label: "Analytics", icon: BarChart3 },
  { href: "/settings", label: "Settings", icon: Settings },
];

export function Shell({
  user, unread, pending, children,
}: {
  user: { name: string | null; email: string };
  unread: number;
  pending: number;
  children: ReactNode;
}) {
  const path = usePathname();
  const [open, setOpen] = useState(false);

  return (
    <div className="lg:pl-60">
      {open && <button aria-label="Close menu" className="fixed inset-0 z-30 bg-black/40 lg:hidden" onClick={() => setOpen(false)} />}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-40 flex w-60 flex-col border-r bg-surface transition-transform lg:translate-x-0",
          open ? "translate-x-0" : "invisible -translate-x-full lg:visible",
        )}
      >
        <div className="flex h-14 items-center justify-between px-4">
          <Link href="/dashboard" className="flex items-center gap-2 font-semibold tracking-tight">
            <span className="grid size-7 place-items-center rounded-lg bg-brand text-brand-fg"><Send className="size-3.5" /></span>
            JobPilot
          </Link>
          <Button variant="ghost" size="sm" className="lg:hidden" aria-label="Close menu" onClick={() => setOpen(false)}><X /></Button>
        </div>
        <nav className="flex-1 space-y-0.5 overflow-y-auto px-2 py-2">
          {NAV.map(({ href, label, icon: Icon }) => {
            const active = path === href || path.startsWith(`${href}/`);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                onClick={() => setOpen(false)}
                className={cn(
                  "flex items-center gap-2.5 rounded-lg px-2.5 py-2 font-medium transition",
                  active ? "bg-brand-soft text-brand-text" : "text-muted hover:bg-surface-2 hover:text-fg",
                )}
              >
                <Icon className="size-4 shrink-0" />
                <span className="flex-1">{label}</span>
                {href === "/bulk-apply" && pending > 0 && (
                  <span className="rounded-full bg-brand px-1.5 text-xs text-brand-fg" title="Awaiting your review">{pending}</span>
                )}
              </Link>
            );
          })}
        </nav>
        <div className="border-t p-3">
          <p className="truncate font-medium">{user.name ?? "Your account"}</p>
          <p className="truncate text-xs text-muted">{user.email}</p>
          <form action={signOutAction} className="mt-2">
            <Button type="submit" variant="ghost" size="sm" className="-ml-2"><LogOut /> Sign out</Button>
          </form>
        </div>
      </aside>

      <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b bg-bg/85 px-4 backdrop-blur sm:px-6">
        <Button variant="ghost" size="sm" className="lg:hidden" aria-label="Open menu" onClick={() => setOpen(true)}><Menu /></Button>
        <form action="/jobs" className="relative max-w-md flex-1">
          <Search className="pointer-events-none absolute top-2.5 left-3 size-4 text-muted" />
          <input name="q" aria-label="Search jobs" placeholder="Search jobs, companies, skills…" className="h-9 w-full rounded-lg border bg-surface pr-3 pl-9" />
        </form>
        <div className="ml-auto flex items-center gap-1">
          <ThemeToggle />
          <Link href="/notifications" aria-label={`Notifications, ${unread} unread`} className="relative rounded-lg p-2 text-muted hover:bg-surface-2 hover:text-fg">
            <Bell className="size-4" />
            {unread > 0 && <span className="absolute top-1 right-1 size-2 rounded-full bg-red-500" />}
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-7xl p-4 sm:p-6">{children}</main>
    </div>
  );
}
