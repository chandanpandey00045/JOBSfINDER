import { db, isUniqueViolation } from "./db";
import { enqueue } from "./automation/queue";
import { mailConfigured } from "./mail";

/** Creates an in-app notification, plus an email when the user has opted in. */
export async function notify(
  userId: string,
  message: { type: string; title: string; body: string; href?: string; dedupeKey?: string },
) {
  let notification;
  try {
    notification = await db.notification.create({
      data: { userId, ...message, title: message.title.slice(0, 190), body: message.body.slice(0, 990) },
    });
  } catch (error) {
    if (isUniqueViolation(error)) return null;
    throw error;
  }
  const config = await db.automationConfig.findUnique({ where: { userId } });
  if (config?.emailNotifications && mailConfigured()) {
    await enqueue("SEND_EMAIL", { notificationId: notification.id }, { userId, dedupeKey: `email:${notification.id}` });
  }
  return notification;
}
