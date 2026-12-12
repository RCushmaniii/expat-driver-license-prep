import type { APIRoute } from "astro";
import { createLogger } from "@lib/logger";
import { enforceRateLimit } from "@lib/server/rate-limit";
import { readEnv } from "@lib/server/env";
import {
  VOICES,
  MAX_TTS_CHARS,
  NORMAL_RATE,
  SLOW_RATE,
  buildAllowlist,
  buildSsml,
  normalizeForAllowlist,
  resolveVoice,
  sanitizeText,
  speakableText,
} from "@lib/server/tts";
import questions from "../../../../content/countries/mexico/jalisco/questions.json";
import vocabulary from "../../../../content/countries/mexico/jalisco/vocabulary.json";
import trapWords from "../../../../content/countries/mexico/jalisco/trap-words.json";
import signs from "../../../../public/data/jalisco/sign-metadata.json";

export const prerender = false;

const log = createLogger("/api/tts/synthesize");

/**
 * Azure Neural Text-to-Speech proxy — GET /api/tts/synthesize?t=TEXT&v=dalia|jorge&s=1
 *
 * - The Azure key never reaches the browser.
 * - GET + long s-maxage: the Vercel CDN caches each clip, so a phrase is
 *   synthesized (and billed) once, then served from the edge in milliseconds.
 *   Cache hits never invoke this function, so they never touch the rate limiter.
 * - Allowlist: only Spanish strings that exist in the app's own content can be
 *   synthesized, so the endpoint cannot be used as a free TTS service.
 *
 * Env: AZURE_TTS_KEY (required), AZURE_TTS_REGION (defaults to "eastus").
 */

let allowlist: Set<string> | null = null;
function getAllowlist(): Set<string> {
  allowlist ??= buildAllowlist({
    questions,
    vocabulary,
    signs,
    extra: trapWords.flatMap((w) => [w.es, w.example_es]),
  });
  return allowlist;
}

const jsonError = (error: string, status: number) =>
  new Response(JSON.stringify({ error }), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

async function synthesize(
  region: string,
  apiKey: string,
  text: string,
  voiceName: string,
  rate: string,
): Promise<Response> {
  return fetch(`https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`, {
    method: "POST",
    headers: {
      "Ocp-Apim-Subscription-Key": apiKey,
      "Content-Type": "application/ssml+xml",
      "X-Microsoft-OutputFormat": "audio-24khz-96kbitrate-mono-mp3",
      "User-Agent": "ExpatDriveTTS/2.0",
    },
    body: buildSsml(text, voiceName, rate),
  });
}

export const GET: APIRoute = async ({ request, url }) => {
  const raw = url.searchParams.get("t") ?? "";
  const text = sanitizeText(raw);
  if (!text) return jsonError("Missing 't' parameter", 400);
  if (text.length > MAX_TTS_CHARS) return jsonError("Text too long", 400);
  if (!getAllowlist().has(normalizeForAllowlist(text))) {
    return jsonError("Text is not part of the study content", 403);
  }

  // Generous — the speaker button fires per word during study — but bounded so
  // a script can't loop the Azure spend on cache misses.
  const limited = await enforceRateLimit(request, "tts", { perMinute: 40, perHour: 400 });
  if (limited) return limited;

  const apiKey = readEnv("AZURE_TTS_KEY");
  const region = readEnv("AZURE_TTS_REGION") || "eastus";
  if (!apiKey) {
    log.error("AZURE_TTS_KEY is not configured");
    return jsonError("TTS service not configured", 503);
  }

  const voiceId = resolveVoice(url.searchParams.get("v"));
  const spec = VOICES[voiceId];
  const rate = url.searchParams.get("s") === "1" ? SLOW_RATE : NORMAL_RATE;
  const spoken = speakableText(text);

  try {
    let voiceUsed = spec.primary;
    let azure = await synthesize(region, apiKey, spoken, spec.primary, rate);
    if (!azure.ok && azure.status !== 429) {
      log.warn("HD voice failed, retrying standard voice", {
        voice: spec.primary,
        status: azure.status,
      });
      voiceUsed = spec.fallback;
      azure = await synthesize(region, apiKey, spoken, spec.fallback, rate);
    }
    if (!azure.ok) {
      const detail = await azure.text();
      log.error("Azure TTS error", { status: azure.status, detail: detail.slice(0, 300) });
      return jsonError("TTS synthesis failed", 502);
    }

    const audio = await azure.arrayBuffer();
    log.info("TTS synthesized", { voice: voiceUsed, rate, chars: spoken.length });
    return new Response(audio, {
      status: 200,
      headers: {
        "Content-Type": "audio/mpeg",
        "Content-Length": String(audio.byteLength),
        // Same text + voice + speed = same audio. Browser keeps it a day; the
        // CDN keeps it a year (bump the `r` query param in use-pronounce.ts to
        // invalidate every clip after a voice change).
        "Cache-Control": "public, max-age=86400, s-maxage=31536000, immutable",
        "X-Voice": voiceUsed,
      },
    });
  } catch (err) {
    log.error("TTS request failed", {
      error: err instanceof Error ? err.message : String(err),
    });
    return jsonError("Internal TTS error", 500);
  }
};
