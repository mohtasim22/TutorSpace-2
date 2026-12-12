"use client";

import { useState } from "react";
import { ReportProblem } from "@/components/ai/report-problem";
import { Button } from "@/components/ui/button";

type Question = { question: string; options: string[]; answer: number; explanation: string };
const LETTERS = ["A", "B", "C", "D"];

// Plays a practice quiz in the browser: one question at a time, the answer and its explanation
// straight after each one, and the score at the end. Nothing is saved or graded: it is for
// practice only, so the answers can be in the page.
export function QuizPlayer({
  quizId,
  questions,
  canReport,
}: {
  quizId: string;
  questions: Question[];
  canReport: boolean;
}) {
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [checked, setChecked] = useState(false);
  const [score, setScore] = useState(0);
  const [finished, setFinished] = useState(false);

  if (questions.length === 0) {
    return <p className="rounded-xl bg-band p-5 text-muted-foreground">This quiz has no questions.</p>;
  }

  if (finished) {
    return (
      <section aria-live="polite" className="flex flex-col items-start gap-4 rounded-xl bg-card p-6">
        <p className="text-muted-foreground">Your score</p>
        <p className="font-heading text-5xl font-extrabold tabular-nums">
          {score} of {questions.length}
        </p>
        <p className="text-muted-foreground">
          {score === questions.length
            ? "All correct."
            : "Read the explanations again, and check those parts of the PDF."}
        </p>
        <Button
          type="button"
          onClick={() => {
            setIndex(0);
            setPicked(null);
            setChecked(false);
            setScore(0);
            setFinished(false);
          }}
        >
          Try again
        </Button>
      </section>
    );
  }

  const q = questions[index];
  const last = index === questions.length - 1;
  const right = picked === q.answer;

  function check() {
    if (picked === null) return;
    setChecked(true);
    if (picked === q.answer) setScore((s) => s + 1);
  }
  function next() {
    if (last) {
      setFinished(true);
      return;
    }
    setIndex(index + 1);
    setPicked(null);
    setChecked(false);
  }

  return (
    <section className="flex flex-col gap-4 rounded-xl bg-card p-6">
      <p className="text-sm text-faint tabular-nums">
        Question {index + 1} of {questions.length}
      </p>
      <fieldset className="flex flex-col gap-3" disabled={checked}>
        <legend className="mb-3 text-xl font-bold whitespace-pre-line">{q.question}</legend>
        {q.options.map((option, i) => {
          const state = !checked
            ? picked === i
              ? "bg-primary-soft text-foreground"
              : "bg-band hover:bg-raised"
            : i === q.answer
              ? "bg-success-soft text-success"
              : i === picked
                ? "bg-danger-soft text-danger"
                : "bg-band text-muted-foreground";
          return (
            <label key={i} className={`flex cursor-pointer items-start gap-3 rounded-lg p-4 ${state}`}>
              <input
                type="radio"
                name={`question-${index}`}
                value={i}
                checked={picked === i}
                onChange={() => setPicked(i)}
                className="mt-1 size-4 accent-[var(--primary)]"
              />
              <span>
                <span className="font-bold">{LETTERS[i]}.</span> {option}
                {checked && i === q.answer && <span className="sr-only"> (the right answer)</span>}
              </span>
            </label>
          );
        })}
      </fieldset>

      {checked && (
        <div aria-live="polite" className="flex flex-col gap-2 rounded-lg bg-band p-4">
          <p className={`font-bold ${right ? "text-success" : "text-danger"}`}>
            {right ? "Right." : `Not quite. The answer is ${LETTERS[q.answer]}.`}
          </p>
          <p className="whitespace-pre-line text-muted-foreground">{q.explanation}</p>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        {checked ? (
          <Button type="button" onClick={next}>
            {last ? "See your score" : "Next question"}
          </Button>
        ) : (
          <Button type="button" onClick={check} disabled={picked === null}>
            Check answer
          </Button>
        )}
        {canReport && <ReportProblem key={index} quizId={quizId} questionNumber={index + 1} />}
      </div>
    </section>
  );
}
