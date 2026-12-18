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

  it("gives up after 2 seconds and falls back", async () => {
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

    await vi.advanceTimersByTimeAsync(1_900);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(200);

    const result = await pending;
    expect(result.allowed).toBe(true);
    expect(fetchStub).toHaveBeenCalledTimes(1);
    expect(String(errorSpy.mock.calls[0][0])).toContain("no answer after 2000 ms");
  });
});

describe("a malformed connection string never reaches a log line or Sentry", () => {
  const malformed = [
    ["saved with quotes around it", `"postgresql://app_user:${PASSWORD}@ep-test.us-west-2.aws.neon.tech/neondb"`],
    ["missing the scheme", `app_user:${PASSWORD}@ep-test.us-west-2.aws.neon.tech/neondb`],
    ["containing a space", `postgresql://app_user:${PASSWORD} @ep-test.us-west-2.aws.neon.tech/neondb`],
    ["missing the database name", `postgresql://app_user:${PASSWORD}@ep-test.us-west-2.aws.neon.tech`],
    ["not an address at all", `${PASSWORD}`],
  ] as const;

  it.each(malformed)("%s", async (_name, url) => {
    const fetchStub = vi.fn().mockRejectedValue(new TypeError("fetch failed"));
    vi.stubGlobal("fetch", fetchStub);
    vi.stubEnv("DATABASE_URL", url);
    const { enforceRateLimit } = await loadLimiter();

    // The request is still served, on the fallback.
    expect(await enforceRateLimit(request(), "test-route", { perMinute: 5, perHour: 5 })).toBeNull();

    expect(errorSpy).toHaveBeenCalled();
    expect(captureException).toHaveBeenCalledTimes(1);
    expect(everythingReported()).not.toContain(PASSWORD);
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

  it("keeps only the first line and at most 200 characters", async () => {
    const { scrubFailureMessage } = await loadLimiter();
    const scrubbed = scrubFailureMessage(`${"x".repeat(500)}\nsecond line`);
    expect(scrubbed).toHaveLength(200);
    expect(scrubbed).not.toContain("second line");
  });
});
