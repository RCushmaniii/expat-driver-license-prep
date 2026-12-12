import { describe, it, expect } from "vitest";
import { isValidSession, mistakeIds, secondsLeft, formatClock, type ExamSession } from "../exam-session";

const base: ExamSession = {
  mode: "practice",
  questionIds: ["jalisco-001", "jalisco-002"],
  answers: {},
  currentIndex: 0,
  revealed: false,
  startedAt: 1_000_000,
  deadline: null,
  category: null,
};

describe("exam session", () => {
  it("accepts a fresh session and rejects malformed or stale ones", () => {
    expect(isValidSession(base, 1_000_000 + 60_000)).toBe(true);
    expect(isValidSession({ ...base, questionIds: [] }, 1_000_000)).toBe(false);
    expect(isValidSession({ ...base, currentIndex: 5 }, 1_000_000)).toBe(false);
    expect(isValidSession(null)).toBe(false);
    expect(isValidSession(base, 1_000_000 + 1000 * 60 * 60 * 24 * 4)).toBe(false);
  });

  it("mistakes are the latest-wrong questions, newest first", () => {
    const ids = mistakeIds({
      a: { correct: false, at: 1 },
      b: { correct: true, at: 5 },
      c: { correct: false, at: 9 },
    });
    expect(ids).toEqual(["c", "a"]);
  });

  it("countdown never goes negative and formats as m:ss", () => {
    expect(secondsLeft(null)).toBeNull();
    expect(secondsLeft(1000, 5000)).toBe(0);
    expect(secondsLeft(65_000, 0)).toBe(65);
    expect(formatClock(65)).toBe("1:05");
    expect(formatClock(1800)).toBe("30:00");
  });
});
