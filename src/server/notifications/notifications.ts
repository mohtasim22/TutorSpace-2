import "server-only";
import { db } from "@/lib/db";
import { safeReturnPath } from "@/lib/return-to";
import { getCurrentUser } from "@/server/auth/session";

// How many unread notifications a person has (the number on the bell).
export async function unreadCount(userId: string): Promise<number> {
  return db.notification.count({ where: { userId, readAt: null } });
}

// The signed-in person's latest notifications. Only their own: the user id comes from the
// session, never from the page.
export async function listMyNotifications() {
  const user = await getCurrentUser();
  if (!user) return null;
  return db.notification.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: { id: true, message: true, link: true, readAt: true, createdAt: true },
  });
}

// Opening a notification marks it read and says where to go. Someone else's id changes
// nothing and goes nowhere.
export async function openNotification(id: string, now = new Date()): Promise<string> {
  const user = await getCurrentUser();
  if (!user) return "/sign-in";
  const item = await db.notification.findFirst({ where: { id, userId: user.id }, select: { link: true } });
  if (!item) return "/notifications";
  await db.notification.updateMany({ where: { id, userId: user.id, readAt: null }, data: { readAt: now } });
  return safeReturnPath(item.link) ?? "/notifications";
}

export async function markAllRead(now = new Date()): Promise<void> {
  const user = await getCurrentUser();
  if (!user) return;
  await db.notification.updateMany({ where: { userId: user.id, readAt: null }, data: { readAt: now } });
}
