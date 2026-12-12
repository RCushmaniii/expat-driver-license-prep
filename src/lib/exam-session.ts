/**
 * Exam-session persistence and per-question outcome history (localStorage).
 *
 * - A running exam is saved after every answer, so a refresh, a closed tab or a
 *   phone call mid-exam no longer loses the run.
 * - Every answered question records its latest outcome. "Mistakes" are the
 *   questions whose most recent answer was wrong — answering one correctly
 *   (in any mode) clears it.
 *
 * Kept separate from progress-store.ts so its schema (and the future Supabase
 * migration) is untouched.
 */
import { requestPersistentStorageQuietly } from "./persist-storage";

export type ExamMode = "practice" | "test-day" | "topic" | "mistakes";

export interface ExamSession {
  mode: ExamMode;
  questionIds: string[];
  answers: Record<number, string>;
  currentIndex: number;
  /** Practice/drill modes reveal the answer after each question. */
  revealed: boolean;
  startedAt: number;
  /** Epoch ms when a timed (test-day) session auto-submits. */
  deadline: number | null;
  category: string | null;
}

export interface Outcome {
  correct: boolean;
  at: number;
}

const SESSION_KEY = "expatdrive:exam-session";
const OUTCOMES_KEY = "expatdrive:question-outcomes";
/** Sessions older than this are discarded rather than offered for resume. */
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 3;

function readJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    requestPersistentStorageQuietly();
  } catch {
    /* storage full or blocked */
  }
}

export function isValidSession(s: unknown, now = Date.now()): s is ExamSession {
  if (!s || typeof s !== "object") return false;
  const x = s as ExamSession;
  return (
    Array.isArray(x.questionIds) &&
    x.questionIds.length > 0 &&
    typeof x.currentIndex === "number" &&
    x.currentIndex >= 0 &&
    x.currentIndex < x.questionIds.length &&
    typeof x.answers === "object" &&
    x.answers !== null &&
    typeof x.startedAt === "number" &&
    now - x.startedAt < SESSION_TTL_MS
  );
}

export function loadSession(): ExamSession | null {
  if (typeof window === "undefined") return null;
  const s = readJson<ExamSession>(SESSION_KEY);
  if (!isValidSession(s)) {
    if (s) clearSession();
    return null;
  }
  return s;
}

export function saveSession(s: ExamSession): void {
  writeJson(SESSION_KEY, s);
}

export function clearSession(): void {
  try {
    localStorage.removeItem(SESSION_KEY);
  } catch {
    /* ignore */
  }
}

export function getOutcomes(): Record<string, Outcome> {
  if (typeof window === "undefined") return {};
  return readJson<Record<string, Outcome>>(OUTCOMES_KEY) ?? {};
}

export function recordOutcomes(results: Array<{ questionId: string; isCorrect: boolean }>, at = Date.now()): void {
  const all = getOutcomes();
  for (const r of results) all[r.questionId] = { correct: r.isCorrect, at };
  writeJson(OUTCOMES_KEY, all);
}

/** Question ids whose most recent answer was wrong, most recent first. */
export function mistakeIds(outcomes: Record<string, Outcome>): string[] {
  return Object.entries(outcomes)
    .filter(([, o]) => !o.correct)
    .sort((a, b) => b[1].at - a[1].at)
    .map(([id]) => id);
}

/** Remaining seconds for a timed session, never negative. */
export function secondsLeft(deadline: number | null, now = Date.now()): number | null {
  if (deadline === null) return null;
  return Math.max(0, Math.round((deadline - now) / 1000));
}

export function formatClock(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}
