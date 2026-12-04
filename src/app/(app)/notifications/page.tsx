import Link from "next/link";
import { readNotificationsAction } from "@/app/actions/account";
import { ActionButton } from "@/components/client";
import { Badge, EmptyState, PageHeader } from "@/components/ui";
import { cn, timeAgo } from "@/lib/utils";
import { requireUser } from "@/server/auth/session";
import { db } from "@/server/db";

export const metadata = { title: "Notifications" };

export default async function Notifications() {
  const user = await requireUser();
  const items = await db.notification.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 60 });
  return (
    <>
      <PageHeader title="Notifications" actions={items.some((i) => !i.readAt) && <ActionButton action={readNotificationsAction.bind(null, undefined)}>Mark all read</ActionButton>} />
      {items.length ? (
        <ul className="divide-y rounded-xl border bg-surface">
          {items.map((n) => (
            <li key={n.id} className={cn("flex items-start gap-3 px-4 py-3", !n.readAt && "bg-brand-soft/40")}>
              <div className="flex-1">
                {n.href ? <Link href={n.href} className="font-medium hover:text-brand-text">{n.title}</Link> : <p className="font-medium">{n.title}</p>}
                <p className="text-muted">{n.body}</p>
                <p className="text-xs text-muted">{timeAgo(n.createdAt)}</p>
              </div>
              {!n.readAt && <><Badge tone="brand">New</Badge><ActionButton variant="ghost" action={readNotificationsAction.bind(null, n.id)}>Mark read</ActionButton></>}
            </li>
          ))}
        </ul>
      ) : <EmptyState title="You're all caught up">Matches, reminders and application results appear here.</EmptyState>}
    </>
  );
}
