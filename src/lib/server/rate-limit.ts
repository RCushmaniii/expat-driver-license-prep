import { createHmac } from "node:crypto";
import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import * as Sentry from "@sentry/astro";
import { createLogger } from "@lib/logger";
import { readEnv } from "@lib/server/env";

const log = createLogger("rate-limit");

/**
 * Sliding-window rate limiter for the paid API routes (Anthropic, Azure TTS).
 *
 * Counters live in the `rate_limits` table of the app's Neon Postgres database
 * (db/migrations/0001_rate_limits.sql), so a limit holds across every
 * serverless instance and survives deploys.
 *
 * Until 2026-12-18 the counters lived in Upstash Redis. Upstash hibernates a
 * database that sees no request for 60 days, and this site is quiet enough for
 * that to happen. Its REST API then answers HTTP 200 with an error body, the
 * client threw "res.map is not a function", and the old code allowed every
 * request (fail-open) with nothing but a log line nobody read. Rather than keep
 * a vendor awake with a scheduled ping, the counters moved to Postgres, which
 * wakes on its own when a request arrives (Robert, 2026-12-18). Do not move
 * them back without reading that history.
 *
 * When the database is not configured or does not answer within
 * STORE_TIMEOUT_MS, the check falls back to a per-instance in-memory limiter.
 * That is a speed bump and not a limit, so the fall is loud: every failed
 * check is logged and the first one on each instance goes to Sentry.
 *
 * Env: DATABASE_URL (Neon connection string, production only).
 */

/**
 * How long a request waits for the database before falling back.
 *
 * Was 2 seconds. On this quiet site the usual visitor finds both the function
 * and the database asleep, and on 2026-12-19 the database then took about 2.2
 * and 3.5 seconds to answer in production: each time a false alarm in Sentry
 * and one request on the in-memory fallback. Awake, it answers in well under
 * a second, so the longer wait is only felt when the database is down.
 */
const STORE_TIMEOUT_MS = 5_000;
const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;

interface RouteLimits {
  perMinute: number;
  perHour: number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  /** Milliseconds until the current window ends. Used for Retry-After. */
  resetMs: number;
}

// ── Postgres (shared across instances) ───────────────────────────────

type Sql = NeonQueryFunction<false, false>;

let client: { url: string; sql: Sql } | null = null;

/**
 * Says whether a value is a usable connection string, without echoing it.
 *
 * The driver does not check the string when the client is built. It checks on
 * the first query, and its error then reads "... is not a valid URL
 * (connection string: <the whole value>)", password included. A value the
 * driver would reject must therefore never reach the driver: it is refused
 * here with a fixed sentence instead.
 *
 * Whitespace, control characters and quotes are refused outright. They are
 * what a value saved with quotes around it, or pasted with a line break in
 * it, looks like, and a line break is also what lets a secret slip past a
 * line-based scrub of an error message.
 */
function isUsableConnectionString(url: string): boolean {
  if (/[\s\u0000-\u001f\u007f-\u009f\u2028\u2029"'`<>\\]/.test(url)) return false;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  return (
    (parsed.protocol === "postgresql:" || parsed.protocol === "postgres:") &&
    parsed.hostname !== "" &&
    parsed.username !== "" &&
    parsed.password !== "" &&
    parsed.pathname.length > 1
  );
}

function getSql(url: string): Sql {
  if (client?.url === url) return client.sql;
  if (!isUsableConnectionString(url)) {
    throw new Error("DATABASE_URL is not a valid connection string");
  }
  const sql = neon(url);
  client = { url, sql };
  return sql;
}

/**
 * What is stored in place of the caller. `scope` is the readable part, such as
 * "ai-explain:min", and is kept so a person can read the table. The IP address
 * is replaced by a keyed one-way hash, so the database never holds an address.
 * The window length is part of the hash because the same caller under a
 * different window is a different counter.
 *
 * Keyed (an HMAC), not a bare SHA-256: there are only 2^32 IPv4 addresses, so
 * anyone holding a copy of the table could hash them all and match the rows in
 * seconds. The key is the connection string, which the server already holds
 * and which is never written to the table. Changing the database password
 * therefore restarts every counter, which costs one window at most.
 */
function storedKey(
  scope: string,
  identifier: string,
  windowMs: number,
  secret: string,
): string {
  const digest = createHmac("sha256", secret)
    .update(`${windowMs}|${scope}|${identifier}`)
    .digest("hex")
    .slice(0, 40);
  return `${scope}:${digest}`;
}

/**
 * Rejects if the database has not answered in time, so a slow store cannot
 * stall a request.
 *
 * `query` is turned into a real promise exactly once. Query objects from
 * database libraries are often lazy thenables that send the statement again
 * every time `.then()` is called on them; touching one twice (once for
 * `.catch`, once for the race) would count every request twice.
 */
async function withTimeout<T>(query: PromiseLike<T>, ms: number): Promise<T> {
  const work = Promise.resolve(query);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`no answer after ${ms} ms`)), ms);
  });
  // If the timeout wins, the query is still in flight; its eventual failure
  // must not surface as an unhandled rejection.
  work.catch(() => {});
  try {
    return await Promise.race([work, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * One statement, one round trip, and atomic for a given key.
 *
 * Sliding window, the same approximation Upstash used: the request counts
 * against the hits in the current window plus the hits in the previous window
 * weighted by how much of that window still overlaps the last `windowMs`.
 *
 *   clock  the database's clock, so every instance agrees on the window
 *   swept  deletes counters that have expired. SKIP LOCKED and a LIMIT keep it
 *          from ever waiting on, or deadlocking with, another request
 *   prev   the previous window's hits, weighted
 *   hit    adds one to the current window, but only while the total is under
 *          the limit. A refused request is not counted, so hammering a closed
 *          door does not keep it closed for longer
 *
 * `count` comes back null when the request was refused.
 *
 * $1 stored key, $2 window in milliseconds, $3 limit.
 */
const COUNTER_SQL = `
  WITH clock AS (
    SELECT (extract(epoch FROM now()) * 1000)::bigint AS ms
  ),
  w AS (
    SELECT ms / $2::bigint AS bucket,
           (ms % $2::bigint)::float8 / $2::float8 AS progress
    FROM clock
  ),
  swept AS (
    DELETE FROM rate_limits
    WHERE (key, bucket) IN (
      SELECT key, bucket FROM rate_limits
      WHERE expires_at < now()
      LIMIT 200
      FOR UPDATE SKIP LOCKED
    )
  ),
  prev AS (
    SELECT COALESCE(
             (SELECT r.count FROM rate_limits r
              WHERE r.key = $1::text
                AND r.bucket = (SELECT bucket FROM w) - 1),
             0
           )::float8 * (1 - (SELECT progress FROM w)) AS weighted
  ),
  hit AS (
    INSERT INTO rate_limits (key, bucket, count, expires_at)
    SELECT $1::text, w.bucket, 1,
           now() + make_interval(secs => $2::float8 * 2 / 1000)
    FROM w, prev
    WHERE prev.weighted < $3::float8
    ON CONFLICT (key, bucket) DO UPDATE
      SET count = rate_limits.count + 1
      WHERE rate_limits.count + (SELECT weighted FROM prev) < $3::float8
    RETURNING count
  )
  SELECT (SELECT count FROM hit) AS count,
         (SELECT weighted FROM prev) AS weighted,
         (SELECT progress FROM w) AS progress
`;

interface CounterRow {
  count: number | string | null;
  weighted: number | string;
  progress: number | string;
}

async function checkInPostgres(
  url: string,
  scope: string,
  identifier: string,
  maxRequests: number,
  windowMs: number,
): Promise<RateLimitResult> {
  const sql = getSql(url);
  const stored = storedKey(scope, identifier, windowMs, url);

  const rows = (await withTimeout(
    sql.query(COUNTER_SQL, [stored, windowMs, maxRequests]),
    STORE_TIMEOUT_MS,
  )) as CounterRow[];

  const row = rows[0];
  if (!row) throw new Error("the counter query returned no row");

  const weighted = Number(row.weighted);
  const progress = Number(row.progress);
  const resetMs = Math.max(0, Math.ceil((1 - progress) * windowMs));

  if (row.count == null) {
    return { allowed: false, remaining: 0, resetMs };
  }
  return {
    allowed: true,
    remaining: Math.max(
      0,
      Math.floor(maxRequests - weighted - Number(row.count)),
    ),
    resetMs,
  };
}

// ── In-memory fallback ───────────────────────────────────────────────
//
// Reached when the database is not configured (local development, CI, preview
// deployments) or is configured but did not answer. Worth being blunt about
// what it is: each serverless instance keeps its own Map, so the real limit is
// the configured one multiplied by however many instances are warm, and it
// resets on every deploy and cold start. It stops a naive loop from one client
// and nothing more.
//
// It is kept because allowing everything would be worse, and because blocking
// all traffic on a database blip would be worse still.

interface MemoryEntry {
  timestamps: number[];
  // Each entry is trimmed against its own window. Trimming every entry against
  // the window of whichever caller triggered the clean-up would let a
  // one-minute check erase the hits an hourly counter still needs.
  windowMs: number;
}

const memory = new Map<string, MemoryEntry>();

const CLEANUP_INTERVAL_MS = 5 * 60_000;
let lastCleanup = Date.now();

function cleanupMemory(now: number): void {
  if (now - lastCleanup < CLEANUP_INTERVAL_MS) return;
  lastCleanup = now;
  for (const [key, entry] of memory) {
    const cutoff = now - entry.windowMs;
    entry.timestamps = entry.timestamps.filter((t) => t > cutoff);
    if (entry.timestamps.length === 0) memory.delete(key);
  }
}

function checkInMemory(
  scope: string,
  identifier: string,
  maxRequests: number,
  windowMs: number,
): RateLimitResult {
  const now = Date.now();
  cleanupMemory(now);

  const key = `${windowMs}|${scope}|${identifier}`;
  let entry = memory.get(key);
  if (!entry) {
    entry = { timestamps: [], windowMs };
    memory.set(key, entry);
  }

  const cutoff = now - windowMs;
  entry.timestamps = entry.timestamps.filter((t) => t > cutoff);

  if (entry.timestamps.length >= maxRequests) {
    return {
      allowed: false,
      remaining: 0,
      resetMs: Math.max(0, entry.timestamps[0] + windowMs - now),
    };
  }

  entry.timestamps.push(now);
  return {
    allowed: true,
    remaining: maxRequests - entry.timestamps.length,
    resetMs: windowMs,
  };
}

// ── Failure reporting ────────────────────────────────────────────────

/**
 * Makes a failure message safe to log and to send to Sentry.
 *
 * A database driver can put the connection string, password included, into
 * its error message. In this order:
 *
 *   1. the configured value and its password are cut out by name, while the
 *      message is still whole and they are still findable in it
 *   2. everything after the words "connection string" is dropped, across line
 *      breaks of every kind (a carriage return inside the value must not end
 *      the match early)
 *   3. anything shaped like an address is dropped
 *   4. only the first line is kept, at most 200 characters
 *
 * A malformed value never gets this far: getSql refuses it before the driver
 * can quote it. This is the second barrier, not the first.
 */
export function scrubFailureMessage(message: string, url?: string): string {
  let safe = message;

  if (url) {
    const secrets = new Set<string>([url]);
    try {
      const { password } = new URL(url);
      secrets.add(password);
      secrets.add(decodeURIComponent(password));
    } catch {
      // Not parseable as a URL. The steps below still apply.
    }
    for (const secret of secrets) {
      if (secret.length >= 4) safe = safe.split(secret).join("[removed]");
    }
  }

  return safe
    .replace(/connection string[\s\S]*$/i, "connection string [removed]")
    .replace(/[a-z][a-z0-9+.-]*:\/\/\S+/gi, "[address removed]")
    .split(/[\r\n\u2028\u2029]/)[0]
    .slice(0, 200);
}

/** Report to Sentry once per instance, so an outage is one issue, not one per request. */
let reportedStoreFailure = false;
let reportedUnconfigured = false;

function reportStoreFailure(scope: string, reason: string): void {
  // Logged on every failed check: the previous store failed for weeks behind a
  // line that was easy to miss, so this one names what the fallback is.
  log.error(
    "Rate limit store did not answer — falling back to per-instance in-memory limiting, which does NOT hold across instances",
    { scope, reason },
  );
  if (reportedStoreFailure) return;
  reportedStoreFailure = true;
  Sentry.captureException(new Error(`Rate limit store failed: ${reason}`), {
    tags: { area: "rate-limit" },
  });
}

function reportUnconfigured(): void {
  if (reportedUnconfigured) return;
  reportedUnconfigured = true;
  log.warn(
    "DATABASE_URL is not set — rate limiting is per-instance in-memory only, which does NOT hold across instances and resets on every deploy.",
  );
  // Expected locally, in CI and on preview deployments. In production it means
  // the paid routes have lost their real limit, so it goes to Sentry.
  if (readEnv("VERCEL_ENV") === "production") {
    Sentry.captureException(
      new Error(
        "Rate limit store is not configured in production: DATABASE_URL is not set",
      ),
      { tags: { area: "rate-limit" } },
    );
  }
}

// ── Public API ───────────────────────────────────────────────────────

/**
 * Count one request against a limit and say whether it may proceed.
 * Never throws: a failing store falls back to the in-memory limiter.
 *
 * @param scope - Readable name of the counter, e.g. "ai-explain:min"
 * @param identifier - Who is being counted (the client IP). Never stored.
 * @param maxRequests - Requests allowed per window
 * @param windowMs - Window length in milliseconds
 */
export async function checkRateLimit(
  scope: string,
  identifier: string,
  maxRequests: number,
  windowMs: number,
): Promise<RateLimitResult> {
  const url = readEnv("DATABASE_URL");
  if (!url) {
    reportUnconfigured();
    return checkInMemory(scope, identifier, maxRequests, windowMs);
  }

  try {
    return await checkInPostgres(url, scope, identifier, maxRequests, windowMs);
  } catch (err) {
    const reason = scrubFailureMessage(
      err instanceof Error ? err.message : String(err),
      url,
    );
    reportStoreFailure(scope, reason);
    return checkInMemory(scope, identifier, maxRequests, windowMs);
  }
}

/** Best-effort client IP behind Vercel's proxy. */
export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return request.headers.get("x-real-ip") || "unknown";
}

/**
 * Enforce per-minute AND per-hour caps for this route/IP.
 * Returns a 429 Response when over limit, or null when the request may proceed.
 *
 * The two counters are independent, as they were under Upstash: a request the
 * per-minute limit refuses is still counted against the hour.
 */
export async function enforceRateLimit(
  request: Request,
  route: string,
  limits: RouteLimits,
): Promise<Response | null> {
  const ip = getClientIp(request);
  const [minute, hour] = await Promise.all([
    checkRateLimit(`${route}:min`, ip, limits.perMinute, MINUTE_MS),
    checkRateLimit(`${route}:hr`, ip, limits.perHour, HOUR_MS),
  ]);

  if (minute.allowed && hour.allowed) return null;

  const blockedBy = minute.allowed ? hour : minute;
  const retryAfterSec = Math.max(1, Math.ceil(blockedBy.resetMs / 1000));
  // No IP address here: the host keeps this log, and the limiter promises never to store one.
  log.warn("Rate limit exceeded", { route });
  return new Response(
    JSON.stringify({ error: "Too many requests — please slow down." }),
    {
      status: 429,
      headers: {
        "Content-Type": "application/json",
        "Retry-After": String(retryAfterSec),
      },
    },
  );
}
