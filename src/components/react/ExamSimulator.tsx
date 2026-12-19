import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import type { Question, QuestionResult, ExamAttempt, QuestionCategory } from "@lib/types";
import { loadQuestions, generateExam, isAnswerable, categoryDisplayName } from "@lib/question-bank";
import { saveExamAttempt } from "@lib/progress-store";
import {
  type ExamMode,
  type ExamSession,
  loadSession,
  saveSession,
  clearSession,
  recordOutcomes,
  getOutcomes,
  mistakeIds,
  secondsLeft,
  formatClock,
} from "@lib/exam-session";
import { useDisplayMode } from "@lib/use-display-mode";
import BilingualToggle from "./BilingualToggle";
import VoiceSettings from "./VoiceSettings";
import QuestionCard from "./QuestionCard";
import StickyProgress from "./StickyProgress";
import ScoreDisplay from "./ScoreDisplay";

type View = "ready" | "in-progress" | "review" | "complete";

interface Props {
  /** Size of the question bank, known at build time so the first screen needs no data. */
  bankSize: number;
  questionsPerExam: number;
  passingScore: number;
  timeLimitMinutes: number;
  region: string;
}

const MODE_COPY: Record<ExamMode, { title: string; blurb: string }> = {
  practice: {
    title: "Practice exam",
    blurb: "A full random exam. See the answer and the why after every question.",
  },
  "test-day": {
    title: "Test-day simulation",
    blurb: "Spanish only, exact exam wording, timed, and no feedback until the end — like the real thing.",
  },
  topic: {
    title: "Drill a topic",
    blurb: "Every question from one topic, with feedback. Best for your weakest area.",
  },
  mistakes: {
    title: "Fix my mistakes",
    blurb: "Only the questions you last got wrong. Answer one correctly and it leaves the list.",
  },
};

export default function ExamSimulator({ bankSize, questionsPerExam, passingScore, timeLimitMinutes, region }: Props) {
  const [view, setView] = useState<View>("ready");
  const [allQuestions, setAllQuestions] = useState<Question[]>([]);
  const [session, setSession] = useState<ExamSession | null>(null);
  const [resumable, setResumable] = useState<ExamSession | null>(null);
  const [results, setResults] = useState<QuestionResult[]>([]);
  const [displayMode, setDisplayMode] = useDisplayMode("english");
  const [mode, setMode] = useState<ExamMode>("practice");
  const [category, setCategory] = useState<QuestionCategory | "">("");
  const [mistakes, setMistakes] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reviewIndex, setReviewIndex] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [aiExplanation, setAiExplanation] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const topRef = useRef<HTMLDivElement>(null);
  // Set by links like ?mode=practice&start=1 so a visitor lands on question 1, not the mode picker.
  const autoStartRef = useRef(false);
  // Start was tapped before the questions arrived; begin as soon as they do.
  const [queued, setQueued] = useState(false);

  const byId = useMemo(() => new Map(allQuestions.map((q) => [q.id, q])), [allQuestions]);
  const examQuestions = useMemo(
    () => (session ? session.questionIds.map((id) => byId.get(id)).filter((q): q is Question => Boolean(q)) : []),
    [session, byId],
  );
  const categories = useMemo(() => {
    const counts = new Map<QuestionCategory, number>();
    allQuestions.filter(isAnswerable).forEach((q) => counts.set(q.category, (counts.get(q.category) ?? 0) + 1));
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [allQuestions]);

  useEffect(() => {
    // Deep links from the hub: ?mode=mistakes | test-day | topic&category=…
    const params = new URLSearchParams(window.location.search);
    const m = params.get("mode");
    if (m === "practice" || m === "test-day" || m === "topic" || m === "mistakes") setMode(m);
    const c = params.get("category");
    setResumable(loadSession());
    // Never auto-start the timed test-day mode: starting its clock must be a deliberate tap.
    if (params.get("start") === "1" && m !== "test-day") {
      autoStartRef.current = true;
      params.delete("start");
      const qs = params.toString();
      window.history.replaceState(null, "", window.location.pathname + (qs ? `?${qs}` : ""));
    }
    loadQuestions()
      .then((q) => {
        setAllQuestions(q);
        setMistakes(mistakeIds(getOutcomes()).filter((id) => q.some((x) => x.id === id && isAnswerable(x))));
        if (c && q.some((x) => x.category === c)) setCategory(c as QuestionCategory);
        setLoading(false);
      })
      .catch(() => {
        setError("Failed to load questions. Please refresh the page.");
        setLoading(false);
      });
  }, []);

  // Persist the running session after every change.
  useEffect(() => {
    if (session && view === "in-progress") saveSession(session);
  }, [session, view]);

  // Clock tick for timed sessions.
  useEffect(() => {
    if (view !== "in-progress" || !session?.deadline) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [view, session?.deadline]);

  const scrollTop = () => topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });

  const finish = useCallback(
    (s: ExamSession) => {
      const qs = s.questionIds.map((id) => byId.get(id)).filter((q): q is Question => Boolean(q));
      const questionResults: QuestionResult[] = qs.map((q, i) => {
        const selected = s.answers[i] || "";
        const correct = q.options.find((o) => o.is_correct)?.key || "";
        return { questionId: q.id, selectedKey: selected, correctKey: correct, isCorrect: selected === correct };
      });
      setResults(questionResults);
      recordOutcomes(questionResults.filter((r) => r.selectedKey));
      setMistakes(mistakeIds(getOutcomes()));

      // Only full exams feed exam history (and the readiness score); drills don't.
      if (s.mode === "practice" || s.mode === "test-day") {
        const correctCount = questionResults.filter((r) => r.isCorrect).length;
        const attempt: ExamAttempt = {
          id: `exam-${Date.now()}`,
          date: new Date().toISOString(),
          region,
          totalQuestions: qs.length,
          correctCount,
          passed: correctCount >= Math.ceil((passingScore / questionsPerExam) * qs.length),
          questionResults,
        };
        saveExamAttempt(attempt);
      }
      clearSession();
      setResumable(null);
      setView("complete");
      scrollTop();
    },
    [byId, region, passingScore, questionsPerExam],
  );

  // Auto-submit when the test-day clock runs out.
  const remaining = session ? secondsLeft(session.deadline, now) : null;
  useEffect(() => {
    if (view === "in-progress" && session && remaining === 0) finish(session);
  }, [remaining, view, session, finish]);

  const start = useCallback(
    (m: ExamMode) => {
      let ids: string[];
      if (m === "topic") {
        if (!category) return;
        ids = allQuestions.filter((q) => q.category === category && isAnswerable(q)).map((q) => q.id);
        ids = ids.sort(() => Math.random() - 0.5);
      } else if (m === "mistakes") {
        ids = mistakes.slice(0, 25);
      } else {
        ids = generateExam(allQuestions, questionsPerExam).map((q) => q.id);
      }
      if (!ids.length) return;
      const s: ExamSession = {
        mode: m,
        questionIds: ids,
        answers: {},
        currentIndex: 0,
        revealed: false,
        startedAt: Date.now(),
        deadline: m === "test-day" ? Date.now() + timeLimitMinutes * 60_000 : null,
        category: m === "topic" ? category : null,
      };
      setSession(s);
      setResults([]);
      setReviewIndex(null);
      setNow(Date.now());
      setView("in-progress");
      scrollTop();
    },
    [allQuestions, category, mistakes, questionsPerExam, timeLimitMinutes],
  );

  // Deep-link auto-start, once the bank is loaded. An unfinished exam wins: the
  // ready screen then leads with "Pick up where you left off".
  useEffect(() => {
    if (loading || !autoStartRef.current || view !== "ready") return;
    autoStartRef.current = false;
    // Set by the inline script in exam.astro to hide the picker until now.
    delete document.documentElement.dataset.autostart;
    if (!resumable) start(mode);
  }, [loading, view, resumable, mode, start]);

  useEffect(() => {
    if (loading || !queued) return;
    setQueued(false);
    if (view === "ready") start(mode);
  }, [loading, queued, view, mode, start]);

  const resume = () => {
    if (!resumable) return;
    setSession(resumable);
    setMode(resumable.mode);
    setNow(Date.now());
    setView("in-progress");
  };

  const discardResume = () => {
    clearSession();
    setResumable(null);
  };

  const testDay = session?.mode === "test-day";

  const select = useCallback(
    (key: string) => {
      setSession((s) => {
        if (!s || (s.revealed && s.mode !== "test-day")) return s;
        const next = { ...s, answers: { ...s.answers, [s.currentIndex]: key } };
        // Practice modes reveal the answer immediately; test-day just records it.
        if (s.mode !== "test-day") next.revealed = true;
        return next;
      });
    },
    [],
  );

  const goNext = useCallback(() => {
    if (!session) return;
    if (session.currentIndex >= session.questionIds.length - 1) {
      finish(session);
      return;
    }
    setSession({ ...session, currentIndex: session.currentIndex + 1, revealed: false });
    scrollTop();
  }, [session, finish]);

  const goPrev = useCallback(() => {
    if (!session || session.currentIndex === 0) return;
    setSession({ ...session, currentIndex: session.currentIndex - 1, revealed: false });
  }, [session]);

  // Keyboard: 1/2/3 or A/B/C answer, Enter or → next, ← previous (test-day).
  useEffect(() => {
    if (view !== "in-progress" || !session) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target && /^(INPUT|SELECT|TEXTAREA)$/.test(target.tagName)) return;
      const q = examQuestions[session.currentIndex];
      if (!q) return;
      const k = e.key.toLowerCase();
      const idx = ["1", "2", "3", "4"].indexOf(k) >= 0 ? Number(k) - 1 : ["a", "b", "c", "d"].indexOf(k);
      if (idx >= 0 && idx < q.options.length) {
        e.preventDefault();
        select(q.options[idx].key);
        return;
      }
      const answered = Boolean(session.answers[session.currentIndex]);
      if ((k === "enter" || k === "arrowright") && (session.revealed || (testDay && answered))) {
        e.preventDefault();
        goNext();
      } else if (k === "arrowleft" && testDay) {
        e.preventDefault();
        goPrev();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [view, session, examQuestions, select, goNext, goPrev, testDay]);

  const handleReviewQuestion = (index: number) => {
    setReviewIndex(index);
    setAiExplanation(null);
    setAiError(null);
    setView("review");
    scrollTop();
  };

  const handleAiExplain = async (q: Question, userAnswer: string) => {
    setAiLoading(true);
    setAiError(null);
    try {
      const correctOpt = q.options.find((o) => o.is_correct);
      const res = await fetch("/api/ai/explain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          questionText: q.question_translated,
          options: q.options.map((o) => ({ key: o.key, text: o.text_translated, isCorrect: o.is_correct })),
          userAnswer,
          correctAnswer: correctOpt?.key || "",
          existingExplanation: q.explanation_en,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Request failed");
      setAiExplanation(data.explanation);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : "AI explanation unavailable.");
    } finally {
      setAiLoading(false);
    }
  };

  if (error) {
    return (
      <div className="card text-center py-12">
        <div className="text-error">{error}</div>
      </div>
    );
  }

  // ---------- Ready: pick a mode ----------
  if (view === "ready") {
    const pct = Math.round((passingScore / questionsPerExam) * 100);
    const topicCount = category ? categories.find(([c]) => c === category)?.[1] ?? 0 : 0;
    const disabled =
      (mode === "topic" && !category) || (mode === "mistakes" && mistakes.length === 0);

    return (
      <div ref={topRef} className="space-y-5 pb-24 sm:pb-0 in-data-autostart:invisible">
        {resumable && (
          <div className="card border-navy/30 bg-navy/[0.03] flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
            <div>
              <p className="font-semibold text-navy">Pick up where you left off</p>
              <p className="text-sm text-text-secondary">
                {MODE_COPY[resumable.mode].title} · {Object.keys(resumable.answers).length} of{" "}
                {resumable.questionIds.length} answered
              </p>
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={discardResume} className="btn-ghost text-sm py-2 px-4">
                Discard
              </button>
              <button type="button" onClick={resume} className="btn-primary text-sm py-2 px-5">
                Resume
              </button>
            </div>
          </div>
        )}

        <div className="grid sm:grid-cols-2 gap-3" role="radiogroup" aria-label="Exam mode">
          {(Object.keys(MODE_COPY) as ExamMode[]).map((m) => {
            const active = mode === m;
            const badge =
              m === "mistakes" ? `${mistakes.length}` : m === "practice" || m === "test-day" ? `${questionsPerExam} Q` : null;
            return (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setMode(m)}
                className={`card text-left p-4 border-2 transition-all ${
                  active ? "border-navy shadow-md" : "border-border hover:border-navy-light"
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="font-semibold text-navy">{MODE_COPY[m].title}</span>
                  {badge && (
                    <span className="text-xs rounded-full bg-surface border border-border px-2 py-0.5 text-text-muted">
                      {badge}
                    </span>
                  )}
                </div>
                <p className="text-sm text-text-secondary leading-snug">{MODE_COPY[m].blurb}</p>
              </button>
            );
          })}
        </div>

        <div className="card space-y-4">
          {mode === "topic" && (
            <div>
              <label htmlFor="topic" className="text-sm font-medium text-navy block mb-1.5">
                Topic
              </label>
              <select
                id="topic"
                value={category}
                onChange={(e) => setCategory(e.target.value as QuestionCategory)}
                className="w-full sm:w-80 h-11 rounded-lg border border-border bg-surface-white px-3"
              >
                <option value="">Choose a topic…</option>
                {categories.map(([c, n]) => (
                  <option key={c} value={c}>
                    {categoryDisplayName(c)} ({n})
                  </option>
                ))}
              </select>
            </div>
          )}

          {mode === "mistakes" && !loading && mistakes.length === 0 && (
            <p className="text-sm text-text-secondary">
              No mistakes on record yet. Take a practice exam first — anything you miss lands here.
            </p>
          )}

          <ul className="text-sm text-text-secondary space-y-1">
            {(mode === "practice" || mode === "test-day") && (
              <li>
                {questionsPerExam} random questions from the {bankSize}-question bank · pass mark {passingScore}/
                {questionsPerExam} ({pct}%)
              </li>
            )}
            {mode === "test-day" && <li>{timeLimitMinutes}-minute timer — the exam submits itself when time runs out</li>}
            {mode === "topic" && category && <li>{topicCount} questions on {categoryDisplayName(category)}</li>}
            <li className="hidden sm:block">
              Keyboard: <span className="kbd">1</span> <span className="kbd">2</span> <span className="kbd">3</span> to
              answer, <span className="kbd">Enter</span> for next
            </li>
          </ul>

          {mode !== "test-day" && (
            <div className="flex flex-wrap items-center gap-3">
              <BilingualToggle mode={displayMode} onChange={setDisplayMode} />
              <VoiceSettings />
            </div>
          )}

          <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface-white/95 px-4 py-3 backdrop-blur sm:static sm:z-auto sm:border-0 sm:bg-transparent sm:p-0 sm:backdrop-blur-none">
            <button
              type="button"
              onClick={() => (loading ? setQueued(true) : start(mode))}
              disabled={disabled || queued}
              className="btn-primary w-full text-lg px-10 sm:w-auto disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {queued ? "Loading questions…" : mode === "test-day" ? "Start the clock" : `Start: ${MODE_COPY[mode].title.toLowerCase()}`}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ---------- Review one question from results ----------
  if (view === "review" && reviewIndex !== null) {
    const q = examQuestions[reviewIndex];
    const userAnswer = session?.answers[reviewIndex] || "";
    const wasWrong = userAnswer !== q.options.find((o) => o.is_correct)?.key;
    return (
      <div ref={topRef} className="max-w-4xl mx-auto">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <button type="button" onClick={() => setView("complete")} className="btn-ghost text-sm px-3">
            ← Back to results
          </button>
          <BilingualToggle mode={displayMode} onChange={setDisplayMode} />
        </div>
        <QuestionCard
          question={q}
          displayMode={displayMode}
          selectedKey={userAnswer}
          showAnswer
          onSelect={() => {}}
          questionNumber={reviewIndex + 1}
          totalQuestions={examQuestions.length}
        />
        {wasWrong && (
          <div className="mt-4">
            {aiExplanation ? (
              <div className="card p-4 bg-navy/5 border-navy/10">
                <h4 className="text-xs font-semibold text-navy uppercase tracking-wider mb-2">AI study coach</h4>
                <p className="text-sm text-text-primary leading-relaxed">{aiExplanation}</p>
              </div>
            ) : (
              <div className="text-center">
                <button
                  type="button"
                  onClick={() => handleAiExplain(q, userAnswer)}
                  disabled={aiLoading}
                  className="btn-secondary text-sm py-2 px-4"
                >
                  {aiLoading ? (
                    <span className="flex items-center gap-2">
                      <span className="inline-block w-4 h-4 border-2 border-navy/30 border-t-navy rounded-full animate-spin" />
                      Explaining…
                    </span>
                  ) : (
                    "Explain it differently (AI)"
                  )}
                </button>
                {aiError && <p className="text-xs text-error mt-2">{aiError}</p>}
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  // ---------- In progress ----------
  if (view === "in-progress" && session) {
    const q = examQuestions[session.currentIndex];
    if (!q) return null;
    const answeredCount = Object.keys(session.answers).length;
    const correctSoFar = Object.entries(session.answers).filter(([i, key]) => {
      const qq = examQuestions[Number(i)];
      return qq && key === qq.options.find((o) => o.is_correct)?.key;
    }).length;
    const selected = session.answers[session.currentIndex] || null;
    const isLast = session.currentIndex === session.questionIds.length - 1;
    const drillPass = Math.ceil((passingScore / questionsPerExam) * session.questionIds.length);

    return (
      <div ref={topRef}>
        <StickyProgress
          current={answeredCount}
          total={session.questionIds.length}
          correctCount={correctSoFar}
          passingScore={drillPass}
          hideScore={testDay}
          clock={remaining !== null ? formatClock(remaining) : null}
          lowTime={remaining !== null && remaining < 120}
          position={session.currentIndex + 1}
        />

        <div className="max-w-4xl mx-auto py-6 pb-28 sm:pb-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm font-medium text-text-secondary">
              {MODE_COPY[session.mode].title}
              {session.category && ` · ${categoryDisplayName(session.category as QuestionCategory)}`}
            </span>
            {!testDay && (
              <div className="flex flex-wrap items-center gap-2">
                {/* Phones: voice is chosen on the start screen; keep the question near the top. */}
                <span className="hidden sm:contents">
                  <VoiceSettings />
                </span>
                <BilingualToggle mode={displayMode} onChange={setDisplayMode} />
              </div>
            )}
          </div>

          <QuestionCard
            question={q}
            displayMode={displayMode}
            selectedKey={selected}
            showAnswer={!testDay && session.revealed}
            onSelect={select}
            questionNumber={session.currentIndex + 1}
            totalQuestions={session.questionIds.length}
            testDay={testDay}
          />

          {/* Phones: the action bar is pinned to the bottom so "Next" is never a scroll away. */}
          {(testDay || session.revealed) && (
            <div className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-between gap-3 border-t border-border bg-surface-white/95 px-4 py-3 backdrop-blur sm:static sm:z-auto sm:mt-5 sm:border-0 sm:bg-transparent sm:p-0 sm:backdrop-blur-none">
              {testDay ? (
                <button
                  type="button"
                  onClick={goPrev}
                  disabled={session.currentIndex === 0}
                  className="btn-ghost px-4 disabled:opacity-40"
                >
                  ← Anterior
                </button>
              ) : (
                <span />
              )}
              {(testDay ? Boolean(selected) : session.revealed) && (
                <button type="button" onClick={goNext} className="btn-primary flex-1 sm:flex-none">
                  {isLast ? (testDay ? "Terminar examen" : "See results") : testDay ? "Siguiente →" : "Next question →"}
                </button>
              )}
            </div>
          )}
          {testDay && (
            <p className="mt-4 text-center text-xs text-text-muted">
              Test-day mode is Spanish only on purpose. Unsure of a word? Finish first — every question is reviewed with
              translations at the end.
            </p>
          )}
        </div>
      </div>
    );
  }

  // ---------- Complete ----------
  const total = examQuestions.length;
  return (
    <div ref={topRef} className="max-w-4xl mx-auto py-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <button type="button" onClick={() => setView("ready")} className="btn-ghost text-sm px-3">
          ← All modes
        </button>
        <BilingualToggle mode={displayMode} onChange={setDisplayMode} />
      </div>
      <ScoreDisplay
        results={results}
        questions={examQuestions}
        passingScore={Math.ceil((passingScore / questionsPerExam) * total)}
        totalQuestions={total}
        displayMode={displayMode}
        onRestart={() => start(session?.mode ?? "practice")}
        onReviewQuestion={handleReviewQuestion}
      />
    </div>
  );
}
