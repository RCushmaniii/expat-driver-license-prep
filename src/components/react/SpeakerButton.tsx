import type { KeyboardEvent, MouseEvent } from "react";
import { usePronounce } from "@lib/use-pronounce";

interface Props {
  text: string;
  size?: "sm" | "md";
  /** Visible label next to the icon (e.g. "Listen"). Icon-only when omitted. */
  label?: string;
  /**
   * Render as a <span role="button"> instead of a <button>. Required when the
   * speaker sits inside another button (sign cards, answer options) — nested
   * <button> elements are invalid HTML and break React hydration.
   */
  nested?: boolean;
  className?: string;
}

/**
 * Plays `text` in Mexican Spanish. Self-contained: shares one player with every
 * other SpeakerButton through usePronounce, so only the clip that is playing
 * animates, and tapping it again stops it.
 */
export default function SpeakerButton({ text, size = "sm", label, nested = false, className = "" }: Props) {
  const { speak, prefetch, speakingText, isSupported } = usePronounce();
  if (!isSupported || !text) return null;

  const playing = speakingText === text;
  const px = size === "sm" ? "w-4 h-4" : "w-5 h-5";
  const onClick = (e: MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    speak(text);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") {
      e.stopPropagation();
      e.preventDefault();
      speak(text);
    }
  };

  const classes = `inline-flex items-center justify-center gap-1 rounded-md shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy ${
    playing ? "text-navy" : "text-navy/55 hover:text-navy"
  } ${label ? "px-2 py-1 text-xs font-medium border border-border hover:border-navy/40 bg-surface-white" : "p-3 -m-2"} ${className}`;

  const icon = playing ? (
    <span className={`${px} flex items-end justify-center gap-[2px]`} aria-hidden="true">
      <span className="w-[3px] bg-current rounded-sm animate-[eq_0.9s_ease-in-out_infinite]" style={{ height: "60%" }} />
      <span className="w-[3px] bg-current rounded-sm animate-[eq_0.9s_ease-in-out_0.15s_infinite]" style={{ height: "100%" }} />
      <span className="w-[3px] bg-current rounded-sm animate-[eq_0.9s_ease-in-out_0.3s_infinite]" style={{ height: "40%" }} />
    </span>
  ) : (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className={px} aria-hidden="true">
      <path d="M13.5 4.06c0-1.336-1.616-2.005-2.56-1.06l-4.5 4.5H4.508c-1.141 0-2.318.664-2.66 1.905A9.76 9.76 0 0 0 1.5 12c0 .898.121 1.768.35 2.595.341 1.24 1.518 1.905 2.659 1.905h1.93l4.5 4.5c.945.945 2.561.276 2.561-1.06V4.06ZM18.584 5.106a.75.75 0 0 1 1.06 0c3.808 3.807 3.808 9.98 0 13.788a.75.75 0 0 1-1.06-1.06 8.25 8.25 0 0 0 0-11.668.75.75 0 0 1 0-1.06Z" />
      <path d="M15.932 7.757a.75.75 0 0 1 1.061 0 6 6 0 0 1 0 8.486.75.75 0 0 1-1.06-1.061 4.5 4.5 0 0 0 0-6.364.75.75 0 0 1 0-1.06Z" />
    </svg>
  );

  const common = {
    onClick,
    onMouseEnter: () => prefetch(text),
    onFocus: () => prefetch(text),
    className: classes,
    "aria-label": playing ? "Stop audio" : `Listen in Spanish: ${text}`,
    "aria-pressed": playing,
  };

  return nested ? (
    <span role="button" tabIndex={0} onKeyDown={onKeyDown} {...common}>
      {icon}
      {label && <span>{label}</span>}
    </span>
  ) : (
    <button type="button" {...common}>
      {icon}
      {label && <span>{label}</span>}
    </button>
  );
}
