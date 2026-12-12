import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { markAllReadAction, openNotificationAction } from "@/app/(shared)/notifications/actions";
import { Button } from "@/components/ui/button";
import { formatClock, formatDay } from "@/lib/time";
import { cn } from "@/lib/utils";
import { listMyNotifications } from "@/server/notifications/notifications";
import { pageNow } from "@/server/time";

export const metadata: Metadata = { title: "Notifications · TutorSpace" };

// The signed-in person's notifications, newest first. Unread ones stand out; opening one marks
// it read and goes to the page it is about.
export default async function NotificationsPage() {
  await pageNow(); // made fresh for every visit
  const items = await listMyNotifications();
  if (!items) redirect(`/sign-in?next=${encodeURIComponent("/notifications")}`);
  const unread = items.filter((item) => !item.readAt).length;

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-4xl font-extrabold tracking-tight">Notifications</h1>
          <p className="text-muted-foreground">{unread === 0 ? "You're all caught up." : `${unread} unread`}</p>
        </div>
        {unread > 0 && (
          <form action={markAllReadAction}>
            <Button type="submit" variant="secondary">
              Mark all as read
            </Button>
          </form>
        )}
      </div>
      {items.length === 0 ? (
        <p className="max-w-2xl rounded-xl bg-card p-5 text-muted-foreground">
          Nothing yet. New notes, homework, grades and announcements from your courses appear here.
        </p>
      ) : (
        <ul className="flex max-w-2xl flex-col gap-2">
          {items.map((item) => (
            <li key={item.id}>
              <form action={openNotificationAction}>
                <input type="hidden" name="id" value={item.id} />
                <button
                  type="submit"
                  className={cn(
                    "flex w-full flex-col gap-1 rounded-xl p-4 text-left hover:bg-raised focus-visible:ring-3 focus-visible:ring-ring/60 focus-visible:outline-none",
                    item.readAt ? "bg-band text-muted-foreground" : "bg-card",
                  )}
                >
                  <span className={cn("flex items-start gap-2", !item.readAt && "font-semibold text-foreground")}>
                    {!item.readAt && <span aria-hidden className="mt-2 size-2 shrink-0 rounded-sm bg-primary" />}
                    <span>
                      {!item.readAt && <span className="sr-only">Unread: </span>}
                      {item.message}
                    </span>
                  </span>
                  <span className="text-sm text-faint tabular-nums">
                    {formatDay(item.createdAt)}, {formatClock(item.createdAt)}
                  </span>
                </button>
              </form>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
