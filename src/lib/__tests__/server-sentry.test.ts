import { describe, expect, it, vi } from "vitest";

const { init } = vi.hoisted(() => ({ init: vi.fn() }));
vi.mock("@sentry/astro", () => ({ init }));

// @sentry/astro only injects the server setup into pages, and every page here
// is prerendered. Without the middleware no API route error reaches Sentry,
// and nothing fails to say so.
describe("server error reporting", () => {
  it("is started by the middleware, without traces, and passes the request on", async () => {
    const { onRequest } = await import("../../middleware");

    expect(init).toHaveBeenCalledTimes(1);
    // Server traces would send visitor IP addresses to Sentry.
    expect(init.mock.calls[0][0]).not.toHaveProperty("tracesSampleRate");

    const response = new Response("ok");
    const result = await onRequest({} as never, async () => response);
    expect(result).toBe(response);
  });
});
