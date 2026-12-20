import { useEffect, useState } from "react";
import { getStats, getExamHistory } from "@lib/progress-store";
import { getOutcomes, mistakeIds, loadSession, type ExamSession } from "@lib/exam-session";
import { recommendNext, type NextAction } from "@lib/next-step";

/**
 * "Your next step" panel for the region hub. Everything is read from this
 * browser's localStorage. This card sends nothing anywhere.
 */
/** What a first-time visitor sees; also holds the card's height until saved progress is read. */
const FIRST_VISIT = recommendNext({ totalExams: 0, recentScores: [], cardsDue: 0, cardsStudied: 0, mistakes: 0 });

export default function NextStep() {
  const [loaded, setLoaded] = useState(false);
  const [actions, setActions] = useState<NextAction[]>(FIRST_VISIT);
  const [summary, setSummary] = useState<string | null>(null);
  const [resume, setResume] = useState<ExamSession | null>(null);

  useEffect(() => {
    const stats = getStats();
    const history = getExamHistory();
    const recentScores = [...history]
      .reverse()
      .map((e) => (e.totalQuestions ? e.correctCount / e.totalQuestions : 0));
    const mistakes = mistakeIds(getOutcomes()).length;
    setActions(
      recommendNext({
        totalExams: stats.totalExams,
        recentScores,
        cardsDue: stats.cardsDue,
        cardsStudied: stats.cardsStudied,
        mistakes,
      }),
    );
    if (stats.totalExams > 0) {
      const last = recentScores[0];
      setSummary(
        `${stats.totalExams} exam${stats.totalExams === 1 ? "" : "s"} taken · last score ${Math.round(last * 100)}% · ${stats.cardsStudied} flashcards studied`,
      );
    }
    setResume(loadSession());
    setLoaded(true);
  }, []);

  // An unfinished exam is always the next step; the usual recommendation moves into the list below.
  const [primary, ...rest] = actions;
  const listed = resume ? actions.filter((a) => a.id !== "first-exam" && a.id !== "practice") : rest;
  const answered = resume ? Object.keys(resume.answers).length : 0;

  return (
    <section className={`card border-navy/20 ${loaded ? "" : "invisible"}`} aria-labelledby="next-step-heading">
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
        <h2 id="next-step-heading" className="text-xl font-bold text-navy">
          Your next step
        </h2>
        {summary && <p className="text-xs text-text-muted">{summary}</p>}
      </div>

      {resume ? (
        <div className="flex flex-col sm:flex-row sm:items-center gap-4 justify-between">
          <div>
            <p className="font-semibold text-navy text-lg leading-snug">Finish your exam</p>
            <p className="text-sm text-text-secondary mt-1">
              {answered} of {resume.questionIds.length} questions answered. It picks up exactly where you stopped.
            </p>
          </div>
          <a href="/countries/mexico/jalisco/exam" className="btn-primary shrink-0">
            Resume exam
          </a>
        </div>
      ) : (
        <div className="flex flex-col sm:flex-row sm:items-center gap-4 justify-between">
          <div>
            <p className="font-semibold text-navy text-lg leading-snug">{primary.title}</p>
            <p className="text-sm text-text-secondary mt-1">{primary.detail}</p>
          </div>
          <a href={primary.href} className="btn-primary shrink-0">
            {primary.cta}
          </a>
        </div>
      )}

      {listed.length > 0 && (
        <ul className="mt-4 pt-4 border-t border-border divide-y divide-border">
          {listed.map((a) => (
            <li key={a.id}>
              <a href={a.href} className="flex items-center justify-between gap-3 py-2.5 group">
                <span>
                  <span className="text-sm font-medium text-navy group-hover:text-navy-light">{a.title}</span>
                  <span className="block text-xs text-text-muted">{a.detail}</span>
                </span>
                <span className="text-navy-light text-sm shrink-0" aria-hidden="true">
                  →
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}

      <p className="mt-4 pt-3 border-t border-border text-xs text-text-muted">
        Your progress is saved on this device.{" "}
        <a href="/progress#backup" className="font-medium text-navy-light underline underline-offset-2 hover:text-navy">
          Move it to another device
        </a>
      </p>
    </section>
  );
}
