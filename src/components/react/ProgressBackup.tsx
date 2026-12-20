import { useEffect, useRef, useState } from "react";
import {
  TransferError,
  buildPayload,
  decodeInput,
  encodeCode,
  hasStudyProgress,
  readLocalProgress,
  writeLocalProgress,
  type ProgressPayload,
} from "@lib/progress-transfer";
import { isPersisted, requestPersistentStorage } from "@lib/persist-storage";

type Notice = { kind: "ok" | "error"; text: string } | null;

/**
 * "Saved on this device" status plus moving progress to another device with a
 * transfer code or a backup file. Nothing is uploaded anywhere.
 */
export default function ProgressBackup() {
  const [hasProgress, setHasProgress] = useState<boolean | null>(null);
  const [persisted, setPersisted] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [code, setCode] = useState("");
  const [pending, setPending] = useState<ProgressPayload | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setHasProgress(hasStudyProgress(readLocalProgress()));
    void isPersisted().then(setPersisted);
  }, []);

  async function makeCode(): Promise<string> {
    return encodeCode(buildPayload(readLocalProgress()));
  }

  async function copyCode() {
    setNotice(null);
    try {
      const c = await makeCode();
      await navigator.clipboard.writeText(c);
      setNotice({
        kind: "ok",
        text: "Transfer code copied. On your other device, open getexpatdrive.com/progress, paste it under \"Restore progress\" and press Restore. Tip: send it to yourself on WhatsApp or email.",
      });
    } catch {
      setNotice({ kind: "error", text: "Couldn't copy to the clipboard. Use \"Download backup file\" instead." });
    }
  }

  function downloadFile() {
    setNotice(null);
    const payload = buildPayload(readLocalProgress());
    const blob = new Blob([JSON.stringify(payload)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `expatdrive-progress-${payload.exportedAt.slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setNotice({ kind: "ok", text: "Backup file downloaded. Open this page on your other device and choose \"Restore from file\"." });
  }

  async function stage(input: string) {
    setNotice(null);
    try {
      setPending(await decodeInput(input));
    } catch (e) {
      setPending(null);
      setNotice({ kind: "error", text: e instanceof TransferError ? e.message : "That code couldn't be read." });
    }
  }

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    if (f.size > 2_000_000) {
      setNotice({ kind: "error", text: "That file is too large to be an ExpatDrive backup." });
      return;
    }
    await stage(await f.text());
  }

  function confirmRestore() {
    if (!pending) return;
    try {
      writeLocalProgress(pending);
      setNotice({ kind: "ok", text: "Progress restored. Reloading…" });
      setTimeout(() => window.location.reload(), 600);
    } catch {
      setNotice({ kind: "error", text: "This browser blocked saving. Private browsing windows can't store progress." });
    }
    setPending(null);
  }

  async function protect() {
    const ok = await requestPersistentStorage();
    setPersisted(ok);
    setNotice(
      ok
        ? { kind: "ok", text: "Done. This browser will keep your progress unless you clear its data yourself." }
        : { kind: "error", text: "This browser didn't allow it. A transfer code or backup file is your safety net." },
    );
  }

  const exportedOn = pending?.exportedAt ? new Date(pending.exportedAt).toLocaleDateString() : null;

  return (
    <section id="backup" className="card scroll-mt-24" aria-labelledby="backup-heading">
      <h2 id="backup-heading" className="text-lg font-bold text-navy">Your progress is saved on this device</h2>
      <p className="mt-1 text-sm text-text-secondary">
        ExpatDrive remembers your exams, flashcards, mistakes and settings in this browser. No account needed, and
        this saved copy is never uploaded to us. It won't follow you to another phone or computer on its own, so move it with a
        transfer code.
      </p>

      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
        {persisted ? (
          <span className="rounded-full bg-success-bg text-success font-medium px-3 py-1">Protected from automatic cleanup</span>
        ) : (
          <button type="button" onClick={protect} className="min-h-11 rounded-lg border border-navy px-4 py-2 font-medium text-navy hover:bg-surface">
            Keep my progress safe in this browser
          </button>
        )}
      </div>

      <div className="mt-6 grid gap-6 md:grid-cols-2">
        <div>
          <h3 className="font-semibold text-navy">Move to another device</h3>
          {hasProgress === false ? (
            <p className="mt-2 text-sm text-text-muted">Nothing to move yet. Take a practice exam or study some flashcards first.</p>
          ) : (
            <div className="mt-3 flex flex-col gap-2">
              <button type="button" onClick={copyCode} className="btn-primary" disabled={!hasProgress}>
                Copy transfer code
              </button>
              <button type="button" onClick={downloadFile} className="btn-secondary" disabled={!hasProgress}>
                Download backup file
              </button>
            </div>
          )}
        </div>

        <div>
          <h3 className="font-semibold text-navy">Restore progress</h3>
          <label htmlFor="transfer-code" className="sr-only">
            Transfer code
          </label>
          <textarea
            id="transfer-code"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            rows={3}
            spellCheck={false}
            autoComplete="off"
            placeholder="Paste a transfer code (starts with ED1.)"
            className="mt-3 w-full rounded-lg border border-border px-3 py-2 text-xs font-mono text-text-primary focus:border-navy focus:ring-1 focus:ring-navy outline-none"
          />
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" onClick={() => stage(code)} className="btn-secondary py-2 text-sm" disabled={!code.trim()}>
              Restore
            </button>
            <button type="button" onClick={() => fileRef.current?.click()} className="btn-secondary py-2 text-sm">
              Restore from file
            </button>
            <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={onFile} />
          </div>
        </div>
      </div>

      {pending && (
        <div className="mt-5 rounded-lg border border-warning/40 bg-warning-bg p-4" role="alertdialog" aria-labelledby="restore-confirm">
          <p id="restore-confirm" className="text-sm font-medium text-text-primary">
            Replace the progress on this device with the backup{exportedOn ? ` from ${exportedOn}` : ""}?
          </p>
          <p className="text-xs text-text-secondary mt-1">Anything studied on this device since then is replaced.</p>
          <div className="mt-3 flex gap-2">
            <button type="button" onClick={confirmRestore} className="btn-primary py-2 text-sm">
              Replace and restore
            </button>
            <button type="button" onClick={() => setPending(null)} className="btn-secondary py-2 text-sm">
              Cancel
            </button>
          </div>
        </div>
      )}

      {notice && (
        <p role="status" className={`mt-4 text-sm ${notice.kind === "ok" ? "text-success" : "text-error"}`}>
          {notice.text}
        </p>
      )}

      <p className="mt-5 text-xs text-text-muted">
        On iPhone, Safari may clear a site's saved data after about 7 days without a visit. Adding ExpatDrive to your
        Home Screen (Share, then Add to Home Screen) or keeping a transfer code avoids losing progress.
      </p>
    </section>
  );
}
