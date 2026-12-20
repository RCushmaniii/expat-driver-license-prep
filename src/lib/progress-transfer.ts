/**
 * Moving study progress between devices without accounts.
 *
 * Everything ExpatDrive remembers lives in this browser's localStorage under keys
 * that start with "expatdrive". A transfer code is those entries, gzipped when the
 * browser supports CompressionStream, then base64url-encoded with a version prefix.
 * Nothing is sent to a server: the user copies the code or file themselves.
 */

export const KEY_PREFIX = "expatdrive";
export const ERASED_SIGNAL = "expatdrive:erased";
const APP = "expatdrive";
const VERSION = 1;
const GZIP_PREFIX = "ED1.";
const PLAIN_PREFIX = "ED0.";
/** Generous ceiling: a full year of daily study is well under this. */
const MAX_PAYLOAD_CHARS = 2_000_000;

export interface ProgressPayload {
  app: typeof APP;
  v: number;
  exportedAt: string;
  data: Record<string, string>;
}

export class TransferError extends Error {}

export function buildPayload(entries: Record<string, string>, now = new Date()): ProgressPayload {
  const data: Record<string, string> = {};
  for (const [k, v] of Object.entries(entries)) {
    if (k.startsWith(KEY_PREFIX) && typeof v === "string") data[k] = v;
  }
  return { app: APP, v: VERSION, exportedAt: now.toISOString(), data };
}

/** Validates untrusted input (a pasted code or uploaded file) before anything touches storage. */
export function parsePayload(json: string): ProgressPayload {
  if (json.length > MAX_PAYLOAD_CHARS) throw new TransferError("This backup is too large to be an ExpatDrive backup.");
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new TransferError("That isn't a valid ExpatDrive transfer code or backup file.");
  }
  if (typeof parsed !== "object" || parsed === null) throw new TransferError("That isn't a valid ExpatDrive backup.");
  const p = parsed as Partial<ProgressPayload>;
  if (p.app !== APP || typeof p.data !== "object" || p.data === null || Array.isArray(p.data)) {
    throw new TransferError("That isn't a valid ExpatDrive backup.");
  }
  if (typeof p.v !== "number" || p.v > VERSION) {
    throw new TransferError("This backup was made by a newer version of ExpatDrive. Reload the page and try again.");
  }
  const data: Record<string, string> = {};
  for (const [k, v] of Object.entries(p.data)) {
    if (!k.startsWith(KEY_PREFIX) || typeof v !== "string") continue;
    try {
      JSON.parse(v);
    } catch {
      continue; // skip a corrupt entry rather than restoring garbage
    }
    data[k] = v;
  }
  if (Object.keys(data).length === 0) throw new TransferError("This backup doesn't contain any study progress.");
  return { app: APP, v: p.v, exportedAt: typeof p.exportedAt === "string" ? p.exportedAt : "", data };
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(s: string): Uint8Array {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Blob([bytes as BlobPart]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

export async function encodeCode(payload: ProgressPayload): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  if (typeof CompressionStream === "function") {
    return GZIP_PREFIX + toBase64Url(await pipe(bytes, new CompressionStream("gzip")));
  }
  return PLAIN_PREFIX + toBase64Url(bytes);
}

/** Accepts a transfer code, or the raw JSON of a downloaded backup file. */
export async function decodeInput(input: string): Promise<ProgressPayload> {
  const s = input.trim().replace(/\s+/g, "");
  if (!s) throw new TransferError("Paste a transfer code first.");
  try {
    if (s.startsWith("{")) return parsePayload(input.trim());
    if (s.startsWith(GZIP_PREFIX)) {
      if (typeof DecompressionStream !== "function") {
        throw new TransferError("This browser can't read compressed codes. Use the backup file instead.");
      }
      const bytes = await pipe(fromBase64Url(s.slice(GZIP_PREFIX.length)), new DecompressionStream("gzip"));
      return parsePayload(new TextDecoder().decode(bytes));
    }
    if (s.startsWith(PLAIN_PREFIX)) {
      return parsePayload(new TextDecoder().decode(fromBase64Url(s.slice(PLAIN_PREFIX.length))));
    }
  } catch (e) {
    if (e instanceof TransferError) throw e;
    throw new TransferError("That code is incomplete or damaged. Copy it again, all of it.");
  }
  throw new TransferError("That isn't an ExpatDrive transfer code. Codes start with ED1. or ED0.");
}

// ── Browser storage (thin wrappers, not unit-tested) ─────────────────────────

export function readLocalProgress(): Record<string, string> {
  const out: Record<string, string> = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(KEY_PREFIX)) out[k] = localStorage.getItem(k) ?? "";
    }
  } catch {
    // storage unavailable (private mode on some browsers)
  }
  return out;
}

export function hasLocalProgress(): boolean {
  return Object.keys(readLocalProgress()).length > 0;
}

/**
 * Erases everything ExpatDrive keeps in this browser, settings included. The
 * privacy policy promises exactly this, so a new storage key must start with
 * KEY_PREFIX. False when the browser refused.
 */
export function clearLocalProgress(): boolean {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith(KEY_PREFIX)) localStorage.removeItem(k);
    // Set and removed at once: tells other open tabs (erase-watch.ts) and leaves nothing behind.
    localStorage.setItem(ERASED_SIGNAL, "1");
    localStorage.removeItem(ERASED_SIGNAL);
    return true;
  } catch {
    return false;
  }
}

/** Replaces this device's progress with the payload's. */
export function writeLocalProgress(payload: ProgressPayload): void {
  for (const k of Object.keys(readLocalProgress())) localStorage.removeItem(k);
  for (const [k, v] of Object.entries(payload.data)) localStorage.setItem(k, v);
}

/** True when there is study progress worth backing up (settings alone don't count). */
export function hasStudyProgress(entries: Record<string, string>): boolean {
  return ["expatdrive_progress", "expatdrive:question-outcomes", "expatdrive:exam-session"].some((k) => k in entries);
}
