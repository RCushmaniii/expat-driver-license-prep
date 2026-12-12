import { useCallback, useEffect, useState } from "react";
import type { DisplayMode } from "./types";

const KEY = "expatdrive:display-mode";

/**
 * The Español / English / Literal choice, remembered across pages and visits so
 * a learner who switches to Spanish-only doesn't have to switch again on every
 * screen.
 */
export function useDisplayMode(initial: DisplayMode = "english") {
  const [mode, setModeState] = useState<DisplayMode>(initial);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(KEY);
      if (saved === "spanish" || saved === "english" || saved === "official") setModeState(saved);
    } catch {
      /* ignore */
    }
  }, []);

  const setMode = useCallback((m: DisplayMode) => {
    setModeState(m);
    try {
      localStorage.setItem(KEY, m);
    } catch {
      /* ignore */
    }
  }, []);

  return [mode, setMode] as const;
}
