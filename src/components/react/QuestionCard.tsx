import { useState } from "react";
import type { Question, DisplayMode } from "@lib/types";
import { categoryDisplayName } from "@lib/question-bank";
import SpeakerButton from "./SpeakerButton";
import CurrentLawNote from "./CurrentLawNote";

interface Props {
  question: Question;
  displayMode: DisplayMode;
  selectedKey: string | null;
  showAnswer: boolean;
  onSelect: (key: string) => void;
  questionNumber?: number;
  totalQuestions?: number;
  /** Test-day view: the exact ALL-CAPS exam wording, Spanish only, no hints. */
  testDay?: boolean;
}

/** Sentence-case Spanish for reading; falls back to the official caps text. */
export function questionSpanish(q: Question, testDay = false): string {
  return testDay ? q.question_original : q.question_es || q.question_original;
}

function translation(q: Question, mode: DisplayMode): string | null {
  if (mode === "english") return q.question_translated;
  if (mode === "official") return q.question_official_en;
  return null;
}

function optionTranslation(opt: Question["options"][0], mode: DisplayMode): string | null {
  if (mode === "english") return opt.text_translated;
  if (mode === "official") return opt.text_official_en;
  return null;
}

export default function QuestionCard({
  question,
  displayMode,
  selectedKey,
  showAnswer,
  onSelect,
  questionNumber,
  totalQuestions,
  testDay = false,
}: Props) {
  const [explainInSpanish, setExplainInSpanish] = useState(false);
  const mode: DisplayMode = testDay ? "spanish" : displayMode;
  const spanish = questionSpanish(question, testDay);
  const english = translation(question, mode);
  const correct = question.options.find((o) => o.is_correct);
  const gotIt = showAnswer && selectedKey === correct?.key;

  return (
    <div className="card p-5 sm:p-6">
      <div className="flex items-center justify-between gap-3 mb-4 text-xs">
        <div className="flex items-center gap-2 text-text-muted">
          {questionNumber != null && totalQuestions != null && (
            <span className="font-semibold text-navy">
              {questionNumber}
              <span className="text-text-muted font-normal"> / {totalQuestions}</span>
            </span>
          )}
          {!testDay && (
            <span className="rounded-full bg-surface border border-border px-2 py-0.5">
              {categoryDisplayName(question.category)}
            </span>
          )}
        </div>
        {!testDay && <SpeakerButton text={spanish} label="Listen" />}
      </div>

      {question.has_image && question.image_ref && (
        <div className="flex justify-center mb-5">
          <img
            src={`/${question.image_ref}`}
            alt="The road sign this question asks about"
            className="w-32 h-32 sm:w-40 sm:h-40 object-contain"
            loading="eager"
            decoding="async"
          />
        </div>
      )}

      <div className="mb-5">
        <p
          lang="es"
          className={`bilingual-spanish leading-snug ${testDay ? "text-base tracking-wide" : "text-lg sm:text-xl"}`}
        >
          {spanish}
        </p>
        {english && (
          <p className={`mt-2 ${mode === "official" ? "bilingual-official" : "bilingual-english text-base"}`}>
            {english}
          </p>
        )}
      </div>

      <div className="space-y-2.5" role="radiogroup" aria-label="Answer options">
        {question.options.map((opt, i) => {
          const isSelected = selectedKey === opt.key;
          let tone = "border-border bg-surface-white";
          let badge = "bg-surface text-navy border border-border";
          if (showAnswer) {
            if (opt.is_correct) {
              tone = "border-success bg-success-bg";
              badge = "bg-success text-white";
            } else if (isSelected) {
              tone = "border-error bg-error-bg";
              badge = "bg-error text-white";
            } else {
              tone = "border-border bg-surface-white opacity-70";
            }
          } else if (isSelected) {
            tone = "border-navy bg-surface";
            badge = "bg-navy text-white";
          }
          const optEnglish = optionTranslation(opt, mode);

          return (
            <button
              key={opt.key}
              type="button"
              role="radio"
              aria-checked={isSelected}
              onClick={() => !showAnswer && onSelect(opt.key)}
              disabled={showAnswer}
              className={`w-full text-left p-3.5 sm:p-4 rounded-lg border-2 transition-all duration-150 touch-target ${tone} ${
                !showAnswer ? "hover:border-navy-light hover:shadow-sm cursor-pointer" : "cursor-default"
              }`}
            >
              <div className="flex items-start gap-3">
                <span
                  className={`shrink-0 w-7 h-7 rounded-full flex items-center justify-center text-sm font-bold ${badge}`}
                  aria-hidden="true"
                >
                  {opt.key}
                </span>
                <div className="flex-1 min-w-0">
                  <p lang="es" className="bilingual-spanish leading-snug">
                    {opt.text_original}
                  </p>
                  {optEnglish && (
                    <p className={`mt-1 text-sm ${mode === "official" ? "bilingual-official" : "bilingual-english"}`}>
                      {optEnglish}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0 pt-0.5">
                  {!testDay && <SpeakerButton text={opt.text_original} nested />}
                  {!showAnswer && (
                    <span className="kbd hidden sm:inline-flex" aria-hidden="true">
                      {i + 1}
                    </span>
                  )}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {showAnswer && (
        <div className="mt-5" aria-live="polite">
          <div
            className={`rounded-lg px-4 py-2.5 text-sm font-semibold ${
              gotIt ? "bg-success-bg text-success" : "bg-error-bg text-error"
            }`}
          >
            {gotIt ? "Correct" : selectedKey ? `Not quite — the answer is ${correct?.key}` : `The answer is ${correct?.key}`}
          </div>

          <div className="mt-3 p-4 bg-surface rounded-lg border border-border">
            <div className="flex items-center justify-between gap-2 mb-2">
              <h4 className="font-semibold text-navy text-sm">Why</h4>
              <button
                type="button"
                onClick={() => setExplainInSpanish((v) => !v)}
                className="-my-2 px-1 py-2 text-xs font-medium text-navy/70 hover:text-navy underline underline-offset-2"
              >
                {explainInSpanish ? "Read in English" : "Leer en español"}
              </button>
            </div>
            <p lang={explainInSpanish ? "es" : "en"} className="text-sm text-text-secondary leading-relaxed">
              {explainInSpanish ? question.explanation_es : question.explanation_en}
            </p>

            {question.current_law && (
              <CurrentLawNote note={question.current_law} lang={explainInSpanish ? "es" : "en"} />
            )}

            {question.vocabulary.length > 0 && (
              <div className="mt-3 pt-3 border-t border-border">
                <h5 className="font-semibold text-navy text-xs mb-2 uppercase tracking-wider">Key vocabulary</h5>
                <div className="flex flex-wrap gap-2">
                  {question.vocabulary.map((v) => (
                    <span
                      key={v.es}
                      className="inline-flex items-center gap-1.5 text-xs bg-surface-white border border-border rounded px-2 py-1"
                    >
                      <span lang="es" className="font-medium text-spanish">
                        {v.es}
                      </span>
                      <SpeakerButton text={v.es} />
                      <span className="text-text-muted">·</span>
                      <span className="text-english">{v.en}</span>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
