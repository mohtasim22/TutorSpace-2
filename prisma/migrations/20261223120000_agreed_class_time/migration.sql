-- Each booking keeps the class time the student agreed to, so a later change by the tutor can
-- be seen (and gives the student the right to a full refund). Existing bookings: the class's
-- time now is the best record there is, so nobody's terms change today.
ALTER TABLE "booking" ADD COLUMN     "agreedStartsAt" TIMESTAMP(3),
ADD COLUMN     "agreedEndsAt" TIMESTAMP(3);

UPDATE "booking" SET "agreedStartsAt" = c."startsAt", "agreedEndsAt" = c."endsAt"
FROM "classSlot" c WHERE c.id = "booking"."classId";

ALTER TABLE "booking" ALTER COLUMN "agreedStartsAt" SET NOT NULL,
ALTER COLUMN "agreedEndsAt" SET NOT NULL;
