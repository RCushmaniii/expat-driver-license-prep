import type { DisplayMode, Question } from "@lib/types";
import SpeakerButton from "./SpeakerButton";

type Option = Question["options"][0];

/** Visual state of one answer: before answering, chosen, or after the reveal. */
export type OptionState = "idle" | "selected" | "correct" | "wrong" | "dimmed";

export function optionTranslation(opt: Option, mode: DisplayMode): string | null {
  if (mode === "english") return opt.text_translated;
  if (mode === "official") return opt.text_official_en;
  return null;
}

export const OPTION_TONE: Record<OptionState, string> = {
  idle: "border-border bg-surface-white",
  selected: "border-navy bg-surface",
  correct: "border-success bg-success-bg",
  wrong: "border-error bg-error-bg",
  dimmed: "border-border bg-surface-white opacity-70",
};

const BADGE: Record<OptionState, string> = {
  idle: "bg-surface text-navy border border-border",
  selected: "bg-navy text-white",
  correct: "bg-success text-white",
  wrong: "bg-error text-white",
  dimmed: "bg-surface text-navy border border-border",
};

interface Props {
  option: Option;
  mode: DisplayMode;
  state: OptionState;
  /** Test-day view hides the speaker. */
  showSpeaker?: boolean;
  /** Set when the row sits inside a button, so the speaker does not nest a button. */
  nestedSpeaker?: boolean;
  /** Right-hand extra, e.g. the keyboard-shortcut hint. */
  trailing?: React.ReactNode;
}

/**
 * The inside of one answer row: letter badge, Spanish text, translation, speaker.
 * Shared by the exam, the homepage sample and the flashcards so all three read alike.
 * The caller supplies the border box (a button in the exam, a div on a flashcard).
 */
export default function AnswerOption({ option, mode, state, showSpeaker = true, nestedSpeaker = false, trailing }: Props) {
  const english = optionTranslation(option, mode);
  return (
    <div className="flex items-start gap-3">
      <span
        className={`shrink-0 w-7 h-7 rounded-full flex items-center justify-center text-sm font-bold ${BADGE[state]}`}
        aria-hidden="true"
      >
        {option.key}
      </span>
      <div className="flex-1 min-w-0">
        <p lang="es" className="bilingual-spanish leading-snug">
          {option.text_original}
        </p>
        {english && (
          <p className={`mt-1 text-sm ${mode === "official" ? "bilingual-official" : "bilingual-english"}`}>{english}</p>
        )}
      </div>
      <div className="flex items-center gap-2 shrink-0 pt-0.5">
        {showSpeaker && <SpeakerButton text={option.text_original} nested={nestedSpeaker} />}
        {trailing}
      </div>
    </div>
  );
}
