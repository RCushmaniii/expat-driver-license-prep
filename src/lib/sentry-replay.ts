// Its own module so the bundler puts the recorder in a separate file that
// sentry.client.config.ts can load after the page.
export { replayIntegration } from "@sentry/astro";
