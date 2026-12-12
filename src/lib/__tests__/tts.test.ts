import { describe, it, expect } from "vitest";
import {
  VOICES,
  resolveVoice,
  escapeXml,
  sanitizeText,
  normalizeForAllowlist,
  speakableText,
  buildSsml,
  NORMAL_RATE,
} from "../server/tts";

describe("tts helpers", () => {
  it("every voice is Mexican Spanish with a standard-Neural fallback", () => {
    for (const v of Object.values(VOICES)) {
      expect(v.primary.startsWith("es-MX-")).toBe(true);
      expect(v.fallback).toMatch(/^es-MX-[A-Za-z]+Neural$/);
    }
  });

  it("resolveVoice whitelists ids and defaults to dalia", () => {
    expect(resolveVoice("jorge")).toBe("jorge");
    expect(resolveVoice("es-ES-AlvaroNeural")).toBe("dalia");
    expect(resolveVoice(undefined)).toBe("dalia");
  });

  it("escapes XML so text can't inject SSML", () => {
    expect(escapeXml(`<voice name="x">&'`)).toBe("&lt;voice name=&quot;x&quot;&gt;&amp;&apos;");
    const ssml = buildSsml(`</prosody><audio src="http://evil"/>`, VOICES.dalia.primary, NORMAL_RATE);
    expect(ssml).not.toContain("<audio");
  });

  it("sanitizes tags and control characters", () => {
    expect(sanitizeText("  <b>Alto</b>\u0000 total \n ")).toBe("Alto total");
  });

  it("allowlist normalization ignores case, accents and punctuation", () => {
    expect(normalizeForAllowlist("¿QUÉ INDICA ESTA SEÑAL?")).toBe(normalizeForAllowlist("¿Qué indica esta señal?"));
    expect(normalizeForAllowlist("Señal")).not.toBe(normalizeForAllowlist("Senal ruta"));
  });

  it("lowercases ALL-CAPS exam text before synthesis", () => {
    expect(speakableText("¿QUÉ INDICA ESTA SEÑAL?")).toBe("¿Qué indica esta señal?");
    expect(speakableText("Alto")).toBe("Alto");
    expect(speakableText("SR-6")).toBe("SR-6");
  });
});
