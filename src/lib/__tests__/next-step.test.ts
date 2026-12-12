import { describe, it, expect } from "vitest";
import { recommendNext } from "../next-step";

const base = { totalExams: 0, recentScores: [], cardsDue: 0, cardsStudied: 0, mistakes: 0 };

describe("recommendNext", () => {
  it("sends a brand-new learner to a first practice exam", () => {
    const a = recommendNext(base);
    expect(a[0].id).toBe("first-exam");
    expect(a[0].href).toContain("mode=practice");
  });

  it("puts mistakes first once there is history", () => {
    const a = recommendNext({ ...base, totalExams: 2, recentScores: [0.7, 0.6], mistakes: 5, cardsDue: 3 });
    expect(a.map((x) => x.id)).toEqual(["mistakes", "flashcards", "practice"]);
    expect(a[0].title).toBe("Fix 5 questions you missed");
  });

  it("suggests test-day only after three 90%+ exams in a row", () => {
    expect(recommendNext({ ...base, totalExams: 3, recentScores: [0.95, 0.9, 1] }).at(-1)?.id).toBe("test-day");
    expect(recommendNext({ ...base, totalExams: 3, recentScores: [0.95, 0.85, 1] }).at(-1)?.id).toBe("practice");
  });

  it("never returns more than three actions", () => {
    expect(recommendNext({ ...base, totalExams: 4, recentScores: [1, 1, 1], mistakes: 1, cardsDue: 9 }).length).toBeLessThanOrEqual(3);
  });

  it("singular wording for one item", () => {
    expect(recommendNext({ ...base, totalExams: 1, recentScores: [0.8], mistakes: 1 })[0].title).toBe("Fix 1 question you missed");
  });
});
