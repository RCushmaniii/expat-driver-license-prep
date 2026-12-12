/**
 * Pure helpers for the Azure Neural TTS proxy (src/pages/api/tts/synthesize.ts).
 * Kept free of Astro/fetch so they are unit-tested in src/lib/__tests__/tts.test.ts.
 *
 * Voice policy (verified against the live eastus catalog, 2026-12-11):
 * - Default is the DragonHD tier (es-MX-Dalia:DragonHDV3Neural) — markedly more
 *   natural than the standard *Neural voices.
 * - HD names contain ":" and are versioned by Microsoft, so every HD voice has a
 *   standard-Neural fallback. If Azure rejects the HD voice the route retries
 *   with the fallback instead of failing (see ny-eng docs/AZURE-TTS-VOICES.md).
 * - Normal speed is rate 1.0. Time-stretching a neural voice is what makes it
 *   sound robotic — ny-eng's first "robotic voice" report was a global 0.9.
 *   Slow mode (0.8) is an explicit learner choice, not the default.
 * - Mexican Spanish only (CushLabs standard) — never es-ES.
 */

export type VoiceId = "dalia" | "jorge";

export interface VoiceSpec {
  primary: string;
  fallback: string;
  label: string;
}

export const VOICES: Record<VoiceId, VoiceSpec> = {
  dalia: {
    primary: "es-MX-Dalia:DragonHDV3Neural",
    fallback: "es-MX-DaliaNeural",
    label: "Dalia (female)",
  },
  jorge: {
    primary: "es-MX-Jorge:DragonHDV3Neural",
    fallback: "es-MX-JorgeNeural",
    label: "Jorge (male)",
  },
};

export const DEFAULT_VOICE: VoiceId = "dalia";
export const NORMAL_RATE = "1.0";
export const SLOW_RATE = "0.8";
export const MAX_TTS_CHARS = 500;

export function resolveVoice(v: unknown): VoiceId {
  return v === "jorge" || v === "dalia" ? v : DEFAULT_VOICE;
}

export function escapeXml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/** Strip tags and control characters, collapse whitespace. */
export function sanitizeText(text: string): string {
  return text
    .replace(/<[^>]*>/g, "")
    .replace(/[\x00-\x1F\x7F]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Canonical form used for the allowlist: case-, accent-, punctuation- and
 * whitespace-insensitive, so "¿QUÉ INDICA ESTA SEÑAL?" and "¿Qué indica esta
 * señal?" are the same entry.
 */
export function normalizeForAllowlist(text: string): string {
  return sanitizeText(text)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9ñ]+/g, " ")
    .trim();
}

/**
 * Spanish exam questions are printed in ALL CAPS. Neural voices read caps
 * fine, but some engines spell out short all-caps tokens as acronyms, so the
 * text is lowercased (keeping the first letter) before synthesis.
 */
export function speakableText(text: string): string {
  const clean = sanitizeText(text);
  const letters = clean.replace(/[^A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/g, "");
  if (letters.length > 6 && letters === letters.toUpperCase()) {
    const lower = clean.toLowerCase();
    return lower.replace(/^([¿¡"“]*)(\p{L})/u, (_, p, c: string) => p + c.toUpperCase());
  }
  return clean;
}

export function buildSsml(text: string, voiceName: string, rate: string): string {
  return `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="es-MX"><voice name="${voiceName}"><prosody rate="${rate}">${escapeXml(text)}</prosody></voice></speak>`;
}

/** Build the allowlist from every Spanish string the app can speak. */
export function buildAllowlist(sources: {
  questions: Array<{
    question_original: string;
    question_es?: string;
    options: Array<{ text_original: string }>;
    vocabulary?: Array<{ es: string }>;
  }>;
  vocabulary: Array<{ term_es: string }>;
  signs: Array<{ nameEs: string }>;
  extra?: string[];
}): Set<string> {
  const set = new Set<string>();
  const add = (s: string | undefined) => {
    if (s) set.add(normalizeForAllowlist(s));
  };
  for (const q of sources.questions) {
    add(q.question_original);
    add(q.question_es);
    q.options.forEach((o) => add(o.text_original));
    q.vocabulary?.forEach((v) => add(v.es));
  }
  sources.vocabulary.forEach((v) => add(v.term_es));
  sources.signs.forEach((s) => add(s.nameEs));
  sources.extra?.forEach(add);
  return set;
}
