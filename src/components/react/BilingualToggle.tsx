import type { DisplayMode } from "@lib/types";

interface Props {
  mode: DisplayMode;
  onChange: (mode: DisplayMode) => void;
}

// "official" is the stored value for the word-for-word translation (kept for
// localStorage/back-compat). It is NOT a government translation — the label
// says "Literal" so nobody mistakes it for one.
const options: { value: DisplayMode; label: string; hint: string }[] = [
  { value: "spanish", label: "Español", hint: "Spanish only — exactly what you'll read on the exam" },
  { value: "english", label: "English", hint: "Spanish with a clear, natural English translation" },
  { value: "official", label: "Literal", hint: "Spanish with a word-for-word English translation, to map the Spanish structure" },
];

export default function BilingualToggle({ mode, onChange }: Props) {
  return (
    <div
      className="inline-flex rounded-lg border border-border bg-surface-white p-1"
      role="radiogroup"
      aria-label="Translation display"
    >
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          role="radio"
          aria-checked={mode === opt.value}
          title={opt.hint}
          onClick={() => onChange(opt.value)}
          className={`min-h-10 px-3.5 text-sm font-medium rounded-md transition-colors ${
            mode === opt.value ? "bg-navy text-white" : "text-text-secondary hover:text-navy"
          }`}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}
