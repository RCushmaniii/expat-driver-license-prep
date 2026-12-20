# ExpatDrive — agent instructions

## Project Overview

ExpatDrive is a bilingual study companion for English-speaking expats preparing for foreign driver's license exams. Phase 1 targets the Jalisco, Mexico written exam with 103 official questions. The app provides practice exams, flashcards with spaced repetition, vocabulary drills, process guide, insurance/rental guides, and AI-powered study coaching. Live at https://getexpatdrive.com

## Tech Stack

- Astro 7.4 (static site framework with islands architecture; requires Node >= 22.23.4)
- React 19 (interactive components — quiz, flashcards, progress tracking)
- TypeScript 6
- Tailwind CSS 4
- Vitest 5 (163 tests, plus 7 that run only against the real database: business logic, API input validation, the rate limiter's fallback and log scrubbing, TTS allowlist, exam sessions, next-step logic, a content-quality gate over every question, translation, and vocabulary term, and a check that every served sign has an image and a credit)
- Sentry (error monitoring via @sentry/astro). The server side is started by `src/middleware.ts`, because the integration only loads `sentry.server.config.ts` from pages and every page is prerendered. Server reports errors only: traces would send visitor IPs, which the privacy policy does not cover. `beforeSend` in `sentry.server.config.ts` cuts every report's request down to method and path, because the SDK otherwise attaches the body and Vercel's copy of the visitor's IP.
- SM-2 spaced repetition algorithm (client-side)
- Claude API (`claude-haiku-5-5`, effort low; config in `src/lib/server/claude.ts`) for AI study coaching (readiness analysis, question explanations)
- Neon Postgres rate limiting on all paid API routes (sliding window, one SQL statement per check via `@neondatabase/serverless`, no ORM; in-memory fallback that logs and reports to Sentry)
- localStorage (Phase 1 persistence) → Supabase (Phase 2)
- Vercel (deployment — static output with server-rendered API routes via @astrojs/vercel adapter)

## Project Structure

```
expatdrive/
├── src/
│   ├── layouts/              # Astro layouts
│   ├── pages/                # Astro pages (country/region routing)
│   │   ├── countries/mexico/jalisco/
│   │   ├── api/ai/           # Server-rendered API routes (readiness, explain)
│   │   └── api/tts/          # Azure Neural TTS proxy (GET, CDN-cached, allowlisted to study content)
│   ├── components/
│   │   ├── astro/            # Static Astro components
│   │   └── react/            # Interactive React islands
│   ├── lib/                  # Utilities (SR algorithm, question bank, progress store, types)
│   └── styles/               # Tailwind + custom CSS (self-hosted Inter font)
├── content/
│   └── countries/mexico/jalisco/  # Question bank, vocabulary, process guide, insurance/rental guides, metadata
├── public/
│   ├── data/jalisco/             # Client-side JSON (questions.json, vocabulary.json)
│   ├── fonts/                    # Self-hosted Inter, one variable WOFF2 (400 to 700)
│   ├── signs/                    # Road sign SVGs (15 Mexican NOM-034-SCT-2 signs)
│   ├── favicon.svg               # Navy steering wheel with road motif
│   ├── og-image.png              # 1200x630 social sharing image
│   └── robots.txt
├── scripts/
│   └── generate-og.mjs          # One-time OG image generator (sharp)
├── docs/                         # Brand & design system documentation
```

## Development Commands

```powershell
# Install dependencies
pnpm install

# Run development server
pnpm dev

# Run tests
pnpm test

# Run tests in watch mode
pnpm test:watch

# Type check Astro components
pnpm check

# Build for production
pnpm build

# Preview production build
pnpm preview

# Regenerate OG image
node scripts/generate-og.mjs
```

## Key Patterns & Conventions

- **Content-as-data**: Question banks, vocabulary, and metadata stored as JSON in `content/` directory
- **Bilingual-first**: Every user-facing string has both Spanish original and English translation
- **Translations**: three display modes — Español, English (clear, natural translation) and Literal (word-for-word, to decode the Spanish). Neither English version is a government translation; the exam itself should be planned as Spanish-only. The binding standard and glossary are in `docs/TRANSLATION_STYLE.md`, enforced by `content-quality.test.ts`.
- **Practice modes**: practice exam, test-day simulation (Spanish-only ALL-CAPS wording, 30-minute clock, no feedback until the end), topic drills, and fix-my-mistakes. Sessions persist in localStorage and resume after a refresh.
- **Trap words**: `content/countries/mexico/jalisco/trap-words.json` — 16 qualifier words that flip answers, each with a verbatim example from the bank (enforced by test).
- **Pronunciation**: Azure es-MX DragonHD voices (Dalia, Jorge) with automatic fallback to standard Neural voices; responses cached a year at the CDN; the route returns 403 for any text that is not study content.
- **Islands architecture**: Static Astro pages with React islands for interactive features (exam, flashcards, progress)
- **SM-2 spaced repetition**: Modified SM-2 algorithm with 3-tier rating (Got it / Not sure / Missed it)
- **Multi-region scaling**: Adding a new country/state requires only content files — no code changes
- **localStorage wrapper**: `progress-store.ts` abstracts storage to enable future Supabase migration
- **Self-hosted fonts**: Inter served from `/public/fonts/` with `font-display: swap` — no Google Fonts dependency. Fonts are cached for a year as immutable, so a changed file needs a new name.
- **Speed rules** (2026-12-19): a study page must show real content from the prebuilt HTML, not a loading box, and nothing may jump when its data arrives. The exam picker and a new visitor's first flashcard are prebuilt; small inline scripts in `exam.astro`, `study.astro` and `progress.astro` set `data-autostart`, `data-saved-cards` and `data-saved-progress` on `<html>` before paint so returning visitors never see the wrong one. JSON an island needs goes in the layout's `preloadData`. Sentry's recorder loads after the page (`src/lib/sentry-replay.ts`); performance traces are off because the privacy policy does not cover them. `/signs` and `/images` are cached for a day, so a replaced picture can take that long to reach returning visitors.
- **Privacy promises** (2026-12-19): `/privacy`, its Spanish section, the contact form notice and the progress page describe what the code does. Change them together. Every localStorage key must start with `expatdrive` so "Clear all study data" reaches it; AI routes never log what a student sent; Sentry hears from the browser and the server only after an error; `erase-watch.ts` reloads other open pages after an erase, so a running exam is not saved back. `privacy-promises.test.ts` guards all of it.
- **Server routes**: API routes in `src/pages/api/` use `export const prerender = false` for server-side rendering; all other pages remain static
- **BreadcrumbList JSON-LD**: Auto-generated from Breadcrumb component's `items` prop on all pages
- **Rate limiting**: `src/lib/server/rate-limit.ts` counts requests in the `rate_limits` table (`db/migrations/0001_rate_limits.sql`). There is no migration runner: a migration is a SQL file applied by hand to the Neon project before the code that needs it deploys. Limits are per IP, per route, per minute and per hour; the table holds a keyed hash, never an IP. Moved off Upstash on 2026-12-18 because Upstash hibernates idle databases and the old limiter then allowed everything. `src/lib/__tests__/rate-limit.db.test.ts` checks the limiter against the real database and only runs when `RATE_LIMIT_DB_TEST=1` and `DATABASE_URL` are set. The privacy policy describes when counters are deleted; keep it true if the expiry changes.
- **Sign credits**: `content/countries/mexico/jalisco/sign-credits.json` names the exact Wikimedia Commons file, author and license behind every served sign (matched pixel by pixel 2026-12-12); `/attributions` renders from it and a test fails if a served sign has no credit. 33 warning signs are Amateria1121's CC BY-SA 3.0 files, which require attribution by name. `public/data/jalisco/harvested-signs.json` is the old harvest record and its license claims are wrong; do not use it for credits.

## Content Schema

Questions follow a structured JSON format with fields: `id`, `country`, `region`, `category`, `difficulty`, `question_original` (official Spanish, ALL-CAPS as printed), `question_es` (same words in sentence case), `question_translated` (clear English), `question_official_en` (literal English — the field name is historical; it is not a government translation), `options` array with bilingual text (`text_original`, `text_translated`, `text_official_en`) and `is_correct` flag, `explanation_en`, `explanation_es`, optional `current_law` (`en`, `es`, `citation`, `source_url`: where current Jalisco law differs from the official guide, checked against the official text; shown as a callout, the exam still grades the official key), `vocabulary` array, `has_image`, `image_ref` (path to SVG in `/public/signs/`), and `source` attribution.

Region metadata in `meta.json` captures exam parameters (questions per exam, passing score, time limit, answer format), fees, documents, and official sources. `format_verified: false` marks the 20-question / 16-to-pass / 30-minute format as commonly reported, not officially published. `content/` and `public/data/` copies of questions and vocabulary must stay byte-identical (enforced by test).

## Product Decisions (Locked)

- **Translation strategy**: Clear English as primary + Literal English toggle. Never call either one "official".
- **Simulator section**: Content-only "What to Expect in the Jalisco Simulator Exam" section. MVP feature.
- **PWA/offline**: MVP+ (add immediately after MVP core). Service worker for offline study.
- **AI features (Claude API)**: Implemented — Haiku for readiness analysis and question explanations. Cost: well under $0.001/request on Haiku 5.5.
- **Community features**: Phase 3. Curated "Student Tips" only — no open comments. Manual approval.

## Roadmap

- **MVP**: Improved + official translations, structured explanations, practice quiz engine, simulator expectations section
- **MVP+**: PWA offline mode
- **Phase 2**: Adaptive difficulty, generate similar questions, Supabase multi-user
- **Phase 3**: Curated student tips, premium tier, international expansion

## Current Focus

Quality overhaul complete (2026-12-11) — translation rewrite to a single style guide, accent and wording repairs in the official Spanish, test-day simulation and drill modes, Trap Words page, personalized next step on the hub, premium HD voices with CDN caching, verified 2026 fees and process facts, dependency majors (Astro 7.4, TS 6, Vitest 5, Anthropic SDK 1.x), Haiku 5.5. Next: distribution posts (venues list in docs/DISTRIBUTION_VENUES.md), programmatic road-sign SEO pages, PWA offline mode.

## Reference Links

- **Mexican road signs (NOM-034 catalog)**: https://en.wikipedia.org/wiki/Road_signs_in_Mexico
- **Wikimedia Commons sign files**: Named `MX road sign {ID}.svg` — use thumbnail API for PNG renders
- **Wikimedia categories**: `Category:SVG_regulatory_road_signs_of_Mexico` (SR), `Category:SVG_warning_road_signs_of_Mexico` (SP)

## Known Issues

- jalisco-059 is excluded from exams (question-bank.ts isAnswerable): it references a sign image that is missing, and three official sources disagree on the answer. Unresolved until a verified image + answer key is found. See docs/SESSION_LOG.md (2026-05-30).

- Answer keys that look doubtful but are kept as the official key, with honest explanations: jalisco-083, jalisco-092 (1 mm tread), jalisco-014. Do not change an official answer without a verified source.
- The exam format (20 questions, 16 to pass, 30 minutes), English availability, interpreters and retake waits are not officially published. The only way to confirm is to call SETRAN: (33) 3819 2400.
- Astro 7.5 requires a newer Node patch than CI and Vercel may provide, and failed to build `@vercel/analytics` locally, so `astro` is pinned to `~7.4.4`. Retest before taking 7.5.

- Sign images follow the pre-2022 NOM-034 numbering and art (audit 2026-12-12). SP-33 (school zone) is the old yellow diamond; the current standard uses a fluorescent yellow-green pentagon. SP-35 and SP-37 are older designs. SR-12, SR-24 and SP-38 mean something else under NOM-034-SCT2/SEDATU-2022. SR-11A's Spanish name may be borrowed from SR-13. None of these is an exam sign.

- Vercel production branch is `main`
- Local `pnpm build` may fail on Windows at Vercel adapter symlink step (EPERM) — this is a Windows+pnpm issue only; Vercel CI builds successfully on Linux
- Vercel free tier: 100 deploys/day limit — can't force CDN cache purge when limit is hit

## Environment Setup

Required environment variables (set in Vercel dashboard):

- `ANTHROPIC_API_KEY` — Claude API key for AI study features (set in production + preview)
- `AZURE_TTS_KEY` / `AZURE_TTS_REGION` — Azure Neural TTS for pronunciation audio
- `DATABASE_URL` — Neon connection string for rate limiting (production only; Neon project `expatdrive`, id `flat-wildflower-27106166`). If absent or unreachable the limiter falls back to per-instance memory and says so in the logs and in Sentry. It also keys the hash that replaces IP addresses in the table, so changing the database password restarts every counter. Cost and kill condition: the project bills by use on the Neon Launch plan (cents a month at current traffic, about $19 a month if something keeps it awake all month). Delete the Neon project if the AI and audio routes are removed or the site is retired. If its charge passes $5 in a month, find what is keeping it awake before the next bill.

For local development with AI features, create `.env` from `.env.example`:

```
ANTHROPIC_API_KEY=sk-ant-api03-your-key-here
```
