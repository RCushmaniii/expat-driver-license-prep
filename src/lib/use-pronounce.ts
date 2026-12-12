import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

/**
 * Pronunciation, backed by Azure Neural TTS (HD Mexican Spanish voices) through
 * the cacheable GET /api/tts/synthesize proxy, with the browser's
 * SpeechSynthesis as a fallback (offline, `astro dev` without the serverless
 * runtime, or an Azure outage).
 *
 * One module-wide player: starting a clip stops any other, and every hook
 * instance sees which text is playing, so only that speaker button animates.
 * Voice and slow-mode preferences persist in localStorage and sync across
 * components.
 */

export type VoiceId = "dalia" | "jorge";

// Bump to invalidate every CDN-cached clip after changing voices or rates.
const AUDIO_REVISION = "2";
const PREFS_KEY = "expatdrive:voice-prefs";

interface State {
  speakingText: string | null;
  voice: VoiceId;
  slow: boolean;
}

let state: State = { speakingText: null, voice: "dalia", slow: false };
let prefsLoaded = false;
const listeners = new Set<() => void>();
let currentAudio: HTMLAudioElement | null = null;
const prefetched = new Set<string>();

function emit(patch: Partial<State>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

function loadPrefs() {
  if (prefsLoaded || typeof window === "undefined") return;
  prefsLoaded = true;
  try {
    const saved = JSON.parse(localStorage.getItem(PREFS_KEY) || "{}");
    emit({
      voice: saved.voice === "jorge" ? "jorge" : "dalia",
      slow: saved.slow === true,
    });
  } catch {
    /* corrupted prefs — keep defaults */
  }
}

function savePrefs() {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify({ voice: state.voice, slow: state.slow }));
  } catch {
    /* storage full or blocked — prefs just won't persist */
  }
}

export function audioUrl(text: string, voice: VoiceId, slow: boolean): string {
  const params = new URLSearchParams({ t: text.trim(), v: voice, r: AUDIO_REVISION });
  if (slow) params.set("s", "1");
  return `/api/tts/synthesize?${params.toString()}`;
}

function stopAll() {
  if (currentAudio) {
    currentAudio.onended = null;
    currentAudio.onerror = null;
    currentAudio.pause();
    currentAudio = null;
  }
  if (typeof window !== "undefined" && window.speechSynthesis) speechSynthesis.cancel();
}

function browserFallback(text: string, slow: boolean) {
  if (typeof window === "undefined" || !window.speechSynthesis) {
    emit({ speakingText: null });
    return;
  }
  speechSynthesis.cancel();
  const utt = new SpeechSynthesisUtterance(text);
  utt.lang = "es-MX";
  utt.rate = slow ? 0.7 : 0.9;
  const voices = speechSynthesis.getVoices();
  utt.voice =
    voices.find((v) => v.lang === "es-MX") ?? voices.find((v) => v.lang.startsWith("es")) ?? null;
  utt.onend = utt.onerror = () => {
    if (state.speakingText === text) emit({ speakingText: null });
  };
  speechSynthesis.speak(utt);
}

export function speakText(text: string) {
  if (typeof window === "undefined" || !text.trim()) return;
  // Tapping the clip that is playing stops it.
  if (state.speakingText === text) {
    stopAll();
    emit({ speakingText: null });
    return;
  }
  stopAll();
  emit({ speakingText: text });
  const audio = new Audio(audioUrl(text, state.voice, state.slow));
  currentAudio = audio;
  const done = () => {
    if (currentAudio === audio) currentAudio = null;
    if (state.speakingText === text) emit({ speakingText: null });
  };
  audio.onended = done;
  audio.onerror = () => {
    if (currentAudio !== audio) return;
    currentAudio = null;
    browserFallback(text, state.slow);
  };
  audio.play().catch(() => {
    if (currentAudio === audio) {
      currentAudio = null;
      browserFallback(text, state.slow);
    }
  });
}

/**
 * Warm the HTTP/CDN cache for a clip the learner is likely to play next
 * (called on hover/focus of a speaker button), so the tap plays instantly.
 */
export function prefetchText(text: string) {
  if (typeof window === "undefined" || !text.trim()) return;
  const url = audioUrl(text, state.voice, state.slow);
  if (prefetched.has(url)) return;
  prefetched.add(url);
  fetch(url, { priority: "low" } as RequestInit).catch(() => prefetched.delete(url));
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const getSnapshot = () => state;
const serverSnapshot: State = { speakingText: null, voice: "dalia", slow: false };

export function usePronounce() {
  const snap = useSyncExternalStore(subscribe, getSnapshot, () => serverSnapshot);

  // False during SSR + first client render (avoids a hydration mismatch).
  const [isSupported, setIsSupported] = useState(false);
  useEffect(() => {
    loadPrefs();
    setIsSupported(true);
  }, []);

  const setVoice = useCallback((voice: VoiceId) => {
    emit({ voice });
    savePrefs();
  }, []);
  const setSlow = useCallback((slow: boolean) => {
    emit({ slow });
    savePrefs();
  }, []);

  return {
    speak: speakText,
    prefetch: prefetchText,
    speakingText: snap.speakingText,
    isSpeaking: snap.speakingText !== null,
    isSupported,
    voice: snap.voice,
    slow: snap.slow,
    setVoice,
    setSlow,
  };
}
