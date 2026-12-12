"use client";

import { startTransition, useActionState } from "react";
import { updateQuizAction, type ActionState } from "@/app/(shared)/quizzes/actions";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

type Question = { question: string; options: string[]; answer: number; explanation: string };
const LETTERS = ["A", "B", "C", "D"];

// The tutor checks Claude's draft before the class sees it: fix any wording, the right answer
// or the explanation, and untick a question to drop it. The server checks it all again.
export function QuizEditor({ quizId, title, questions }: { quizId: string; title: string; questions: Question[] }) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(updateQuizAction, null);
  function onSubmit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => formAction(data));
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-6" noValidate>
      <input type="hidden" name="quizId" value={quizId} />
      <Field>
        <FieldLabel htmlFor="quiz-title">Title</FieldLabel>
        <Input id="quiz-title" name="title" defaultValue={title} maxLength={120} required />
      </Field>
      {questions.map((q, i) => {
        const id = (name: string) => `q${i}-${name}`;
        return (
          <fieldset key={i} className="flex flex-col gap-3 rounded-xl bg-card p-5">
            <legend className="sr-only">Question {i + 1}</legend>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-heading text-lg font-bold">Question {i + 1}</span>
              <label className="flex items-center gap-2 text-sm font-semibold">
                <input type="checkbox" name={`q${i}.keep`} defaultChecked className="size-4 accent-[var(--primary)]" />
                Keep this question
              </label>
            </div>
            <Field>
              <FieldLabel htmlFor={id("question")}>Question</FieldLabel>
              <Textarea id={id("question")} name={`q${i}.question`} rows={2} maxLength={600} defaultValue={q.question} />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              {q.options.map((option, n) => (
                <Field key={n}>
                  <FieldLabel htmlFor={id(`option${n}`)}>Option {LETTERS[n]}</FieldLabel>
                  <Input id={id(`option${n}`)} name={`q${i}.option${n}`} maxLength={300} defaultValue={option} />
                </Field>
              ))}
            </div>
            <Field>
              <FieldLabel htmlFor={id("answer")}>Right answer</FieldLabel>
              <select
                id={id("answer")}
                name={`q${i}.answer`}
                defaultValue={String(q.answer)}
                className="h-11 w-40 rounded-lg border border-input bg-band px-3"
              >
                {LETTERS.map((letter, n) => (
                  <option key={letter} value={n}>
                    {letter}
                  </option>
                ))}
              </select>
            </Field>
            <Field>
              <FieldLabel htmlFor={id("explanation")}>Explanation (where the PDF says so)</FieldLabel>
              <Textarea
                id={id("explanation")}
                name={`q${i}.explanation`}
                rows={2}
                maxLength={1200}
                defaultValue={q.explanation}
              />
            </Field>
          </fieldset>
        );
      })}
      {state?.ok === false && <FieldError>{state.message}</FieldError>}
      <Button type="submit" size="lg" className="self-start" disabled={pending}>
        {pending ? "Saving…" : "Save changes"}
      </Button>
    </form>
  );
}
