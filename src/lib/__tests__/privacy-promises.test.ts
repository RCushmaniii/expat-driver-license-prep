import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { watchForErase } from "../erase-watch";
import { ERASED_SIGNAL, KEY_PREFIX, clearLocalProgress } from "../progress-transfer";

// Promises made on /privacy that the code has broken before (found 2026-12-19).

const { init, httpIntegration, replayIntegration } = vi.hoisted(() => ({
  init: vi.fn(),
  httpIntegration: vi.fn((options: unknown) => ({ name: "Http", options })),
  replayIntegration: vi.fn(),
}));
vi.mock("@sentry/astro", () => ({ init, httpIntegration, replayIntegration, addIntegration: vi.fn() }));
vi.mock("@lib/server/rate-limit", () => ({ enforceRateLimit: async () => null }));
vi.mock("@lib/server/env", () => ({ readEnv: () => "set" }));
vi.mock("@anthropic-ai/sdk", () => ({
  default: class {
    messages = { create: async () => ({ content: [{ type: "text", text: "Well done." }], usage: { output_tokens: 3 } }) };
  },
}));

const src = join(__dirname, "../..");
const sources = readdirSync(src, { recursive: true, encoding: "utf8" })
  .filter((f) => /\.(ts|tsx|astro)$/.test(f) && !f.includes("__tests__"))
  .map((f) => readFileSync(join(src, f), "utf8"));

const names = (list: { name: string }[]) => list.map((i) => i.name);

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("what Sentry receives from the server", () => {
  // Sentry's own filter misses Vercel's copy of the visitor's IP address.
  it("is neither the visitor's IP address nor what they sent, and nothing without an error", async () => {
    init.mockClear();
    await import("../../middleware");
    const { beforeSend, integrations } = init.mock.calls[0][0];
    const sent = beforeSend({
      message: "boom",
      request: {
        method: "POST",
        url: "https://getexpatdrive.com/api/ai/readiness?t=typed",
        query_string: "t=typed",
        data: '{"readinessScore":41}',
        cookies: { a: "b" },
        headers: { "x-vercel-proxied-for": "203.0.113.9", "x-vercel-ip-city": "Guadalajara" },
      },
    });
    expect(sent).toEqual({
      message: "boom",
      request: { method: "POST", url: "https://getexpatdrive.com/api/ai/readiness" },
    });
    expect(beforeSend({ message: "no request" })).toEqual({ message: "no request" });

    const kept = integrations([{ name: "ProcessSession" }, { name: "Http" }, { name: "OnUncaughtException" }]);
    expect(names(kept)).toEqual(["OnUncaughtException", "Http"]);
    expect(kept[1].options).toEqual({ trackIncomingRequestsAsSessions: false, maxIncomingRequestBodySize: "none" });
  });
});

describe("what Sentry receives from the browser", () => {
  it("is nothing on a page view, and a recording of minutes, not an hour", async () => {
    init.mockClear();
    vi.stubGlobal("__SENTRY_DSN__", "");
    vi.stubGlobal("__SENTRY_ENVIRONMENT__", "test");
    vi.stubGlobal("document", { readyState: "complete" });
    vi.stubGlobal("window", { requestIdleCallback: true });
    vi.stubGlobal("requestIdleCallback", (f: () => void) => f());
    await import("../../../sentry.client.config");

    const { integrations, replaysSessionSampleRate } = init.mock.calls[0][0];
    expect(names(integrations([{ name: "BrowserSession" }, { name: "GlobalHandlers" }]))).toEqual(["GlobalHandlers"]);
    expect(replaysSessionSampleRate).toBe(0);
    await vi.waitFor(() => expect(replayIntegration).toHaveBeenCalledTimes(1));
    expect(replayIntegration.mock.calls[0][0]).toEqual({ maxReplayDuration: 5 * 60 * 1000, stickySession: false });
  });
});

describe("AI routes", () => {
  it("do not log what the student sent", async () => {
    const lines: string[] = [];
    for (const m of ["log", "info", "warn", "error"] as const)
      vi.spyOn(console, m).mockImplementation((...a) => void lines.push(a.join(" ")));
    const post = async (route: { POST: unknown }, body: unknown) => {
      const request = new Request("https://getexpatdrive.com/api", { method: "POST", body: JSON.stringify(body) });
      const res = await (route.POST as (c: { request: Request }) => Promise<Response>)({ request });
      expect(res.status).toBe(200);
    };
    await post(await import("../../pages/api/ai/readiness"), {
      readinessScore: 41.25,
      confidenceLevel: "MARK-level",
      examCount: 777,
      passRate: 12.75,
      weakestCategory: "MARK-weak",
      categoryBreakdown: [{ category: "MARK-cat", accuracy: 33.25, questionsSeen: 888 }],
    });
    await post(await import("../../pages/api/ai/explain"), {
      questionText: "MARK-question",
      userAnswer: "MARK-a",
      correctAnswer: "MARK-b",
      existingExplanation: "MARK-why",
      options: [{ key: "a", text: "MARK-option", isCorrect: true }],
    });
    expect(lines).toHaveLength(2);
    expect(lines.join("\n")).not.toMatch(/MARK|41\.25|12\.75|33\.25|777|888/);
  });
});

describe("Clear all study data", () => {
  function stubStorage(data: Record<string, string>, removeItem?: () => void) {
    const store: Record<string, string> = { ...data };
    const hidden = (value: unknown) => ({ value, enumerable: false });
    const signals: string[] = [];
    Object.defineProperties(store, {
      setItem: hidden((k: string, v: string) => {
        signals.push(k);
        store[k] = v;
      }),
      getItem: hidden((k: string) => store[k] ?? null),
      removeItem: hidden(removeItem ?? ((k: string) => delete store[k])),
      key: hidden((i: number) => Object.keys(store)[i] ?? null),
      length: { get: () => Object.keys(store).length, enumerable: false },
    });
    vi.stubGlobal("localStorage", store);
    return { store, signals };
  }

  it("removes everything ExpatDrive saved, nothing else, and tells other tabs", () => {
    const { store, signals } = stubStorage({
      expatdrive_progress: "{}",
      "expatdrive:question-outcomes": "{}",
      "expatdrive:exam-session": "{}",
      "some-other-site": "x",
    });
    expect(clearLocalProgress()).toBe(true);
    expect(Object.keys(store)).toEqual(["some-other-site"]);
    expect(signals).toEqual([ERASED_SIGNAL]);
  });

  it("says so when the browser refuses", () => {
    stubStorage({ expatdrive_progress: "{}" }, () => {
      throw new Error("blocked");
    });
    expect(clearLocalProgress()).toBe(false);
  });

  it("restarts pages that still hold the erased data in memory", () => {
    stubStorage({ "expatdrive:exam-session": "{}" });
    const on: Record<string, (e: object) => void> = {};
    const reload = vi.fn();
    watchForErase({ addEventListener: (t: string, f: never) => (on[t] = f), location: { reload } } as never);

    // Finishing an exam in another tab removes a key too; that is not an erase.
    on.storage({ key: "expatdrive:exam-session", newValue: null });
    on.storage({ key: ERASED_SIGNAL, newValue: null });
    expect(reload).not.toHaveBeenCalled();
    on.storage({ key: ERASED_SIGNAL, newValue: "1" });
    expect(reload).toHaveBeenCalledTimes(1);

    on.pagehide({});
    on.pageshow({ persisted: true });
    expect(reload).toHaveBeenCalledTimes(1);
    clearLocalProgress();
    on.pageshow({ persisted: true });
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it("can reach every storage key in the source, because each starts with the prefix", () => {
    const keys = sources
      .filter((text) => text.includes("localStorage"))
      .flatMap((text) => [
        ...text.matchAll(/const \w*KEY = "([^"]+)"/g),
        ...text.matchAll(/localStorage\.(?:get|set|remove)Item\("([^"]+)"/g),
      ])
      .map((m) => m[1]);
    expect(keys.length).toBeGreaterThanOrEqual(5);
    for (const key of keys) expect(key.startsWith(KEY_PREFIX), key).toBe(true);
  });

  it("is on the Progress page, and every page watches for it", () => {
    expect(readFileSync(join(src, "pages/progress.astro"), "utf8")).toContain("<ClearData client:");
    expect(readFileSync(join(src, "layouts/MainLayout.astro"), "utf8")).toContain("watchForErase(window)");
  });
});

it("no page claims that nothing is ever sent", () => {
  const text = sources.join("\n").replace(/\s+/g, " ");
  expect(text).not.toMatch(/no data is sent to any server|nothing is sent to us|never sent to us/i);
});
