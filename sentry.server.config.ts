import * as Sentry from "@sentry/astro";

// Server-side init runs in the Vercel Node runtime, where process.env is
// available at request time — no build-time inlining needed.
// Loaded by src/middleware.ts; see the note there before moving it.
//
// Errors only, no performance traces: the SDK attaches the visitor's IP address
// (http.client_ip) to every server trace, and the privacy policy says Sentry
// gets error reports. Update /privacy first if you ever add tracesSampleRate.
Sentry.init({
  dsn: process.env.SENTRY_DSN,
  environment: process.env.VERCEL_ENV || "development",
  // The defaults also count every request and report the totals, error or not.
  // /privacy says Sentry hears from us only when something breaks.
  integrations: (defaults) => [
    ...defaults.filter((i) => i.name !== "ProcessSession" && i.name !== "Http"),
    Sentry.httpIntegration({ trackIncomingRequestsAsSessions: false, maxIncomingRequestBodySize: "none" }),
  ],
  // By default the SDK attaches the whole request: the body (a student's scores
  // or answer) and every header, including Vercel's x-vercel-proxied-for, which
  // is the visitor's IP address and which Sentry's own IP filter misses (tested
  // 2026-12-19). Method and path are all we need, and all /privacy covers.
  beforeSend(event) {
    if (event.request) {
      event.request = { method: event.request.method, url: event.request.url?.split("?")[0] };
    }
    return event;
  },
});
