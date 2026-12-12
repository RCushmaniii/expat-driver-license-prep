/**
 * Picks the single most useful next study action from local progress, so the
 * hub can say "do this next" instead of showing six equal tiles.
 */

export interface StudySnapshot {
  totalExams: number;
  /** Scores (0–1) of recent full exams, newest first. */
  recentScores: number[];
  cardsDue: number;
  cardsStudied: number;
  mistakes: number;
  trapWordsQuizzed?: boolean;
}

export interface NextAction {
  id: "first-exam" | "mistakes" | "flashcards" | "test-day" | "practice" | "trap-words";
  title: string;
  detail: string;
  href: string;
  cta: string;
}

const BASE = "/countries/mexico/jalisco";

export function recommendNext(s: StudySnapshot): NextAction[] {
  const actions: NextAction[] = [];

  if (s.totalExams === 0) {
    actions.push({
      id: "first-exam",
      title: "Find out where you stand",
      detail: "Take one practice exam. It takes about 10 minutes and shows exactly what to study.",
      href: `${BASE}/exam?mode=practice&start=1`,
      cta: "Start a practice exam",
    });
    actions.push({
      id: "trap-words",
      title: "Learn the 16 trap words",
      detail: "Small Spanish words like sólo and salvo decide many answers. Five minutes.",
      href: `${BASE}/trap-words`,
      cta: "Learn trap words",
    });
    return actions;
  }

  if (s.mistakes > 0) {
    actions.push({
      id: "mistakes",
      title: `Fix ${s.mistakes} question${s.mistakes === 1 ? "" : "s"} you missed`,
      detail: "Answer each one correctly and it leaves the list.",
      href: `${BASE}/exam?mode=mistakes&start=1`,
      cta: "Fix my mistakes",
    });
  }

  if (s.cardsDue > 0) {
    actions.push({
      id: "flashcards",
      title: `${s.cardsDue} flashcard${s.cardsDue === 1 ? "" : "s"} due for review`,
      detail: "Spaced repetition brings back what you're about to forget.",
      href: `${BASE}/study`,
      cta: "Review flashcards",
    });
  }

  const lastThree = s.recentScores.slice(0, 3);
  const consistent = lastThree.length === 3 && lastThree.every((x) => x >= 0.9);
  if (consistent) {
    actions.push({
      id: "test-day",
      title: "You're scoring 90%+ — try a test-day run",
      detail: "Spanish only, exact exam wording, timed, no hints. If you pass this, you're ready.",
      href: `${BASE}/exam?mode=test-day`,
      cta: "Start test-day simulation",
    });
  } else {
    actions.push({
      id: "practice",
      title: "Take another practice exam",
      detail: "Aim for three in a row at 90% or better before test day.",
      href: `${BASE}/exam?mode=practice&start=1`,
      cta: "Practice exam",
    });
  }

  return actions.slice(0, 3);
}
