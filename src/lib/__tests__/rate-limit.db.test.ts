/**
 * The rate limiter against the REAL Neon database. Skipped unless asked for:
 * CI and `pnpm test` never touch a database.
 *
 * To run it, set RATE_LIMIT_DB_TEST=1 and DATABASE_URL in the environment and
 * run this one file with vitest. Every key it writes starts with
 * "verify-<run id>", and it deletes them when it finishes.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { neon } from "@neondatabase/serverless";

const { captureException } = vi.hoisted(() => ({ captureException: vi.fn() }));
vi.mock("@sentry/astro", () => ({ captureException }));

const DATABASE_URL = process.env.DATABASE_URL ?? "";
const enabled = process.env.RATE_LIMIT_DB_TEST === "1" && DATABASE_URL !== "";

const run = `verify-${Date.now().toString(36)}`;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe.skipIf(!enabled)("rate limiter against the real database", () => {
  const sql = enabled ? neon(DATABASE_URL) : (undefined as never);

  interface Row {
    key: string;
    bucket: string;
    count: number;
  }
  const rowsFor = async (scope: string) =>
    (await sql.query(
      "SELECT key, bucket::text AS bucket, count FROM rate_limits WHERE key LIKE $1 ORDER BY bucket",
      [`${scope}:%`],
    )) as Row[];

  /** Milliseconds on the database's clock, which is the clock the limiter uses. */
  const databaseNow = async () => {
    const rows = (await sql.query(
      "SELECT (extract(epoch FROM now()) * 1000)::bigint::text AS ms",
    )) as { ms: string }[];
    return Number(rows[0].ms);
  };

  /** Wait until the database clock is `fraction` of the way through a window. */
  const waitForWindowProgress = async (windowMs: number, fraction: number) => {
    const now = await databaseNow();
    const target = Math.floor(now / windowMs) * windowMs + fraction * windowMs;
    await sleep(target > now ? target - now : target + windowMs - now);
  };

  /** If a window is about to end, wait for the next one so a test stays in one bucket. */
  const avoidWindowEdge = async (windowMs: number) => {
    const now = await databaseNow();
    const left = windowMs - (now % windowMs);
    if (left < windowMs * 0.15) await sleep(left + 250);
  };

  async function loadLimiter() {
    vi.resetModules();
    return import("../server/rate-limit");
  }

  beforeAll(async () => {
    // Wake the compute so a cold start is not measured as a failure.
    await databaseNow();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    captureException.mockClear();
  });

  afterAll(async () => {
    if (enabled) await sql.query("DELETE FROM rate_limits WHERE key LIKE $1", [`${run}%`]);
  });

  it("counts down, refuses, and does not count the refused request", async () => {
    const { checkRateLimit } = await loadLimiter();
    const scope = `${run}-countdown`;
    await avoidWindowEdge(60_000);
    const results = [];
    for (let i = 0; i < 5; i++) results.push(await checkRateLimit(scope, "198.51.100.1", 3, 60_000));

    expect(results.map((r) => r.allowed)).toEqual([true, true, true, false, false]);
    expect(results.slice(0, 3).map((r) => r.remaining)).toEqual([2, 1, 0]);
    expect(results[3].resetMs).toBeGreaterThan(0);
    expect(results[3].resetMs).toBeLessThanOrEqual(60_000);

    const rows = await rowsFor(scope);
    expect(rows).toHaveLength(1);
    // Exactly 3: a statement sent twice would show 6, a counted refusal 5.
    expect(rows[0].count).toBe(3);
  }, 90_000);

  it("allows exactly 5 of 25 simultaneous requests against a limit of 5", async () => {
    const { checkRateLimit } = await loadLimiter();
    const scope = `${run}-burst`;
    const results = await Promise.all(
      Array.from({ length: 25 }, () => checkRateLimit(scope, "198.51.100.2", 5, 3_600_000)),
    );

    expect(results.filter((r) => r.allowed)).toHaveLength(5);
    const rows = await rowsFor(scope);
    expect(rows.reduce((sum, row) => sum + row.count, 0)).toBe(5);
  }, 30_000);

  it("slides: the previous window still counts in part, then stops counting", async () => {
    const { checkRateLimit } = await loadLimiter();
    const scope = `${run}-slide`;
    const windowMs = 4_000;
    const burst = async () => {
      let allowed = 0;
      for (let i = 0; i < 6; i++) {
        if ((await checkRateLimit(scope, "198.51.100.3", 4, windowMs)).allowed) allowed++;
      }
      return allowed;
    };

    await waitForWindowProgress(windowMs, 0.05);
    expect(await burst()).toBe(4);

    // Half-way through the next window the earlier 4 weigh about 2, so some
    // requests pass but not a full 4. A fixed window would allow 4; a window
    // that never slid would allow 0.
    const afterFirst = await databaseNow();
    const nextWindowHalf = (Math.floor(afterFirst / windowMs) + 1.5) * windowMs;
    await sleep(nextWindowHalf - afterFirst);
    // All six at once, so a slow link cannot spread them across the window.
    const second = (
      await Promise.all(
        Array.from({ length: 6 }, () => checkRateLimit(scope, "198.51.100.3", 4, windowMs)),
      )
    ).filter((result) => result.allowed).length;
    expect(second).toBeGreaterThanOrEqual(1);
    expect(second).toBeLessThanOrEqual(3);

    // Two whole windows later nothing earlier counts.
    await sleep(windowMs * 2);
    await waitForWindowProgress(windowMs, 0.05);
    expect(await burst()).toBe(4);
  }, 60_000);

  it("keeps the same caller under two window lengths as two counters", async () => {
    const { checkRateLimit } = await loadLimiter();
    const scope = `${run}-windows`;

    expect((await checkRateLimit(scope, "198.51.100.4", 1, 3_600_000)).allowed).toBe(true);
    expect((await checkRateLimit(scope, "198.51.100.4", 1, 7_200_000)).allowed).toBe(true);
    expect((await checkRateLimit(scope, "198.51.100.4", 1, 3_600_000)).allowed).toBe(false);
    expect((await checkRateLimit(scope, "198.51.100.4", 1, 7_200_000)).allowed).toBe(false);

    const rows = await rowsFor(scope);
    expect(rows).toHaveLength(2);
    expect(new Set(rows.map((row) => row.key)).size).toBe(2);
  }, 30_000);

  it("enforceRateLimit: 429 after the limit, hour counter independent, no IP in the table", async () => {
    const { enforceRateLimit } = await loadLimiter();
    const route = `${run}-e2e`;
    const ip = "198.51.100.77";
    await avoidWindowEdge(60_000);

    const statuses = [];
    for (let i = 0; i < 5; i++) {
      const response = await enforceRateLimit(
        new Request("https://example.com/api/test", {
          method: "POST",
          headers: { "x-forwarded-for": `${ip}, 10.0.0.1` },
        }),
        route,
        { perMinute: 3, perHour: 100 },
      );
      statuses.push(response?.status ?? 200);
      if (response) expect(Number(response.headers.get("Retry-After"))).toBeGreaterThanOrEqual(1);
    }
    expect(statuses).toEqual([200, 200, 200, 429, 429]);

    const minute = await rowsFor(`${route}:min`);
    const hour = await rowsFor(`${route}:hr`);
    expect(minute.reduce((sum, row) => sum + row.count, 0)).toBe(3);
    expect(hour.reduce((sum, row) => sum + row.count, 0)).toBe(5);
    for (const row of [...minute, ...hour]) {
      expect(row.key).not.toContain(ip);
      expect(row.key).toMatch(/^verify-[a-z0-9]+-e2e:(min|hr):[0-9a-f]{40}$/);
    }
  }, 90_000);

  it("sweeps expired counters on the next check", async () => {
    const { checkRateLimit } = await loadLimiter();
    const expiredKey = `${run}-expired:left-behind`;
    await sql.query(
      "INSERT INTO rate_limits (key, bucket, count, expires_at) VALUES ($1, 1, 9, now() - interval '1 minute')",
      [expiredKey],
    );
    expect(await rowsFor(`${run}-expired`)).toHaveLength(1);

    await checkRateLimit(`${run}-sweeper`, "198.51.100.5", 5, 60_000);

    expect(await rowsFor(`${run}-expired`)).toHaveLength(0);
  }, 30_000);

  it("an unreachable database falls back to memory, loudly, without the password", async () => {
    const password = "SuperSecretPw123";
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("DATABASE_URL", `postgresql://app_user:${password}@unreachable-host.invalid/neondb`);
    const { checkRateLimit } = await loadLimiter();
    const scope = `${run}-unreachable`;

    expect((await checkRateLimit(scope, "198.51.100.6", 1, 60_000)).allowed).toBe(true);
    expect((await checkRateLimit(scope, "198.51.100.6", 1, 60_000)).allowed).toBe(false);

    expect(errorSpy).toHaveBeenCalledTimes(2);
    expect(captureException).toHaveBeenCalledTimes(1);
    const reported = [
      ...errorSpy.mock.calls.map((call) => call.map(String).join(" ")),
      ...captureException.mock.calls.map((call) => String((call[0] as Error).message)),
    ].join("\n");
    expect(reported).toContain("did not answer");
    expect(reported).not.toContain(password);

    vi.unstubAllEnvs();
    expect(await rowsFor(scope)).toHaveLength(0);
  }, 30_000);
});
