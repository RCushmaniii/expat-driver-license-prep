import { useState } from "react";
import { clearLocalProgress } from "@lib/progress-transfer";

/**
 * Erases everything ExpatDrive keeps in this browser. It sits below the backup
 * card, outside the dashboard, so it is there whatever has been saved (an
 * unfinished first exam used to leave no way to erase it) and nothing jumps.
 */
export default function ClearData() {
  const [confirming, setConfirming] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  function erase() {
    setConfirming(false);
    if (clearLocalProgress()) {
      setNotice({ ok: true, text: "Everything is erased. Reloading…" });
      setTimeout(() => window.location.reload(), 600);
    } else {
      setNotice({ ok: false, text: "This browser blocked erasing. Clear this site's data in your browser settings instead." });
    }
  }

  return (
    <section className="card" aria-labelledby="clear-heading">
      <h2 id="clear-heading" className="text-lg font-bold text-navy">
        Erase your study data
      </h2>
      <p className="mt-1 mb-4 text-sm text-text-secondary">
        Your study data is stored in this browser. If you ask for AI help, the question and your answer, or your
        scores, are sent to write it. See the{" "}
        <a href="/privacy" className="text-navy-light underline underline-offset-2 hover:text-navy">
          privacy policy
        </a>
        .
      </p>
      {confirming ? (
        <div className="flex flex-wrap items-center gap-3">
          <span id="erase-warning" className="text-sm text-error font-medium">
            This permanently erases your exams, answers, flashcards, vocabulary and settings on this device.
          </span>
          <button type="button" onClick={erase} className="btn bg-error text-white hover:bg-error/90 text-sm py-2 px-4">
            Erase everything
          </button>
          <button
            type="button"
            autoFocus
            aria-describedby="erase-warning"
            onClick={() => setConfirming(false)}
            className="btn-ghost text-sm py-2 px-4"
          >
            Cancel
          </button>
        </div>
      ) : (
        <button type="button" onClick={() => setConfirming(true)} className="min-h-11 text-sm text-error hover:underline">
          Clear all study data
        </button>
      )}
      {notice && (
        <p role="status" className={`mt-4 text-sm ${notice.ok ? "text-success" : "text-error"}`}>
          {notice.text}
        </p>
      )}
    </section>
  );
}
