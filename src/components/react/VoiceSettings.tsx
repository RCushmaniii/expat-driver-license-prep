import { usePronounce } from "@lib/use-pronounce";

/**
 * Compact audio preferences: which Mexican Spanish voice, and slow mode.
 * Preferences are shared app-wide and remembered between visits.
 */
export default function VoiceSettings({ className = "" }: { className?: string }) {
  const { voice, setVoice, slow, setSlow, isSupported } = usePronounce();
  if (!isSupported) return null;

  return (
    <div className={`inline-flex items-center gap-2 text-xs ${className}`} aria-label="Audio settings">
      <label className="sr-only" htmlFor="voice-select">
        Voice
      </label>
      <select
        id="voice-select"
        value={voice}
        onChange={(e) => setVoice(e.target.value === "jorge" ? "jorge" : "dalia")}
        className="h-10 rounded-md border border-border bg-surface-white px-2 text-text-secondary focus-visible:outline-2 focus-visible:outline-navy"
        title="Mexican Spanish voice"
      >
        <option value="dalia">Voice: Dalia</option>
        <option value="jorge">Voice: Jorge</option>
      </select>
      <button
        type="button"
        role="switch"
        aria-checked={slow}
        onClick={() => setSlow(!slow)}
        title="Play audio slower"
        className={`h-10 rounded-md border px-2.5 font-medium transition-colors ${
          slow ? "border-navy bg-navy text-white" : "border-border bg-surface-white text-text-secondary hover:text-navy"
        }`}
      >
        Slow
      </button>
    </div>
  );
}
