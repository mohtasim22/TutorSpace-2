-- CreateEnum
CREATE TYPE "BookingStatus" AS ENUM ('HELD', 'CONFIRMED', 'COMPLETED', 'CANCELLED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('STARTED', 'PAID', 'PAID_NO_SEAT', 'RISKY');

-- AlterTable
ALTER TABLE "user" ADD COLUMN     "phone" TEXT;

-- CreateTable
CREATE TABLE "booking" (
    "id" TEXT NOT NULL,
    "classId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "status" "BookingStatus" NOT NULL DEFAULT 'HELD',
    "priceBdt" INTEGER NOT NULL,
    "holdExpiresAt" TIMESTAMP(3) NOT NULL,
    "confirmedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "booking_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment" (
    "id" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "tranId" VARCHAR(30) NOT NULL,
    "amountBdt" INTEGER NOT NULL,
    "status" "PaymentStatus" NOT NULL DEFAULT 'STARTED',
    "valId" TEXT,
    "bankTranId" TEXT,
    "paidAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "payment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "booking_classId_status_idx" ON "booking"("classId", "status");

-- CreateIndex
CREATE INDEX "booking_studentId_idx" ON "booking"("studentId");

-- CreateIndex
CREATE UNIQUE INDEX "booking_one_active_seat" ON "booking"("classId", "studentId") WHERE (status = ANY (ARRAY['HELD'::"BookingStatus", 'CONFIRMED'::"BookingStatus"]));

-- CreateIndex
CREATE UNIQUE INDEX "payment_tranId_key" ON "payment"("tranId");

-- CreateIndex
CREATE INDEX "payment_bookingId_idx" ON "payment"("bookingId");

-- AddForeignKey
ALTER TABLE "booking" ADD CONSTRAINT "booking_classId_fkey" FOREIGN KEY ("classId") REFERENCES "classSlot"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booking" ADD CONSTRAINT "booking_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment" ADD CONSTRAINT "payment_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "booking"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Added by hand: rules the database itself enforces (Prisma does not write CHECKs).
ALTER TABLE "booking" ADD CONSTRAINT "booking_priceBdt_check" CHECK ("priceBdt" >= 10);
ALTER TABLE "payment" ADD CONSTRAINT "payment_amountBdt_check" CHECK ("amountBdt" >= 10);
