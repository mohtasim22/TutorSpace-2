-- CreateEnum
CREATE TYPE "MaterialKind" AS ENUM ('BOARD', 'PDF');

-- CreateTable
CREATE TABLE "material" (
    "id" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "classId" TEXT,
    "kind" "MaterialKind" NOT NULL,
    "title" TEXT NOT NULL,
    "fileUrl" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "material_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "material_courseId_createdAt_idx" ON "material"("courseId", "createdAt");

-- CreateIndex
CREATE INDEX "material_classId_idx" ON "material"("classId");

-- AddForeignKey
ALTER TABLE "material" ADD CONSTRAINT "material_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "course"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material" ADD CONSTRAINT "material_classId_fkey" FOREIGN KEY ("classId") REFERENCES "classSlot"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Added by hand: a material's file is always a secure web address (the app checks it is on
-- our Cloudinary account before saving; the database refuses anything that isn't https).
ALTER TABLE "material" ADD CONSTRAINT "material_file_url_check" CHECK ("fileUrl" LIKE 'https://%');
