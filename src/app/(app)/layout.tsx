import { Shell } from "@/components/shell";
import { requireUser } from "@/server/auth/session";
import { db } from "@/server/db";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const [unread, pending] = await Promise.all([
    db.notification.count({ where: { userId: user.id, readAt: null } }),
    db.application.count({ where: { userId: user.id, status: "READY_TO_APPLY", submissionState: "NOT_STARTED", approvedAt: null } }),
  ]);
  return (
    <Shell user={{ name: user.name, email: user.email }} unread={unread} pending={pending}>
      {children}
    </Shell>
  );
}
