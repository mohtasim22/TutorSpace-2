import "server-only";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { materialAccess } from "@/server/ai/access";
import { aiConfigured } from "@/server/ai/client";
import { MAX_QUESTIONS, OPTIONS_PER_QUESTION, quizQuestion, quizQuestions, type QuizQuestion } from "@/server/ai/quiz";
import { storedSummary } from "@/server/ai/summary";
import { courseAccess, paidStudentIds } from "@/server/courses/access";
import { notifyUsers, short } from "@/server/notifications/notify";

export type QuizActionResult = { ok: true; courseId: string; materialId: string } | { ok: false; message: string };
const NOT_FOUND = { ok: false as const, message: "That quiz wasn't found." };

export const materialLink = (courseId: string, materialId: string) => `/courses/${courseId}/materials/${materialId}`;

// Questions as saved; an unreadable row shows as an empty quiz instead of breaking the page.
function readQuestions(value: unknown): QuizQuestion[] {
  const parsed = quizQuestions.safeParse(value);
  return parsed.success ? parsed.data : [];
}

// ---------- The material's page ----------

// Everything the PDF's study page shows: the summary (shared by the course), the person's own
// practice quizzes, the class quizzes they may see and, for the tutor, the problem reports.
export async function getMaterialPage(materialId: string) {
  const allowed = await materialAccess(materialId);
  if (!allowed.ok) return allowed;
  const { access, material } = allowed;
  const tutorView = access.manage || access.user.role === "ADMIN";

  const row = await db.material.findUniqueOrThrow({
    where: { id: materialId },
    select: { summary: true, summaryAt: true, summaryStartedAt: true, sizeBytes: true, createdAt: true },
  });
  const summary = row.summaryAt ? storedSummary.safeParse(row.summary) : null;

  const quizSelect = { id: true, title: true, kind: true, publishedAt: true, createdAt: true, questions: true } as const;
  const [mine, course, reports] = await Promise.all([
    db.practiceQuiz.findMany({
      where: { materialId, kind: "PRIVATE", createdById: access.user.id },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: quizSelect,
    }),
    db.practiceQuiz.findMany({
      where: { materialId, kind: "COURSE", ...(tutorView ? {} : { publishedAt: { not: null } }) },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: quizSelect,
    }),
    tutorView
      ? db.quizReport.findMany({
          where: { quiz: { materialId } },
          orderBy: { createdAt: "desc" },
          take: 30,
          select: {
            id: true,
            questionNumber: true,
            question: true,
            note: true,
            createdAt: true,
            user: { select: { name: true } },
            quiz: { select: { id: true, title: true, kind: true } },
          },
        })
      : Promise.resolve([]),
  ]);
  const count = (q: { questions: unknown }) => (Array.isArray(q.questions) ? q.questions.length : 0);
  const list = (rows: typeof mine) =>
    rows.map(({ questions, ...q }) => ({ ...q, questionCount: count({ questions }) }));

  return {
    ok: true as const,
    course: access.course,
    material: { ...material, sizeBytes: row.sizeBytes, createdAt: row.createdAt },
    role: access.user.role,
    manage: access.manage,
    canUseAi: allowed.canUseAi,
    aiReady: aiConfigured(),
    summary: summary?.success ? { ...summary.data, madeAt: row.summaryAt! } : null,
    summaryStartedAt: row.summaryStartedAt,
    myQuizzes: list(mine),
    courseQuizzes: list(course),
    // Only the first name of whoever reported: enough to follow up in class.
    reports: reports.map((r) => ({ ...r, reporter: r.user.name.split(" ")[0] ?? "" })),
  };
}

// ---------- One quiz ----------

// Who may open a quiz: a student's own quiz only by that student; a class quiz by the course's
// tutor (drafts too), an admin, and the course's paid students once it is published.
export async function getQuiz(quizId: string) {
  const quiz = await db.practiceQuiz.findUnique({
    where: { id: quizId },
    select: {
      id: true,
      courseId: true,
      materialId: true,
      createdById: true,
      kind: true,
      title: true,
      questions: true,
      publishedAt: true,
      createdAt: true,
      updatedAt: true,
      material: { select: { title: true } },
    },
  });
  const access = await courseAccess(quiz?.courseId ?? "");
  if (!access.ok) return access;
  if (!quiz) return NOT_FOUND;
  const own = quiz.createdById === access.user.id;
  const visible =
    quiz.kind === "PRIVATE"
      ? own
      : access.manage || access.user.role === "ADMIN" || quiz.publishedAt !== null;
  if (!visible) return NOT_FOUND;
  const { createdById: _creator, questions, ...rest } = quiz;
  void _creator;
  return {
    ok: true as const,
    quiz: { ...rest, questions: readQuestions(questions) },
    course: access.course,
    userId: access.user.id,
    role: access.user.role,
    // The tutor checks, fixes and publishes a class quiz.
    canEdit: quiz.kind === "COURSE" && access.manage,
    canDelete: quiz.kind === "PRIVATE" ? own : access.manage,
    // Students tell the tutor about a wrong question.
    canReport: access.user.role === "STUDENT",
  };
}

// A class quiz of a course the signed-in person teaches (approved); anything else is "not found".
async function ownCourseQuiz(quizId: string) {
  const quiz = await db.practiceQuiz.findUnique({
    where: { id: quizId },
    select: { id: true, courseId: true, materialId: true, kind: true, title: true, publishedAt: true },
  });
  if (!quiz || quiz.kind !== "COURSE") return null;
  const access = await courseAccess(quiz.courseId);
  return access.ok && access.manage ? { quiz, access } : null;
}

// The edit form sends q0.question, q0.option0..3, q0.answer, q0.explanation and q0.keep
// ("on" while the question stays) for each question.
export function questionsFromForm(form: FormData): { ok: true; questions: QuizQuestion[] } | { ok: false; message: string } {
  const questions: QuizQuestion[] = [];
  for (let i = 0; i < MAX_QUESTIONS; i++) {
    const field = (name: string) => form.get(`q${i}.${name}`);
    if (field("question") === null) continue;
    if (field("keep") !== "on") continue;
    const parsed = quizQuestion.safeParse({
      question: field("question"),
      options: Array.from({ length: OPTIONS_PER_QUESTION }, (_, n) => field(`option${n}`)),
      answer: Number(field("answer")),
      explanation: field("explanation"),
    });
    if (!parsed.success) {
      return { ok: false, message: `Question ${i + 1}: fill in the question, all four options, the answer and the explanation.` };
    }
    questions.push(parsed.data);
  }
  if (questions.length === 0) return { ok: false, message: "A quiz needs at least one question. Delete the quiz instead." };
  return { ok: true, questions };
}

const titleSchema = z.string().trim().min(3, "Give the quiz a title of at least 3 characters.").max(120, "A title can have at most 120 characters.");

// The tutor fixes a class quiz (draft or published): title and questions.
export async function updateCourseQuiz(quizId: string, form: FormData): Promise<QuizActionResult> {
  const own = await ownCourseQuiz(quizId);
  if (!own) return NOT_FOUND;
  const title = titleSchema.safeParse(form.get("title"));
  if (!title.success) return { ok: false, message: title.error.issues[0]?.message ?? "Please check the title." };
  const questions = questionsFromForm(form);
  if (!questions.ok) return questions;
  await db.practiceQuiz.update({
    where: { id: quizId },
    data: { title: title.data, questions: questions.questions },
    select: { id: true },
  });
  return { ok: true, courseId: own.quiz.courseId, materialId: own.quiz.materialId };
}

// The tutor shares a checked quiz with the class. Publishing and the students' notifications
// are saved together; publishing twice (two tabs) notifies once.
export async function publishQuiz(quizId: string, now = new Date()): Promise<QuizActionResult> {
  const own = await ownCourseQuiz(quizId);
  if (!own) return NOT_FOUND;
  if (own.access.course.archived) return { ok: false, message: "This course is archived. Restore it to share a quiz." };
  await db.$transaction(async (tx) => {
    const { count } = await tx.practiceQuiz.updateMany({
      where: { id: quizId, publishedAt: null },
      data: { publishedAt: now },
    });
    if (count === 0) return;
    await notifyUsers(
      tx,
      await paidStudentIds(tx, own.quiz.courseId),
      `New practice quiz in ${short(own.access.course.title)}: ${short(own.quiz.title)}`,
      `/quizzes/${quizId}`,
    );
  });
  return { ok: true, courseId: own.quiz.courseId, materialId: own.quiz.materialId };
}

// Takes a class quiz back from the students (to fix it, say). Their notifications stay; the
// link then says the quiz wasn't found.
export async function unpublishQuiz(quizId: string): Promise<QuizActionResult> {
  const own = await ownCourseQuiz(quizId);
  if (!own) return NOT_FOUND;
  await db.practiceQuiz.update({ where: { id: quizId }, data: { publishedAt: null }, select: { id: true } });
  return { ok: true, courseId: own.quiz.courseId, materialId: own.quiz.materialId };
}

// A student deletes their own practice quiz; the tutor deletes a class quiz.
export async function deleteQuiz(quizId: string): Promise<QuizActionResult> {
  const page = await getQuiz(quizId);
  if (!page.ok || !page.canDelete) return NOT_FOUND;
  await db.practiceQuiz.deleteMany({ where: { id: quizId } });
  return { ok: true, courseId: page.quiz.courseId, materialId: page.quiz.materialId };
}

// ---------- "Report a problem" ----------

const reportSchema = z.object({
  questionNumber: z.coerce.number().int().min(1).max(MAX_QUESTIONS),
  note: z
    .string()
    .trim()
    .max(500, "A note can have at most 500 characters.")
    .optional()
    .transform((text) => text || null),
});

// The question as the tutor will read it in the report, with the options and Claude's answer:
// the student's own quiz is private, so the report carries its own copy.
export function reportCopy(question: QuizQuestion): string {
  const letters = ["A", "B", "C", "D"];
  const options = question.options.map((o, i) => `${letters[i]}. ${o}${i === question.answer ? " (given as the answer)" : ""}`);
  return [question.question, ...options].join("\n").slice(0, 2000);
}

// A student tells the tutor a question looks wrong. Saved with a copy of the question, and the
// tutor gets a notification, in one transaction. One report per student per question.
export async function reportProblem(quizId: string, input: { questionNumber: unknown; note: unknown }): Promise<QuizActionResult> {
  const page = await getQuiz(quizId);
  if (!page.ok) return page;
  if (!page.canReport) return { ok: false, message: "Only students can report a question." };
  const parsed = reportSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Please check the report." };
  const question = page.quiz.questions[parsed.data.questionNumber - 1];
  if (!question) return { ok: false, message: "That question isn't in this quiz." };

  const { courseId, materialId } = page.quiz;
  try {
    await db.$transaction(async (tx) => {
      await tx.quizReport.create({
        data: {
          quizId,
          questionNumber: parsed.data.questionNumber,
          question: reportCopy(question),
          note: parsed.data.note,
          userId: page.userId,
        },
        select: { id: true },
      });
      await notifyUsers(
        tx,
        [page.course.tutorUserId],
        `A student reported question ${parsed.data.questionNumber} of a quiz on ${short(page.quiz.material.title)}`,
        `${materialLink(courseId, materialId)}#reports`,
      );
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return { ok: false, message: "You've already reported this question. Your tutor has it." };
    }
    throw error;
  }
  return { ok: true, courseId, materialId };
}
