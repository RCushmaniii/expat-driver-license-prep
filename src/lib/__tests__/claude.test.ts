import { describe, expect, it } from "vitest";
import type Anthropic from "@anthropic-ai/sdk";
import { responseText, STUDY_MAX_TOKENS, STUDY_MODEL } from "../server/claude";

const msg = (content: unknown[]) => ({ content }) as unknown as Anthropic.Message;

describe("responseText", () => {
  it("skips thinking blocks that precede the answer", () => {
    expect(
      responseText(
        msg([
          { type: "thinking", thinking: "", signature: "sig" },
          { type: "text", text: "Obey the officer. " },
        ]),
      ),
    ).toBe("Obey the officer.");
  });

  it("joins multiple text blocks", () => {
    expect(responseText(msg([{ type: "text", text: "A" }, { type: "text", text: "B" }]))).toBe("AB");
  });

  it("returns an empty string when there is no text", () => {
    expect(responseText(msg([{ type: "thinking", thinking: "", signature: "s" }]))).toBe("");
  });
});

describe("study model config", () => {
  it("uses the current Haiku with room for adaptive thinking", () => {
    expect(STUDY_MODEL).toBe("claude-haiku-5-5");
    expect(STUDY_MAX_TOKENS).toBeGreaterThanOrEqual(1024);
  });
});
