import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { safeReturnPath } from "@/lib/return-to";

// Writes "something new for you" for some people, inside the transaction that made the news
// (a homework, a grade, ...): both are saved, or neither. The link is always a page on this
// site; the database refuses anything else too.
export async function notifyUsers(
  tx: Prisma.TransactionClient,
  userIds: string[],
  message: string,
  link: string,
): Promise<void> {
  const to = [...new Set(userIds)];
  if (to.length === 0) return;
  const safeLink = safeReturnPath(link);
  if (!safeLink) throw new Error("A notification link must be a path on this site.");
  await tx.notification.createMany({
    data: to.map((userId) => ({ userId, message: message.slice(0, 300), link: safeLink })),
  });
}

// "Newton's laws" stays as it is; a long title is cut with "…", so messages stay one line.
export function short(text: string, max = 60): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length <= max ? clean : `${clean.slice(0, max - 1).trimEnd()}…`;
}
