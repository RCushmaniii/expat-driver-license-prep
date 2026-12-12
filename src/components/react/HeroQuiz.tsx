import { useEffect, useRef, useState } from "react";
import type { Question } from "@lib/types";
import { useDisplayMode } from "@lib/use-display-mode";
import QuestionCard from "./QuestionCard";
import BilingualToggle from "./BilingualToggle";

interface Props {
  /** A handful of real questions from the bank, chosen at build time. */
  questions: Question[];
  /** Total questions in the bank, for the closing line. */
  bankSize: number;
  practiceHref: string;
}

/**
 * Homepage sample: answer a few real exam questions in place, with the same
 * question card the practice exam uses, then go on to a full exam.
 */
export default function HeroQuiz({ questions, bankSize, practiceHref }: Props) {
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [correctCount, setCorrectCount] = useState(0);
  const [done, setDone] = useState(false);
  const [displayMode, setDisplayMode] = useDisplayMode("english");
  const boxRef = useRef<HTMLDivElement>(null);
  const moved = useRef(false);

  // A new question (or the score) is shorter than an answered one, so the reader
  // can end up below it. Bring the top of the card back into view.
  useEffect(() => {
    if (!moved.current) return;
    const el = boxRef.current;
    if (el && el.getBoundingClientRect().top < 64) el.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [index, done]);

  const q = questions[index];
  const isLast = index === questions.length - 1;

  const choose = (key: string) => {
    if (selected) return;
    setSelected(key);
    if (q.options.find((o) => o.key === key)?.is_correct) setCorrectCount((n) => n + 1);
  };

  const next = () => {
    moved.current = true;
    if (isLast) {
      setDone(true);
      return;
    }
    setIndex((i) => i + 1);
    setSelected(null);
  };

  const restart = () => {
    moved.current = true;
    setIndex(0);
    setSelected(null);
    setCorrectCount(0);
    setDone(false);
  };

  return (
    <div ref={boxRef} className="scroll-mt-20 rounded-2xl bg-surface-white p-3 text-text-primary shadow-2xl ring-1 ring-black/5 sm:p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 px-1">
        <div>
          <p className="text-sm font-semibold text-navy">Try a real exam question</p>
          {!done && (
            <p className="text-xs text-text-muted" aria-live="polite">
              Question {index + 1} of {questions.length}
            </p>
          )}
        </div>
        {!done && <BilingualToggle mode={displayMode} onChange={setDisplayMode} />}
      </div>

      {done ? (
        <div className="rounded-lg border border-border p-6 text-center" aria-live="polite">
          <p className="text-3xl font-bold text-navy">
            {correctCount} / {questions.length}
          </p>
          <p className="text-sm font-medium text-text-secondary">correct</p>
          <p className="mx-auto mt-3 max-w-sm text-sm text-text-secondary leading-relaxed">
            A practice exam gives you 20 random questions from all {bankSize}, with the answer and the reason after
            each one.
          </p>
          <div className="mt-5 flex flex-col items-center gap-2">
            <a href={practiceHref} className="btn-primary w-full sm:w-auto">
              Start a practice exam
            </a>
            <button
              type="button"
              onClick={restart}
              className="min-h-11 px-3 text-sm font-medium text-navy-light underline underline-offset-2 hover:text-navy"
            >
              Try these again
            </button>
          </div>
        </div>
      ) : (
        <>
          <QuestionCard
            key={q.id}
            question={q}
            displayMode={displayMode}
            selectedKey={selected}
            showAnswer={selected !== null}
            onSelect={choose}
            compact
          />
          {selected && (
            <div className="mt-3 flex justify-end">
              <button type="button" onClick={next} className="btn-primary w-full sm:w-auto">
                {isLast ? "See my score" : "Next question →"}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
