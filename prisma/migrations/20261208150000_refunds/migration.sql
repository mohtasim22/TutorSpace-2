-- CreateEnum
CREATE TYPE "RefundStatus" AS ENUM ('REQUESTING', 'FAILED', 'PROCESSING', 'REFUNDED', 'NEEDS_REVIEW');

-- AlterTable
ALTER TABLE "booking" ADD COLUMN     "cancelledAt" TIMESTAMP(3),
ADD COLUMN     "cancelledBy" "Role";

-- AlterTable
ALTER TABLE "payment" ADD COLUMN     "refundNote" TEXT,
ADD COLUMN     "refundRefId" TEXT,
ADD COLUMN     "refundRequestedAt" TIMESTAMP(3),
ADD COLUMN     "refundStatus" "RefundStatus",
ADD COLUMN     "refundTransId" VARCHAR(30),
ADD COLUMN     "refundedAt" TIMESTAMP(3);

-- CreateIndex
CREATE UNIQUE INDEX "payment_refundTransId_key" ON "payment"("refundTransId");

-- CreateIndex
CREATE INDEX "payment_refundStatus_idx" ON "payment"("refundStatus");

-- Rules the database keeps by itself (written by hand; Prisma has no CHECK constraints):
-- a cancelled booking always says when and by whom (the refund depends on who cancelled),
ALTER TABLE "booking" ADD CONSTRAINT "booking_cancelled_check"
  CHECK ("status" <> 'CANCELLED' OR ("cancelledAt" IS NOT NULL AND "cancelledBy" IS NOT NULL));
-- and a refund can't start without its fixed refund_trans_id.
ALTER TABLE "payment" ADD CONSTRAINT "payment_refund_id_check"
  CHECK ("refundStatus" IS NULL OR "refundTransId" IS NOT NULL);
