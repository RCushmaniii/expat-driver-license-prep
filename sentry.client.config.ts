import * as Sentry from "@sentry/astro";

// DSN and environment are inlined at build time via Vite `define` in
// astro.config.mjs. The browser bundle cannot read the non-public SENTRY_DSN /
// VERCEL_ENV at runtime, so they must be baked in during the build — this
// mirrors what the @sentry/astro integration did before the options were moved
// out of astro.config.mjs.
Sentry.init({
  dsn: __SENTRY_DSN__,
  environment: __SENTRY_ENVIRONMENT__,
  replaysSessionSampleRate: 0,
  replaysOnErrorSampleRate: 1.0,
  // Errors thrown by scripts the browser injects into our pages. These are not
  // reachable from our bundle and nothing user-facing breaks, but they arrive
  // as unhandled rejections on the page and each one otherwise burns a session
  // replay against the quota.
  ignoreErrors: [
    // DuckDuckGo's iOS/macOS browser injects user scripts that call its native
    // message broker. When the page origin isn't allowlisted for the feature
    // being invoked, the broker rejects with BrokerError.policyRestriction,
    // whose errorDescription is the literal string "invalid origin".
    // See duckduckgo/apple-browsers UserScriptMessaging.swift.
    "invalid origin",
    // Benign layout notification the spec requires browsers to fire; not a fault.
    "ResizeObserver loop",
  ],
});

// The replay recorder is most of Sentry's weight, so it loads once the page is
// done and the browser is idle. An error before that is still reported, only
// without a recording. No performance traces: /privacy does not cover them, so
// update that page before adding browserTracingIntegration (and the
// __SENTRY_TRACING__ flag in astro.config.mjs).
function loadReplay() {
  import("./src/lib/sentry-replay")
    .then(({ replayIntegration }) => Sentry.addIntegration(replayIntegration()))
    .catch(() => {
      /* Blocked or offline: error reports still work. */
    });
}

function whenIdle() {
  if ("requestIdleCallback" in window) requestIdleCallback(loadReplay, { timeout: 5000 });
  else setTimeout(loadReplay, 2000);
}

if (document.readyState === "complete") whenIdle();
else window.addEventListener("load", whenIdle, { once: true });
