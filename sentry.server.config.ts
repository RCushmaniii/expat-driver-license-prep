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
});
