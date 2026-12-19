import { defineConfig } from "astro/config";
import react from "@astrojs/react";
import sentry from "@sentry/astro";
import sitemap from "@astrojs/sitemap";
import vercel from "@astrojs/vercel";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  site: "https://getexpatdrive.com",
  output: "static",
  adapter: vercel(),
  // Fetch a page when the visitor hovers or focuses its link, so the click
  // feels instant.
  prefetch: { prefetchAll: true, defaultStrategy: "hover" },
  integrations: [
    react(),
    // Runtime SDK options (dsn, environment, sample rates) live in
    // sentry.client.config.ts / sentry.server.config.ts. Only build-time
    // source-map upload config belongs here.
    sentry({
      sourceMapsUploadOptions: {
        enabled: !!process.env.SENTRY_AUTH_TOKEN,
        org: "cushlabsai",
        project: "expat-driver-license-prep",
        authToken: process.env.SENTRY_AUTH_TOKEN,
      },
    }),
    sitemap({
      filter: (page) => !page.includes("/404") && !page.includes("/progress"),
    }),
  ],
  vite: {
    plugins: [tailwindcss()],
    // Dev server only: pre-bundle these up front. Otherwise Vite discovers
    // @sentry/astro late, re-bundles mid-page, and React islands fail to hydrate
    // with "react-dom/client does not provide an export named createRoot".
    optimizeDeps: {
      include: ["react", "react-dom", "react-dom/client", "react/jsx-runtime", "@sentry/astro"],
    },
    // Browser only: drop Sentry's tracing and debug code from the bundle.
    environments: {
      client: {
        define: { __SENTRY_TRACING__: "false", __SENTRY_DEBUG__: "false" },
      },
    },
    // Inline the (public-by-design) Sentry DSN and deploy environment into the
    // client bundle at build time. The browser cannot read the non-public
    // SENTRY_DSN / VERCEL_ENV at runtime, so they are baked in here and
    // consumed by sentry.client.config.ts.
    define: {
      __SENTRY_DSN__: JSON.stringify(process.env.SENTRY_DSN ?? ""),
      __SENTRY_ENVIRONMENT__: JSON.stringify(
        process.env.VERCEL_ENV || "development",
      ),
    },
  },
});
