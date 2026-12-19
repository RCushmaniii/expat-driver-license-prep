import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { captureException } = vi.hoisted(() => ({ captureException: vi.fn() }));
vi.mock("@sentry/astro", () => ({ captureException }));

/** A fresh copy of the module, so per-instance state does not leak between tests. */
async function loadLimiter() {
  vi.resetModules();
  return import("../server/rate-limit");
}

const PASSWORD = "SuperSecretPw123";
const GOOD_URL = `postgresql://app_user:${PASSWORD}@ep-test-000000.us-west-2.aws.neon.tech/neondb?sslmode=require`;

let errorSpy: ReturnType<typeof vi.spyOn>;
let warnSpy: ReturnType<typeof vi.spyOn>;
let logSpy: ReturnType<typeof vi.spyOn>;

/** Every line written to the console plus everything sent to Sentry, as one string. */
function everythingReported(): string {
  const lines = [errorSpy, warnSpy, logSpy].flatMap((spy) =>
    spy.mock.calls.map((call: unknown[]) => call.map(String).join(" ")),
  );
  const sentry = captureException.mock.calls.map((call) =>
    call
      .map((arg) => (arg instanceof Error ? `${arg.message} ${arg.stack}` : JSON.stringify(arg)))
      .join(" "),
  );
  return [...lines, ...sentry].join("\n");
}

function request(ip = "203.0.113.7"): Request {
  return new Request("https://example.com/api/test", {
    method: "POST",
    headers: { "x-forwarded-for": ip },
  });
}

beforeEach(() => {
  captureException.mockClear();
  errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
  logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
  vi.stubEnv("DATABASE_URL", "");
  vi.stubEnv("VERCEL_ENV", "");
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("getClientIp", () => {
  it("uses the first x-forwarded-for entry", async () => {
    const { getClientIp } = await loadLimiter();
    const req = new Request("https://example.com/api/test", {
      headers: { "x-forwarded-for": "203.0.113.7, 10.0.0.1" },
    });
    expect(getClientIp(req)).toBe("203.0.113.7");
  });

  it("falls back to x-real-ip", async () => {
    const { getClientIp } = await loadLimiter();
    const req = new Request("https://example.com/api/test", {
      headers: { "x-real-ip": "203.0.113.9" },
    });
    expect(getClientIp(req)).toBe("203.0.113.9");
  });

  it("returns 'unknown' when no proxy headers exist", async () => {
    const { getClientIp } = await loadLimiter();
    expect(getClientIp(new Request("https://example.com/api/test"))).toBe("unknown");
  });
});

describe("without a database (local development, CI, previews)", () => {
  it("still limits, in memory: counts down, then refuses with Retry-After", async () => {
    const { enforceRateLimit } = await loadLimiter();
    const limits = { perMinute: 2, perHour: 50 };

    expect(await enforceRateLimit(request(), "test-route", limits)).toBeNull();
    expect(await enforceRateLimit(request(), "test-route", limits)).toBeNull();

    const refused = await enforceRateLimit(request(), "test-route", limits);
    expect(refused?.status).toBe(429);
    const retryAfter = Number(refused?.headers.get("Retry-After"));
    expect(retryAfter).toBeGreaterThanOrEqual(1);
    expect(retryAfter).toBeLessThanOrEqual(60);

    // The refusal is logged, without the caller's IP address.
    expect(everythingReported()).toContain("Rate limit exceeded");
    expect(everythingReported()).not.toContain("203.0.113.7");
  });

  it("counts each route and each caller separately", async () => {
    const { enforceRateLimit } = await loadLimiter();
    const limits = { perMinute: 1, perHour: 50 };

    expect(await enforceRateLimit(request("203.0.113.7"), "route-a", limits)).toBeNull();
    expect(await enforceRateLimit(request("203.0.113.8"), "route-a", limits)).toBeNull();
    expect(await enforceRateLimit(request("203.0.113.7"), "route-b", limits)).toBeNull();
    expect((await enforceRateLimit(request("203.0.113.7"), "route-a", limits))?.status).toBe(429);
  });

  it("enforces the hourly cap after the minute window has passed", async () => {
    vi.useFakeTimers();
    const { enforceRateLimit } = await loadLimiter();
    const limits = { perMinute: 2, perHour: 3 };

    expect(await enforceRateLimit(request(), "test-route", limits)).toBeNull();
    expect(await enforceRateLimit(request(), "test-route", limits)).toBeNull();
    vi.advanceTimersByTime(61_000);
    expect(await enforceRateLimit(request(), "test-route", limits)).toBeNull();
    vi.advanceTimersByTime(61_000);

    const refused = await enforceRateLimit(request(), "test-route", limits);
    expect(refused?.status).toBe(429);
    expect(Number(refused?.headers.get("Retry-After"))).toBeGreaterThan(60);
  });

  it("clean-up trims each counter against its own window, not the caller's", async () => {
    vi.useFakeTimers();
    const { checkRateLimit } = await loadLimiter();

    expect((await checkRateLimit("slow:hr", "a", 1, 3_600_000)).allowed).toBe(true);
    // Six minutes later a one-minute check triggers the periodic clean-up.
    vi.advanceTimersByTime(6 * 60_000);
    expect((await checkRateLimit("fast:min", "b", 5, 60_000)).allowed).toBe(true);
    // The hourly hit is six minutes old and must still count.
    expect((await checkRateLimit("slow:hr", "a", 1, 3_600_000)).allowed).toBe(false);
  });

  it("warns once and stays out of Sentry outside production", async () => {
    const { checkRateLimit } = await loadLimiter();
    await checkRateLimit("s", "a", 5, 60_000);
    await checkRateLimit("s", "a", 5, 60_000);

    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(String(warnSpy.mock.calls[0][0])).toContain("DATABASE_URL is not set");
    expect(captureException).not.toHaveBeenCalled();
  });

  it("reports to Sentry once when production has no database configured", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    const { checkRateLimit } = await loadLimiter();
    await checkRateLimit("s", "a", 5, 60_000);
    await checkRateLimit("s", "a", 5, 60_000);

    expect(captureException).toHaveBeenCalledTimes(1);
  });
});

describe("when the database does not answer", () => {
  it("falls back to memory, sends each statement once, logs every failure, reports to Sentry once", async () => {
    const fetchStub = vi.fn().mockRejectedValue(new TypeError("fetch failed"));
    vi.stubGlobal("fetch", fetchStub);
    vi.stubEnv("DATABASE_URL", GOOD_URL);
    const { checkRateLimit } = await loadLimiter();

    const first = await checkRateLimit("s", "a", 2, 60_000);
    expect(first.allowed).toBe(true);
    // One check is one statement. A second send would count the request twice.
    expect(fetchStub).toHaveBeenCalledTimes(1);

    expect((await checkRateLimit("s", "a", 2, 60_000)).allowed).toBe(true);
    // The fallback still limits.
    expect((await checkRateLimit("s", "a", 2, 60_000)).allowed).toBe(false);

    expect(fetchStub).toHaveBeenCalledTimes(3);
    expect(errorSpy).toHaveBeenCalledTimes(3);
    expect(String(errorSpy.mock.calls[0][0])).toContain("did not answer");
    expect(captureException).toHaveBeenCalledTimes(1);
    expect(everythingReported()).not.toContain(PASSWORD);
  });

  it("gives up after 5 seconds and falls back", async () => {
    vi.useFakeTimers();
    const fetchStub = vi.fn().mockReturnValue(new Promise(() => {}));
    vi.stubGlobal("fetch", fetchStub);
    vi.stubEnv("DATABASE_URL", GOOD_URL);
    const { checkRateLimit } = await loadLimiter();

    let settled = false;
    const pending = checkRateLimit("s", "a", 2, 60_000).then((result) => {
      settled = true;
      return result;
    });

    await vi.advanceTimersByTimeAsync(4_900);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(200);

    const result = await pending;
    expect(result.allowed).toBe(true);
    expect(fetchStub).toHaveBeenCalledTimes(1);
    expect(String(errorSpy.mock.calls[0][0])).toContain("no answer after 5000 ms");
  });
});

describe("a malformed connection string never reaches a log line or Sentry", () => {
  const malformed = [
    ["saved with quotes around it", `"postgresql://app_user:${PASSWORD}@ep-test.us-west-2.aws.neon.tech/neondb"`],
    ["missing the scheme", `app_user:${PASSWORD}@ep-test.us-west-2.aws.neon.tech/neondb`],
    ["containing a space", `postgresql://app_user:${PASSWORD} @ep-test.us-west-2.aws.neon.tech/neondb`],
    ["missing the database name", `postgresql://app_user:${PASSWORD}@ep-test.us-west-2.aws.neon.tech`],
    ["missing the password", "postgresql://app_user@ep-test.us-west-2.aws.neon.tech/neondb"],
    ["the wrong kind of address", `https://app_user:${PASSWORD}@ep-test.us-west-2.aws.neon.tech/neondb`],
    ["not an address at all", `${PASSWORD}`],
    // Line breaks of every kind: a wrapped paste. These got past a scrub that
    // worked line by line (independent review, 2026-12-18).
    ["no scheme, CRLF inside", `app_user:${PASSWORD}@host\r\n/neondb`],
    ["a carriage return after the password", `app_user:${PASSWORD}\r@host/neon\ndb`],
    ["a Unicode line separator in the host", `app_user:${PASSWORD}@ep-test\u2028.neon.tech/neon\ndb`],
    ["a space, a bad port and CRLF", `postgresql:// app_user:${PASSWORD}@host:abc/neon\r\ndb`],
    ["a space in the user, a bad port and CR", `postgresql://app user:${PASSWORD}@host:abc/neon\rdb`],
    ["a trailing line break", `${GOOD_URL}\n`],
    ["a tab inside", `postgresql://app_user:${PASSWORD}@ep-test.us-west-2.aws\t.neon.tech/neondb`],
  ] as const;

  it.each(malformed)("%s", async (_name, url) => {
    const fetchStub = vi.fn().mockRejectedValue(new TypeError("fetch failed"));
    vi.stubGlobal("fetch", fetchStub);
    vi.stubEnv("DATABASE_URL", url);
    const { enforceRateLimit } = await loadLimiter();

    // The request is still served, on the fallback.
    expect(await enforceRateLimit(request(), "test-route", { perMinute: 5, perHour: 5 })).toBeNull();

    // The value is refused before the driver, which would quote it, sees it.
    expect(fetchStub).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalledTimes(2);
    expect(String(errorSpy.mock.calls[0][0])).toContain("DATABASE_URL is not a valid connection string");
    expect(captureException).toHaveBeenCalledTimes(1);

    const reported = everythingReported();
    expect(reported).not.toContain(PASSWORD);
    expect(reported).not.toContain("app_user");
  });
});

describe("what is sent to the database", () => {
  interface Sent {
    query: string;
    params: string[];
  }
  const sent = (fetchStub: ReturnType<typeof vi.fn>): Sent[] =>
    fetchStub.mock.calls.map((call) => JSON.parse(String((call[1] as RequestInit).body)) as Sent);

  /** One check against a database that fails, returning the key it tried to store. */
  async function keyFor(url: string, scope: string, identifier: string, windowMs: number) {
    const fetchStub = vi.fn().mockRejectedValue(new TypeError("fetch failed"));
    vi.stubGlobal("fetch", fetchStub);
    vi.stubEnv("DATABASE_URL", url);
    const { checkRateLimit } = await loadLimiter();
    await checkRateLimit(scope, identifier, 5, windowMs);
    return sent(fetchStub)[0].params[0];
  }

  it("sends a keyed hash per route and window, the limits unchanged, and never the IP address", async () => {
    const fetchStub = vi.fn().mockRejectedValue(new TypeError("fetch failed"));
    vi.stubGlobal("fetch", fetchStub);
    vi.stubEnv("DATABASE_URL", GOOD_URL);
    const { enforceRateLimit } = await loadLimiter();

    await enforceRateLimit(request("203.0.113.7"), "ai-explain", { perMinute: 10, perHour: 50 });

    // One statement for the minute and one for the hour, each sent once.
    expect(fetchStub).toHaveBeenCalledTimes(2);
    const statements = sent(fetchStub).sort((a, b) => Number(a.params[1]) - Number(b.params[1]));
    expect(statements[0].params[0]).toMatch(/^ai-explain:min:[0-9a-f]{40}$/);
    expect(statements[0].params.slice(1).map(Number)).toEqual([60_000, 10]);
    expect(statements[1].params[0]).toMatch(/^ai-explain:hr:[0-9a-f]{40}$/);
    expect(statements[1].params.slice(1).map(Number)).toEqual([3_600_000, 50]);

    for (const call of fetchStub.mock.calls) {
      expect(String((call[1] as RequestInit).body)).not.toContain("203.0.113.7");
    }
    for (const statement of statements) {
      expect(statement.query).toContain("FOR UPDATE SKIP LOCKED");
      expect(statement.query).toContain("ON CONFLICT (key, bucket) DO UPDATE");
    }
  });

  it("gives one caller one key, and a different caller, window or database a different one", async () => {
    const base = await keyFor(GOOD_URL, "tts:min", "203.0.113.7", 60_000);

    expect(await keyFor(GOOD_URL, "tts:min", "203.0.113.7", 60_000)).toBe(base);
    expect(await keyFor(GOOD_URL, "tts:min", "203.0.113.8", 60_000)).not.toBe(base);
    expect(await keyFor(GOOD_URL, "tts:min", "203.0.113.7", 3_600_000)).not.toBe(base);
    // Keyed, not a bare hash: the same address under another secret is another key.
    const otherDatabase = GOOD_URL.replace(PASSWORD, "AnotherPassword456");
    expect(await keyFor(otherDatabase, "tts:min", "203.0.113.7", 60_000)).not.toBe(base);
  });
});

describe("the database's answer", () => {
  function answer(count: number | null, weighted: number, progress: number) {
    return vi.fn().mockImplementation(
      async () =>
        new Response(
          JSON.stringify({
            fields: [
              { name: "count", dataTypeID: 23 },
              { name: "weighted", dataTypeID: 701 },
              { name: "progress", dataTypeID: 701 },
            ],
            command: "SELECT",
            rowCount: 1,
            rows: [[count === null ? null : String(count), String(weighted), String(progress)]],
            rowAsArray: true,
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
    );
  }

  it("a counted request is allowed, with what remains after the previous window's share", async () => {
    vi.stubGlobal("fetch", answer(3, 1.5, 0.25));
    vi.stubEnv("DATABASE_URL", GOOD_URL);
    const { checkRateLimit } = await loadLimiter();

    expect(await checkRateLimit("s", "a", 10, 60_000)).toEqual({
      allowed: true,
      remaining: 5, // floor(10 - 1.5 - 3)
      resetMs: 45_000,
    });
    expect(errorSpy).not.toHaveBeenCalled();
    expect(captureException).not.toHaveBeenCalled();
  });

  it("a null count is a refusal: 429 with Retry-After at the end of the window", async () => {
    vi.stubGlobal("fetch", answer(null, 4, 0.75));
    vi.stubEnv("DATABASE_URL", GOOD_URL);
    const { enforceRateLimit } = await loadLimiter();

    const refused = await enforceRateLimit(request(), "test-route", { perMinute: 5, perHour: 50 });
    expect(refused?.status).toBe(429);
    expect(refused?.headers.get("Content-Type")).toBe("application/json");
    // The minute counter is reported first: a quarter of 60 seconds is left.
    expect(refused?.headers.get("Retry-After")).toBe("15");
    expect(await refused?.json()).toEqual({ error: "Too many requests — please slow down." });
  });

  it("an answer with no row falls back instead of throwing", async () => {
    const empty = vi.fn().mockImplementation(
      async () =>
        new Response(
          JSON.stringify({ fields: [], command: "SELECT", rowCount: 0, rows: [], rowAsArray: true }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
    );
    vi.stubGlobal("fetch", empty);
    vi.stubEnv("DATABASE_URL", GOOD_URL);
    const { checkRateLimit } = await loadLimiter();

    expect((await checkRateLimit("s", "a", 1, 60_000)).allowed).toBe(true);
    expect((await checkRateLimit("s", "a", 1, 60_000)).allowed).toBe(false);
    expect(String(errorSpy.mock.calls[0][0])).toContain("returned no row");
  });
});

describe("scrubFailureMessage", () => {
  it("drops everything after the words 'connection string'", async () => {
    const { scrubFailureMessage } = await loadLimiter();
    const scrubbed = scrubFailureMessage(
      `Database connection string format for neon() should be: postgresql://user:password@host.tld/dbname?option=value. Connection string: "postgres://u:${PASSWORD}@h/db"`,
    );
    expect(scrubbed).not.toContain(PASSWORD);
    expect(scrubbed).not.toContain("postgres://");
  });

  it("drops anything shaped like an address", async () => {
    const { scrubFailureMessage } = await loadLimiter();
    expect(scrubFailureMessage(`could not reach postgresql://u:${PASSWORD}@h/db today`)).toBe(
      "could not reach [address removed] today",
    );
  });

  it("cuts out the configured value and its password wherever they appear", async () => {
    const { scrubFailureMessage } = await loadLimiter();
    const scrubbed = scrubFailureMessage(`auth failed for app_user with ${PASSWORD}`, GOOD_URL);
    expect(scrubbed).not.toContain(PASSWORD);
  });

  it("holds for the driver's own wording, whatever line breaks the value contains", async () => {
    const { scrubFailureMessage } = await loadLimiter();
    const values = [
      GOOD_URL,
      `app_user:${PASSWORD}@host\r\n/neondb`,
      `app_user:${PASSWORD}\r@host/neon\ndb`,
      `app_user:${PASSWORD}@ep-test\u2028.neon.tech/neon\ndb`,
      `postgresql:// app_user:${PASSWORD}@host:abc/neon\r\ndb`,
      `postgresql://app user:${PASSWORD}@host:abc/neon\rdb`,
      `\u2029${PASSWORD}`,
    ];
    for (const value of values) {
      // The exact sentence @neondatabase/serverless 1.2.2 throws on a bad value.
      const message = `Database connection string provided to \`neon()\` is not a valid URL. Connection string: ${value}`;
      expect(scrubFailureMessage(message, value)).not.toContain(PASSWORD);
      expect(scrubFailureMessage(message)).not.toContain(PASSWORD);
      const bracketed = `not a valid URL (connection string: ${value})`;
      expect(scrubFailureMessage(bracketed, value)).not.toContain(PASSWORD);
      expect(scrubFailureMessage(bracketed)).not.toContain(PASSWORD);
    }
  });

  it("cuts out a percent-encoded password in both its forms", async () => {
    const { scrubFailureMessage } = await loadLimiter();
    const url = "postgresql://app_user:p%40ss%2Fword99@ep-test.us-west-2.aws.neon.tech/neondb";
    const scrubbed = scrubFailureMessage('password authentication failed: "p@ss/word99" (p%40ss%2Fword99)', url);
    expect(scrubbed).not.toContain("p@ss/word99");
    expect(scrubbed).not.toContain("p%40ss%2Fword99");
  });

  it("keeps only the first line and at most 200 characters", async () => {
    const { scrubFailureMessage } = await loadLimiter();
    const scrubbed = scrubFailureMessage(`${"x".repeat(500)}\nsecond line`);
    expect(scrubbed).toHaveLength(200);
    expect(scrubbed).not.toContain("second line");
  });
});
