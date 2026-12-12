import { useMemo, useState } from "react";
import SpeakerButton from "./SpeakerButton";
import VoiceSettings from "./VoiceSettings";

export interface TrapWord {
  id: string;
  es: string;
  en: string;
  tip: string;
  example_es: string;
  example_en: string;
  question_id: string;
  example_is_correct: boolean | null;
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * The small Spanish words that decide exam answers (sólo, salvo, sin importar,
 * siempre y cuando…). "Learn" shows each with a real example from the bank;
 * "Quick check" drills the meanings until they're automatic.
 */
export default function TrapWords({ words }: { words: TrapWord[] }) {
  const [tab, setTab] = useState<"learn" | "quiz">("learn");

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div className="inline-flex rounded-lg border border-border bg-surface-white p-1" role="tablist">
          {(["learn", "quiz"] as const).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={`px-4 py-1.5 text-sm font-medium rounded-md transition-colors ${
                tab === t ? "bg-navy text-white" : "text-text-secondary hover:text-navy"
              }`}
            >
              {t === "learn" ? `Learn (${words.length})` : "Quick check"}
            </button>
          ))}
        </div>
        <VoiceSettings />
      </div>
      {tab === "learn" ? <LearnGrid words={words} /> : <Quiz words={words} />}
    </div>
  );
}

function LearnGrid({ words }: { words: TrapWord[] }) {
  return (
    <div className="grid md:grid-cols-2 gap-4">
      {words.map((w) => (
        <article key={w.id} className="card p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 lang="es" className="text-lg font-semibold text-spanish leading-tight">
                {w.es}
              </h3>
              <p className="text-english font-medium mt-0.5">{w.en}</p>
            </div>
            <SpeakerButton text={w.es} size="md" />
          </div>
          <p className="text-sm text-text-secondary mt-3 leading-relaxed">{w.tip}</p>
          <div className="mt-3 rounded-lg bg-surface border border-border p-3">
            <div className="flex items-start gap-2">
              <p lang="es" className="text-sm text-spanish flex-1">
                {w.example_es}
              </p>
              <SpeakerButton text={w.example_es} />
            </div>
            <p className="text-xs text-text-muted mt-1.5">{w.example_en}</p>
            <p className="text-[11px] text-text-muted mt-2">
              From exam question {Number(w.question_id.split("-")[1])}
              {w.example_is_correct === true && " · this is the correct answer"}
              {w.example_is_correct === false && " · this is a wrong answer"}
            </p>
          </div>
        </article>
      ))}
    </div>
  );
}

function Quiz({ words }: { words: TrapWord[] }) {
  const [round, setRound] = useState(0);
  const deck = useMemo(() => shuffle(words), [words, round]);
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [score, setScore] = useState(0);

  const current = deck[i];
  const options = useMemo(() => {
    if (!current) return [];
    const others = shuffle(words.filter((w) => w.id !== current.id)).slice(0, 2);
    return shuffle([current, ...others]);
  }, [current, words]);

  if (i >= deck.length) {
    return (
      <div className="card text-center py-10">
        <p className="text-4xl font-bold text-navy">
          {score}/{deck.length}
        </p>
        <p className="text-text-secondary mt-2">
          {score === deck.length ? "Every trap word, cold. You're ready for the wording." : "Run it again until it's automatic."}
        </p>
        <button
          type="button"
          className="btn-primary mt-6"
          onClick={() => {
            setRound((r) => r + 1);
            setI(0);
            setScore(0);
            setPicked(null);
          }}
        >
          Go again
        </button>
      </div>
    );
  }

  const answer = (id: string) => {
    if (picked) return;
    setPicked(id);
    if (id === current.id) setScore((s) => s + 1);
  };

  return (
    <div className="card p-5 sm:p-6 max-w-xl mx-auto">
      <div className="flex justify-between text-xs text-text-muted mb-4">
        <span>
          {i + 1} / {deck.length}
        </span>
        <span>{score} correct</span>
      </div>
      <div className="flex items-center justify-center gap-2 mb-6">
        <h3 lang="es" className="text-2xl font-semibold text-spanish text-center">
          {current.es}
        </h3>
        <SpeakerButton text={current.es} size="md" />
      </div>
      <div className="space-y-2.5">
        {options.map((o) => {
          let tone = "border-border hover:border-navy-light";
          if (picked) {
            if (o.id === current.id) tone = "border-success bg-success-bg";
            else if (o.id === picked) tone = "border-error bg-error-bg";
            else tone = "border-border opacity-60";
          }
          return (
            <button
              key={o.id}
              type="button"
              disabled={Boolean(picked)}
              onClick={() => answer(o.id)}
              className={`w-full text-left p-3.5 rounded-lg border-2 transition-all touch-target ${tone}`}
            >
              {o.en}
            </button>
          );
        })}
      </div>
      {picked && (
        <div className="mt-4" aria-live="polite">
          <p className="text-sm text-text-secondary">{current.tip}</p>
          <button
            type="button"
            className="btn-primary mt-4 w-full"
            onClick={() => {
              setPicked(null);
              setI((n) => n + 1);
            }}
          >
            {i === deck.length - 1 ? "See score" : "Next"}
          </button>
        </div>
      )}
    </div>
  );
}
