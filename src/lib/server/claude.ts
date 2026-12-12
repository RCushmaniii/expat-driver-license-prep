import type Anthropic from "@anthropic-ai/sdk";

/**
 * Model and request shape shared by the AI study routes.
 *
 * Haiku 5.5 thinks adaptively by default and its thinking counts toward
 * max_tokens, so the cap leaves headroom above the ~100-word answer and effort
 * is pinned to "low" (these are short, well-specified prompts).
 */
export const STUDY_MODEL = "claude-haiku-5-5";
export const STUDY_MAX_TOKENS = 1024;
export const STUDY_EFFORT = "low" as const;

/** Joins the text blocks of a response; thinking blocks are skipped. */
export function responseText(message: Anthropic.Message): string {
  return message.content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("")
    .trim();
}
