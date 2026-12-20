import { ERASED_SIGNAL, hasLocalProgress } from "./progress-transfer";

/**
 * Keeps erased data erased. A running exam or a flashcard lives in the page's
 * memory and is saved again on the next tap, so a page that was open while the
 * student erased everything must start over instead of writing it back.
 * Loaded by the layout on every page.
 */
export function watchForErase(win: Window): void {
  // Another tab erased: clearLocalProgress() sends this signal.
  win.addEventListener("storage", (e) => {
    if (e.key === ERASED_SIGNAL && e.newValue !== null) win.location.reload();
  });

  // The Back button can bring this page back from memory, where it heard nothing.
  let hadProgress = false;
  win.addEventListener("pagehide", () => {
    hadProgress = hasLocalProgress();
  });
  win.addEventListener("pageshow", (e) => {
    if (e.persisted && hadProgress && !hasLocalProgress()) win.location.reload();
  });
}
