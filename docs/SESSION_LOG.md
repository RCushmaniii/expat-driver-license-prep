# Session Log — expat-driver-license-prep

Entries are newest-first. Each entry documents one Claude Code working session.

---

## Open Items

> Standing register. Not a dated entry — it is the CURRENT state of what is unfinished.
> **An item leaves this list only when it has been verified end to end.**

### Exam format and policies are unverified

**Medium** · opened 2026-12-11 · blocks: stating the format as fact in copy

20 questions / 16 to pass / 30 minutes, English availability, interpreters and retake waits have no official source. `meta.json` marks `format_verified: false` and the site hedges.

**Next:** call SETRAN at (33) 3819 2400 (ext. 12419, 12425 or 12426), then update `meta.json` and the process guide.

### Doubtful official answer keys kept as-is

**Low** · opened 2026-12-11 · blocks: nothing; explanations are honest about it

jalisco-083 (driving styles), jalisco-092 (1 mm tread vs 1.6 mm), jalisco-014 (drunk driving framed as administrative). jalisco-059 stays excluded from exams.

**Next:** change a key only with a verified official source.

### Astro held at ~7.4.4

**Low** · opened 2026-12-11 · blocks: nothing

Astro 7.5 failed the local build on the `@vercel/analytics` script. The `path-to-regexp` override must stay capped at `^6.3.0`; an open range resolves to 9.x and breaks the Vercel adapter.

**Next:** retest Astro 7.5+ in the next monthly Dependabot pass. Dependabot PR #76 (astro 7.4.4 → 7.4.7, inside the pin) is open for that same pass.

### Some non-exam sign images use the pre-2022 standard

**Low** · opened 2026-12-12 · blocks: nothing; no exam question uses these signs

SP-33 (school zone) is the old yellow diamond, not the current fluorescent yellow-green pentagon. SP-35 and SP-37 are old artwork. SR-12, SR-24 and SP-38 mean other signs under NOM-034-SCT2/SEDATU-2022. SR-11A's Spanish name may belong to SR-13 (audit 70% sure). `public/data/jalisco/harvested-signs.json` has wrong license claims and must not feed credits.

**Next:** swap in current-standard Commons files for SP-33/35/37 and add their rows to `sign-credits.json` (the credits test will fail until you do).

### Privacy notice gives a city, not a full domicilio

**Low** · opened 2026-12-12 · blocks: nothing unless a client or regulator asks

https://getexpatdrive.com/privacy names "Guadalajara, Jalisco, Mexico" by the owner's choice. The LFPDPPP asks for the responsable's domicilio. Never use a personal home address.

**Next:** if it is ever challenged, add a business or virtual-office address to the "Who runs" paragraph, the `#aviso` section and the contact form notice. A lawyer would also need to say whether the trade name "CushLabs AI Services" is enough as the responsable's identity.

### Resolved

- 2026-12-19: the rate limiter's Sentry alarm. It could not have fired: server-side Sentry never ran in production (see the 2026-12-19 session). Fixed, then proven on a preview with an unreachable database: one issue (EXPAT-DRIVER-LICENSE-PREP-4) and the email alert rule triggered.
- 2026-12-19: rate limiter after long idle. The database woke and counted a production request after about 15.5 idle hours with no fallback; Neon's pricing page states projects are not paused for inactivity.
- 2026-12-18: rate limiter failing open in production (hibernated Upstash). Verified fixed by a live burst: 5 allowed then three 429s on `/api/ai/readiness`, counters read back from the database as 5 and 8.
- 2026-12-12: local `source/` folder restored (PDF header verified `%PDF-`); local Anthropic key replaced and accepted by the API.

---

## Session: 2026-12-19

### Accomplished

- Audit of the 2026-12-18 rate-limit move, from live checks. After about 15.5 idle hours the database woke and counted a request (3.2 s total, no fallback, no error lines). Forged `X-Forwarded-For` and `X-Real-IP` headers did not create new counters: three requests, one caller, count 3. The audio route counts too (`tts:min` and `tts:hr` rows after a cache-bypassing request) and returns 403 for text outside the study content. No expired rows left behind.
- `PORTFOLIO.md` said `rate_limiting: "n/a"`, which was wrong before this work and after it. Now `"Y"`, and the stack lists Neon Postgres.
- AGENTS.md now names the Neon project's cost and kill condition (the operating vision forbids a recurring cost without one; it was missing on 2026-12-18).

- **Server-side Sentry had never worked.** Found by breaking the limiter's database on a preview: the function log had the failure, Sentry had nothing. `@sentry/astro` injects the server setup into pages only; all pages are prerendered, so no API route loaded it. In 90 days the project held one event, from a local build. `src/middleware.ts` now loads it for every server route; a test guards it. Earlier notes that the limiter "reports to Sentry" were untrue until this fix.
- Server traces turned off in the same change: once running, the SDK attaches the visitor's IP to them. The test event was checked for IP, password and query text and looked clean, but the tool used does not show request headers: see the privacy line below, the IP was there.

- The working alarm caught a real fault within minutes: with both the function and the database asleep, the database answered after about 2.2 and 3.5 seconds, past the 2 second wait, so those requests used the in-memory fallback (issue EXPAT-DRIVER-LICENSE-PREP-5). Neon's wake time ranged from 0.3 to 2.1 seconds over seven wakes. Wait raised to 5 seconds.
- Made the study pages fast. Live Lighthouse (simulated mid-range phone) before: exam 69, flashcards 67, vocabulary 84, with page jumps of 0.31 to 0.66. Causes: a short loading box replaced by a tall screen, four font files, and Sentry's recorder and tracing loaded up front. Error-monitoring script 88 KB to 29 KB, fonts 97 KB to 36 KB. Links are fetched on hover. Trial of putting the stylesheet inside each page: no gain, not kept.
- Browser performance traces to Sentry are off, which closes the gap with the privacy policy.
- Fixed the accessibility faults Lighthouse found on the eight measured pages: footer, label and warning-colour contrast, heading order, checklist boxes, and a turned flashcard announced as one button.
- The limiter no longer writes the caller's IP address to the server log when it refuses a request. The line predates the Neon move and broke the rule of never storing one; a reviewer testing the new global `expert-team` skill on the original rate-limit commit found it.
- The way helpers were used in this repo is now a global skill, `expert-team`, in the `claude-harness` repo.

- **Every privacy statement checked against the code** (first full job for the `expert-team` skill: one privacy expert, one fresh reviewer). Proven and fixed: a server error report carried the visitor's IP (Vercel's `x-vercel-proxied-for`, which Sentry's filter misses), city, and the scores or answers sent to the AI; Sentry was contacted on every page view; "Clear all study data" left answers, the unfinished exam and settings behind, and was missing for a first unfinished exam; the server log kept readiness scores. The fresh reviewer then found that the server also sent Sentry request counts with no error, that an exam open in another tab (or reached with Back) saved itself again after an erase, and that the first tests missed most reversals; all fixed and proven in Chrome, old against new. Corrected wording on progress, about, contact and privacy in both languages, and added the short notice LFPDPPP article 16-II asks for at the contact form. The only stored server reports came from our own tests.

### Decisions Made

- The $5 a month investigate line is Claude's suggestion, not Robert's number.
- Where a small code change could keep a privacy promise, the code changed and not the promise.

### Immediate Next Steps

- [ ] Distribution posts from `docs/DISTRIBUTION_VENUES.md` (top by revenue proximity).

### Technical Debt

- `pnpm audit --prod`: 8 moderate and 1 low advisory in astro, css-what, glob and minimatch. None is in the new database driver. They belong to the monthly dependency pass.
- The app's database login is the owner role. The database holds only rate counters.

### Open Questions / Blockers

- None blocking. See Open Items.

---

## Session: 2026-12-18

### Accomplished

- PR #82 (516e384): rate limiting moved from Upstash Redis to a new Neon Postgres project (`expatdrive`, 0.25 CU, sleeps after 5 idle minutes). One table `rate_limits`, one SQL statement per check, no ORM, driver `@neondatabase/serverless`. Limits unchanged (explain 10/50, readiness 5/30, tts 40/400 per minute/hour, per IP per route).
- Found the cause first: the Upstash database had hibernated, its REST API answered HTTP 200 with an error body, the client threw `res.map is not a function`, and the old limiter allowed every request. Confirmed from the production function log before any change.
- Table stores a keyed hash (HMAC-SHA-256, keyed by the connection string), never an IP. 2 second wait, then in-memory fallback that logs each failed check and reports to Sentry once per instance.
- Verified on the real database (7 checks, throwaway keys) and in production (burst past the readiness limit, row counts read from the database; a request with the database asleep was counted with no fallback).
- Independent review found a real leak: a malformed `DATABASE_URL` containing a line break could carry its password past the log scrub. Fixed before merge: malformed values are refused before the driver sees them.
- Privacy policy, README and AGENTS.md name Neon (Databricks, Inc.) in place of Upstash. Upstash store `expatdrive-ratelimit` deleted from Vercel with Robert's yes; its `KV_*` and `REDIS_URL` variables went with it.
- Tests 121 → 153, plus 7 that run only against the real database (`RATE_LIMIT_DB_TEST=1`).

### Decisions Made

- Neon over a keep-alive ping for Upstash: one less thing to keep awake; Robert approved a new Neon project on condition it stay cheap and simple (nobody uses the app yet).
- No ORM and no migration runner for one table: migrations are SQL files in `db/migrations/` applied by hand before the code deploys.
- `DATABASE_URL` set for production only; previews use the in-memory fallback.
- `@neondatabase/serverless` 1.2.2 validates the connection string on the first query, not at construction, and its error quotes the whole string. That is why the code validates the value itself.

### Immediate Next Steps

- [ ] Distribution posts from `docs/DISTRIBUTION_VENUES.md` (top by revenue proximity; nothing that pays is at risk in this repo).
- [ ] Call SETRAN at (33) 3819 2400 to verify the exam format, then update `meta.json`.
- [ ] Monthly pass: run the idle check in Open Items for the rate limiter's database.

### Technical Debt

- A refused caller can be re-admitted slightly earlier within a window than under the old per-instance cache, as the previous window's weight decays.
- Changing the database password (or any character of `DATABASE_URL`) restarts every counter, because the string keys the hash.
- The Sentry report for a failed store is unit-tested with a mock, never fired in production. The audio route was not burst-tested live.

### Open Questions / Blockers

- None blocking. See Open Items.

---

## Session: 2026-12-12

### Accomplished

- PR #78 (8c18ed8): clickable homepage cards, progress transfer, Spanish fixes.
- PR #79 (b5170e2): waitlist removed; privacy policy rewritten to match the running code (Formspree, Sentry, Anthropic, Azure, Vercel, Upstash); current-law notes on 10 questions; UX review fixes.
- PR #80 (af74c6d): homepage hero runs 5 real exam questions (`HeroQuiz.tsx`) ending in a practice-exam CTA; new header (desktop Guides dropdown, full-screen phone menu moved outside `<header>`); shared `AnswerOption.tsx` across exam, hero and flashcards; Road Signs defaults to the 14 exam signs with chip filters; Vocabulary auto-starts a 20-term quiz with a topic filter; privacy address line plus a Spanish aviso de privacidad.
- Sign audit: all 14 exam-question signs verified pixel by pixel against Wikimedia Commons. Fixed SR-10 (now "Vuelta continua a la derecha", right turn on red where posted) and SP-12's description. New `sign-credits.json` (33 CC BY-SA 3.0 by Amateria1121, 30 public domain, 3 drawn for ExpatDrive) drives `/attributions`.
- Tests 106 → 121. Production checked on 390 px and 1440 px: every check passed, no console errors.

### Decisions Made

- City-only address on the privacy page: owner's choice; LFPDPPP risk recorded in Open Items.
- Did not change jalisco-059 even though the SR-10 mislabel may explain the disputed answer: no verified official key.
- Left SR-11A's name: Spanish Wikipedia does not list it, and the audit was only 70% sure.
- Phone menu sits outside the header because the header's `backdrop-blur` became the containing block for `position: fixed` and collapsed the menu to zero height.

### Immediate Next Steps

- [ ] Distribution posts from `docs/DISTRIBUTION_VENUES.md` (top by revenue proximity: the site is now ready to show people).
- [ ] Call SETRAN at (33) 3819 2400 to verify the exam format, then update `meta.json`.
- [ ] Swap current-standard images for SP-33, SP-35 and SP-37.

### Technical Debt

- `public/data/jalisco/harvested-signs.json` keeps wrong license claims; only `scripts/harvest-signs.mjs` uses it.

### Open Questions / Blockers

- None blocking. See Open Items.

---

## Session: 2026-12-11

### Accomplished

- PR #75 merged (ebfa68e), live on https://getexpatdrive.com and smoke-tested in production.
- Translations: all 103 questions rewritten to `docs/TRANSLATION_STYLE.md`; toggle now Español / English / Literal (the "official government English" claim was false and is gone sitewide). Official Spanish repaired (314 stripped accents, scrambled 025 options) and shown in sentence case via new `question_es`; answer keys unchanged. Explanations and vocabulary rewritten in es-MX. 2026 updates on 003, 006, 042.
- Practice: test-day simulation (ALL-CAPS Spanish, 30-min clock, no feedback), topic drills, fix-my-mistakes, resume after refresh, keyboard answering; Trap Words page (16 words, verbatim exam examples, quiz); hub "Your next step" panel.
- Voice: Azure es-MX DragonHD (Dalia, Jorge) with standard-voice fallback, voice picker, slow mode. TTS route is GET, CDN-cached (production: 2.9 s miss, 345 ms hit) and returns 403 for non-study text. Fixed nested-button hydration error on signs.
- Facts: 2026 fees, documents, simulator offices and sources verified into `meta.json`, process guide, ExamInfo and FAQ JSON-LD.
- AI routes on `claude-haiku-5-5` (effort low, 1024 max output, text read by block type): about a tenth of the per-token price, 1.2 s vs 2.0 s in a live A/B.
- Deps: Anthropic SDK 1.x, TS 6, Vitest 5, Astro 7.4, React 19.3, Tailwind 4.3; removed unused `@sentry/node`; closed Dependabot #69–#74 as superseded.
- Tests 74 → 106, including a content-quality gate over every question, translation and vocab term.

### Decisions Made

- Did not import the official 2013 guide's 47 extra questions: no answer key, image-dependent, some copied from Spain's DGT test.
- The PR's first CI build failed because the `path-to-regexp` security override (`>=6.3.0`, no upper bound) resolved to 9.0.1, which rejects the adapter's `/_astro/(.*)` header. Capped it at `^6.3.0`. My first guess (routing-utils version) was wrong; a direct unit call proved the real cause.

### Immediate Next Steps

- [ ] Restore `source/` from backup (top because of the irreversible-loss principle: the only local copy of the original PDFs is corrupted).
- [ ] Distribution posts from `docs/DISTRIBUTION_VENUES.md` (revenue proximity).
- [ ] Call SETRAN to verify the exam format, then update `meta.json`.

### Technical Debt

- The Anthropic key in local `.env.local` is invalid (401 with both auth headers); the production and preview keys work.
- Field `question_official_en` now holds literal English; the name is historical.

### Open Questions / Blockers

- None blocking. See Open Items.

---

## Session: 2026-07-15

### Accomplished

- Triaged production Sentry issue `invalid origin` on /countries/mexico/jalisco (ID ff2aafe0abfa4535b57f1739c5cb9110, DuckDuckGo Mobile 7 / iPhone / iOS 18.5). **Not our bug** — the string exists nowhere in src/, we have no postMessage/iframe/message-listener surface, and it arrived via onunhandledrejection. Root cause confirmed in DuckDuckGo's own Swift: `BrokerError.policyRestriction` returns errorDescription `"invalid origin"` in duckduckgo/apple-browsers `SharedPackages/BrowserServicesKit/Sources/UserScript/UserScriptMessaging.swift`. DDG's injected user scripts call its native message broker; an origin not allowlisted for the invoked feature rejects the promise into our page's JS context, where Sentry's global handler attributes it to our transaction.
- PR #49 (merged, squash): added narrow `ignoreErrors` to sentry.client.config.ts for `"invalid origin"` and `"ResizeObserver loop"`, with provenance comments so this isn't re-litigated later. Verified `pnpm check` 0 errors (70 files), `pnpm test` 74/74.
- Resolved the replay-quota question from Sentry v10 source: `ignoreErrors` DOES prevent the replay flush. `eventFilters` is a **client** event processor (integration `processEvent` → `client.addEventProcessor`); replay is a **global scope** processor (`addEventProcessor`); `prepareEvent` runs `[...clientEventProcessors, ...scopeEventProcessors]` ("Run scope event processors _after_ all other processors"); `_notifyEventProcessors` halts on first null. Filtered event never reaches replay's listener → no `flush()`.
- Cross-repo audit: 8 of 10 CushLabs repos with Sentry had NO `ignoreErrors`/`beforeSend`, 7 of them with `replaysOnErrorSampleRate: 1.0` — all burning session replays on injected-script noise. Rolled the same filter to all 8, each squash-merged: ai-chatbot-saas #79, ai-filesense-website #33, cushlabs #189, cushlabs-image-portfolio #12, cushlabs-marketsignal #255, cushlabs-opportunity-engine #12, cushlabs-OS-dashboard #36, ny-english-coach #9. All 10 repos now filtered. Each config parse-checked (esbuild) before commit; only sentry.client.config.ts staged so pre-existing WIP (modified CLAUDE.md, untracked docs/) was left alone. Folded the staged vercel.json rollout into ai-filesense-website's commit per standing instruction.
- Global CLAUDE.md, Sentry section: added "an error attributed to our page is not proof it's our error" (4-step triage order) and "every client-side Sentry config needs noise filtering" (audit check, ignoreErrors vs denyUrls, keep lists tight, escalate to beforeSend).

### Decisions Made

- Filter via `ignoreErrors`, not `denyUrls`: the rejection originates natively and carries no filterable stack frames from a script URL.
- Kept the filter list deliberately tight (2 patterns) rather than adding a broad third-party-noise blocklist — over-filtering would mask real errors, which is the exact problem being solved.
- Ruled out the TTS route (src/pages/api/tts/synthesize.ts) as the source: it never throws that string, only omits the CORS header for disallowed origins, and a real CORS failure surfaces as `Failed to fetch`.

### Immediate Next Steps

- [ ] Resume Sprint 5 follow-ons: distribution posts (docs/DISTRIBUTION_VENUES.md), programmatic road-sign SEO pages, PWA offline mode.

### Technical Debt

- `ignoreErrors` is now duplicated across 10 repos. If the list grows past these 2 patterns, don't add patterns repo-by-repo — switch to a shared `beforeSend` that drops events with no in-app stack frames.
- ai-chatbot-saas/sentry.client.config.ts was reformatted by the repo's formatter on save (tabs → spaces, 21 insertions / 9 deletions vs 12 insertions elsewhere). Diff is larger than the logical change; harmless, but noted so it isn't mistaken for a bigger edit.

### Open Questions / Blockers

- None. The replay-flush question is resolved from source (see Accomplished).

---

## Session: 2026-06-13

### Accomplished

- Connected Upstash Redis (Vercel marketplace, iad1, Pay-As-You-Go) and verified the rate limiter is enforcing in production: /api/ai/readiness returns 429 on the 6th request/min with a Retry-After header. Zero Claude spend during testing (limiter runs before body parsing, so malformed payloads exercise it free).
- PR #43: fixed limiter failing open — Vite inlines `import.meta.env.X` at build time, so the KV\_\* vars added after PR #35's build baked in as undefined. Switched rate-limit.ts to read process.env at runtime.
- Cross-repo `import.meta.env` sweep across all 6 Astro repos. Found the same trap in 3 more expat routes + ny-eng's neon.ts.
- PR #44: extracted shared `readEnv` helper (src/lib/server/env.ts); explain.ts, readiness.ts, synthesize.ts, rate-limit.ts all use it. No import.meta.env secret reads remain in src/pages/api or src/lib/server.
- PR #45: esbuild override >=0.28.1 (Dependabot #31, low, dev-server-only). Dependabot alerts back to 0.
- ny-eng PR #193: same neon.ts POSTGRES_URL fix (separate repo, merged).

### Decisions Made

- Read all server-side secrets via process.env, never import.meta.env: the build-inlining trap fails silently on env add/rotate. Now a documented rule in env.ts.
- Upstash Pay-As-You-Go over a fixed plan: ~$0.20/mo at our volume; no $0 Free tier offered in the Vercel flow.
- Fixed ny-eng neon.ts despite being dead code: removes the landmine before the quiz-submission feature is built on it.

### Immediate Next Steps

- [ ] Decide on 5 routine Dependabot PRs (#38-#42); review @anthropic-ai/sdk 0.91.1→0.102.0 changelog before batching the set.
- [ ] Build programmatic road-sign SEO pages (67 pages from sign-metadata.json).
- [ ] Post Tier 1 distribution venues (docs/VENUE_POSTS.md).

### Technical Debt

- content/ vs public/data/ still hand-synced (fix-spanish.py double-writes); needs a validation/sync script before new regions.
- Mid-exam state not persisted (refresh loses a run) — ExamSimulator.tsx.

### Open Questions / Blockers

- Whether @vercel/analytics custom events work on Hobby tier — blocks activation instrumentation; verify before building.

---

## Session: 2026-06-04

### Accomplished

- Strategic review of repo (new four-layer `strategic-review` skill, created this session at ~/.claude/skills/strategic-review/); compared against Codex review of same repo, merged best findings.
- PR #34: standalone SEO guide pages (/countries/mexico/jalisco/{process,insurance,rental}) + region waitlist EmailCapture on homepage (Formspree). Merged, verified live.
- PR #35 (P0): Upstash sliding-window rate limiting (per-min + per-hour, per IP) + input bounds on all 3 paid routes (explain/readiness/synthesize). Fail-open until Upstash env vars exist. New @lib/server/{rate-limit,api-validation} + 15 tests (74 total). Verified 400s in prod.
- PR #36: ContentProvenance trust signals (hub/exam/guides), README truth pass (env-vars falsehood, storage claim, region roadmap), CLAUDE.md updates, `pnpm check` added to CI gate.
- PR #37: batched 7 stale Dependabot PRs into one deploy (marked 18 major verified, react 19.2.5, sentry 10.48, vitest 4.1.4, pnpm/action-setup v6); closed #19-24, #26. Dependabot alerts: 0 open.
- docs/VENUE_POSTS.md: ready-to-paste distribution copy per venue (Chapala board, FB groups, Reddit ES/EN comments, MND/PVDN pitches, broken-link outreach).

### Decisions Made

- Rate limiter fails open (missing env vars or Redis outage → allow + warn): feature availability over strictness; lets code merge before Upstash is connected.
- Dependency bumps batched, not merged per-PR: Vercel Hobby deploy quota (1 deploy vs 7).
- Deferred: activation analytics events (Vercel custom events likely paid-tier — verify before building), programmatic sign SEO pages (next session), region data loader (trigger: CDMX content scheduled).

### Immediate Next Steps

- [ ] Robert: connect Upstash via Vercel marketplace (env vars auto-inject; limiter activates next deploy — spec provided in chat 2026-06-04).
- [ ] Robert: post Tier 1 venues (Chapala webboard + 2 Lakeside FB groups) using docs/VENUE_POSTS.md.
- [ ] Build programmatic road-sign SEO pages (67 indexable pages from sign-metadata.json).
- [ ] Verify whether @vercel/analytics custom events work on Hobby; if not, decide on alternative before instrumenting activation.

### Technical Debt

- content/ vs public/data/ dual copies still hand-synced (fix-spanish.py double-writes); add validation/sync script before any new region content.
- Mid-exam state not persisted (refresh loses a 20-question run) — ExamSimulator.tsx.

### Open Questions / Blockers

- jalisco-059 still unresolved (three official sources disagree; needs verified image + answer key) — now documented in CLAUDE.md Known Issues.

---

## Session: 2026-05-30

### Accomplished

- Audited all 56 road signs on /countries/mexico/jalisco/signs; found the project's code→meaning table was fictional, so 15+ images were wrong (6 on live exam quiz questions) and "untouched" signs were mis-coded too (SP-17/17A are "Merge", not narrowing; SR-10 is really SR-37).
- Rebuilt `public/data/jalisco/sign-metadata.json` as 67 authentic entries (real SICT code ↔ real image ↔ official SCT meaning). Every image downloaded from Wikimedia Commons and visually verified (rasterized via sharp) against its official ImageDescription.
- Re-pointed all 14 image-bearing exam questions to canonical entries (e.g. clearance SR-11→SR-15, width SR-13→SR-16, no-stopping SR-23→SR-20, ag-machinery SR-27→SR-29, narrow-bridge SP-25→SP-23, asymmetric-narrowing SP-17A→SP-21).
- Hand-authored 3 clean driver hand-signal SVGs (old AI-poster art literally printed "ALTO", revealing quiz answer) + verified them. Synced content/ source copies. Removed 27 orphan files.
- Merged PR #29 to main (squash, 5803326). 59 tests pass; build prerenders signs page.

### Decisions Made

- Source of truth = official SCT catalog (Wikimedia Commons), keyed by real SICT codes — not the project's invented codes. Chose authentic triples over patching to eliminate the recurring image/code/description drift.
- Kept custom SVGs for the two informational signs (exit/free-width, j-071/072) — teaching-correct, no clean authentic source.

### Immediate Next Steps

- [x] Live Playwright click-through on production: gallery 67/67 images load, quiz 14/14 render — clean.
- [x] Answer-key audit of all 103: answers correct except jalisco-059. Fixed stale "15 signs" header copy (PR #30, merged 8e1404d).
- [ ] Resolve jalisco-059 against the OFFICIAL Jalisco answer key, then restore it with verified image + answer and remove the generateExam exclusion.

### Technical Debt

- The displayed sign `id` codes are now real SICT codes, but a future SICT manual edition could renumber a few; not exam-impacting.
- jalisco-059 excluded from the practice exam via a `generateExam` filter (src/lib/question-bank.ts) — temporary until its image/answer is verified.

### Open Questions / Blockers

- **jalisco-059 answer is unverifiable from public sources.** No image, and three Jalisco sources give three different answers for the same options (app: "Vuelta continua a la derecha"; licencia-conducir.com: "Codo inverso"; escuelasdemanejovertiz.com Gobierno-de-Jalisco PDF: "Entronque lateral derecho") because the answer depends on the missing image. Needs official answer key. Likely the app's answer is wrong (image probably a "codo inverso") — ~70% confidence, not changed on a guess.

---

<!-- New entries go above this line -->
