import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";

export const QUIZZES_PER_HOUR = 10;

// Takes one of the person's quiz requests for this hour, or says no. The count and the new row
// are written in one transaction that first LOCKS the person's own user row, so several clicks
// at the same moment take turns: twelve at once can't all see "9 so far" and all get through.
// The row is written BEFORE Claude is asked, so a request that fails still counts.
export async function takeQuizSlot(userId: string, now: Date): Promise<boolean> {
  return db.$transaction((tx) => takeQuizSlotIn(tx, userId, now));
}

export async function takeQuizSlotIn(tx: Prisma.TransactionClient, userId: string, now: Date): Promise<boolean> {
  await tx.$queryRaw`SELECT "id" FROM "user" WHERE "id" = ${userId} FOR UPDATE`;
  const used = await tx.aiUsage.count({
    where: { userId, kind: "QUIZ", createdAt: { gt: new Date(now.getTime() - 60 * 60_000) } },
  });
  if (used >= QUIZZES_PER_HOUR) return false;
  await tx.aiUsage.create({ data: { userId, kind: "QUIZ", createdAt: now }, select: { id: true } });
  return true;
}
