// Starts Sentry on the server. Do not delete this file because it "does nothing".
//
// @sentry/astro loads sentry.server.config.ts by injecting it into PAGES only.
// Every page here is prerendered, so the one thing that runs on the server, the
// API routes, never loaded it: captureException was a silent no-op and no
// server error ever reached Sentry (found 2026-12-19 by breaking the rate
// limiter's database on a preview deployment). Middleware is loaded before
// every server route, so importing the setup here covers all of them.
import "../sentry.server.config";
import type { MiddlewareHandler } from "astro";

export const onRequest: MiddlewareHandler = (_context, next) => next();
