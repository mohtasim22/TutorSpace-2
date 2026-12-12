"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { markAllRead, openNotification } from "@/server/notifications/notifications";

// Opening a notification marks it read, then goes to the page it is about.
export async function openNotificationAction(form: FormData) {
  const to = await openNotification(String(form.get("id") ?? ""));
  revalidatePath("/", "layout"); // the number on the bell
  redirect(to);
}

export async function markAllReadAction() {
  await markAllRead();
  revalidatePath("/", "layout");
}
