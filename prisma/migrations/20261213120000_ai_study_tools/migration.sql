-- CreateEnum
CREATE TYPE "QuizKind" AS ENUM ('PRIVATE', 'COURSE');

-- CreateEnum
CREATE TYPE "AiKind" AS ENUM ('QUIZ', 'SUMMARY');

-- AlterTable
ALTER TABLE "material" ADD COLUMN     "summary" JSONB,
ADD COLUMN     "summaryAt" TIMESTAMP(3),
ADD COLUMN     "summaryStartedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "practiceQuiz" (
    "id" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "materialId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "kind" "QuizKind" NOT NULL,
    "title" TEXT NOT NULL,
    "questions" JSONB NOT NULL,
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "practiceQuiz_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quizReport" (
    "id" TEXT NOT NULL,
    "quizId" TEXT NOT NULL,
    "questionNumber" INTEGER NOT NULL,
    "question" TEXT NOT NULL,
    "note" TEXT,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "quizReport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "aiUsage" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" "AiKind" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "aiUsage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "practiceQuiz_materialId_kind_createdAt_idx" ON "practiceQuiz"("materialId", "kind", "createdAt");

-- CreateIndex
CREATE INDEX "practiceQuiz_createdById_createdAt_idx" ON "practiceQuiz"("createdById", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "quizReport_quizId_questionNumber_userId_key" ON "quizReport"("quizId", "questionNumber", "userId");

-- CreateIndex
CREATE INDEX "aiUsage_userId_kind_createdAt_idx" ON "aiUsage"("userId", "kind", "createdAt");

-- AddForeignKey
ALTER TABLE "practiceQuiz" ADD CONSTRAINT "practiceQuiz_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "course"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "practiceQuiz" ADD CONSTRAINT "practiceQuiz_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "material"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "practiceQuiz" ADD CONSTRAINT "practiceQuiz_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quizReport" ADD CONSTRAINT "quizReport_quizId_fkey" FOREIGN KEY ("quizId") REFERENCES "practiceQuiz"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quizReport" ADD CONSTRAINT "quizReport_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "aiUsage" ADD CONSTRAINT "aiUsage_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Added by hand: rules the database itself enforces (Prisma does not write CHECKs).
-- A quiz holds 1 to 8 questions.
ALTER TABLE "practiceQuiz" ADD CONSTRAINT "practiceQuiz_questions_check"
  CHECK (CASE WHEN jsonb_typeof("questions") = 'array' THEN jsonb_array_length("questions") BETWEEN 1 AND 8 ELSE false END);
-- Only a tutor's course quiz is ever published; a student's quiz stays private.
ALTER TABLE "practiceQuiz" ADD CONSTRAINT "practiceQuiz_published_check"
  CHECK ("kind" = 'COURSE' OR "publishedAt" IS NULL);
ALTER TABLE "quizReport" ADD CONSTRAINT "quizReport_questionNumber_check" CHECK ("questionNumber" BETWEEN 1 AND 8);
-- A summary and the time it was made are set together.
ALTER TABLE "material" ADD CONSTRAINT "material_summary_check" CHECK (("summary" IS NULL) = ("summaryAt" IS NULL));
-- Only a PDF has a summary.
ALTER TABLE "material" ADD CONSTRAINT "material_summary_pdf_check" CHECK ("summary" IS NULL OR "kind" = 'PDF');
