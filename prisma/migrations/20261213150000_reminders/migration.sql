-- AlterTable
ALTER TABLE "classSlot" ADD COLUMN     "reminderSentAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "homework" ADD COLUMN     "reminderSentAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "homework_dueAt_idx" ON "homework"("dueAt");
