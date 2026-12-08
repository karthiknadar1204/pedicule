# Pedicule setup and build order

## Current state

The owner supplied the Next.js application, shadcn components, Drizzle configuration and Neon connection setup. Developer skills and the database foundation are installed. The landing page, Google sign-in, private workspace and Composio onboarding are implemented. AI visibility monitoring is implemented with saved questions, background answer checks, evidence and history. Search Console reporting is implemented. The SEO agent, activity history, checked revisions and approval-controlled GitHub delivery are implemented. Google Analytics reporting, recurring schedules and alerts remain later work.

The database defines users, owner workspaces, projects, connection records, background jobs, monitoring profiles, topics, questions, competitors, encrypted provider credentials, runs, answers, usage and Search Console syncs, plus Better Auth's accounts, sessions and verifications. The foundation and Google auth migrations have been applied to the configured Neon database. Each migration was followed by `push`, which detected no further changes. Connected onboarding reused the foundation tables. The monitoring migration adds eight tables and tenant-scoped constraints. It was applied with `migrate` followed by `push`, which detected no further changes. The reporting migration adds one sync table and scope constraints; it passed the same command sequence.

Use Bun for the existing application scripts. For authorized database work, follow the exact migration command order in `AGENTS.md`.

## Source conventions

Follow the organization in the owner's [Nura backend](https://github.com/karthiknadar1204/nura/tree/main/nura/src), using Next.js routes for this application:

```text
src/
  app/          Next.js pages, layouts and API routes
  auth/         Better Auth server, browser client and session check
  components/   Application UI and existing shadcn components
  hooks/        React hooks
  lib/          Shared utilities
  db/
    client.ts   Shared Neon/Drizzle client
    schema.ts   Drizzle tables
    queries.ts  Owner-scoped reads
    migrations/ Generated migration files
```

Keep environment and configuration files at the repository root. Put `DATABASE_URL` in the ignored `.env.local` file. Next.js loads it for the app; `@next/env` loads it for Drizzle commands. Both use that value directly. No custom URL parser or pooler-host rewriting is needed. Pedicule uses Drizzle 1.0's `drizzle({ client: sql })` form; Nura's older Drizzle version uses a different function signature.

Add feature folders, `queue/` and `workers/` when their features are implemented, following Nura's separation of feature logic, queue definitions and worker processes. Keep Next.js route handlers in `src/app/api/`.

## Running and verifying auth

Use `bun run dev --hostname 127.0.0.1 --port 3000`, then open `http://localhost:3000`. Use the `localhost` URL for Google sign-in, matching its configured callback.

The ignored `.env.local` holds `DATABASE_URL`, `BETTER_AUTH_URL`, `BETTER_AUTH_SECRET`, `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. `.env.example` lists their names without credentials. Keep the Better Auth secret stable: it signs sessions and encrypts stored Google tokens.

Google Cloud project: `pedicule-517016`. The OAuth client is **Pedicule local development**, with origin `http://localhost:3000` and callback `http://localhost:3000/api/auth/callback/google`. The app is External / Testing, with the owner's account configured as a test user. Production needs its real domain, matching callback and branding/privacy configuration before publishing; no production domain has been configured. Local verification also uses `http://localhost:3001` while another application occupies port 3000. The existing client retains port 3000 and also authorizes the port 3001 origin and `/api/auth/callback/google` callback. Set `BETTER_AUTH_URL` to the port that runs Pedicule; Composio derives its return URL from the same value.

`src/auth/server.ts` uses the shared Drizzle client and explicitly maps the existing table names to Better Auth. Google receives only the default email/profile/OpenID scopes, with online access and no inclusion of previous grants. Session creation provisions the owner's workspace with a unique-owner conflict check. `src/auth/session.ts` checks the actual session on the server before the private workspace reads owner-scoped data. Session reads in React components wait for `connection()` inside Suspense, so Next.js does not run the external auth/database call during speculative prerendering. No auth result is shared through a global data cache.

Run `bun run build`, `bun run typecheck`, `bun test tests/unit` and `bun run test:db`. Database tests use temporary, uniquely named fixture accounts and delete only their own data. Auth tests use Better Auth's test utilities in the test file only; production auth has no test plugin. They cover signed, tampered, expired and revoked sessions, single-workspace provisioning, untrusted origins and unsafe redirects.

Browser verification covered the real Google callback in development and the production build, session persistence, returning-user redirects, sign-out, signed-out protection and responsive layouts at 320, 390 and 768 pixels plus the desktop viewport. The new code passes targeted lint. Full-repository lint still reports the two unchanged starter issues in `src/components/ui/carousel.tsx` and `src/hooks/use-mobile.ts`.

The public landing page's interactive preview is illustrative. The signed-in workspace saves the website, starts separate Composio authorizations, lists accessible properties and repositories, and verifies each selected resource. Missing or inaccessible resources remain unfinished.

## Composio onboarding

The ignored `.env.local` also holds `COMPOSIO_API_KEY`, `COMPOSIO_SEARCH_CONSOLE_AUTH_CONFIG_ID`, `COMPOSIO_ANALYTICS_AUTH_CONFIG_ID` and `COMPOSIO_GITHUB_AUTH_CONFIG_ID`. The `pedicule` Composio project uses managed OAuth. Google configurations request reporting read access plus profile/email. GitHub requests `repo` and `read:user`; its OAuth grant covers accessible public and private repositories, while the app saves the chosen website repository. No repository changes run during onboarding.

`src/lib/composio.ts` calls Composio API v3.1 hosted links and the authenticated proxy. Tokens stay with Composio. `src/lib/connections.ts` owns persisted onboarding and owner checks. Server actions in `src/app/dashboard/actions.ts` derive ownership from the authenticated session. The callback reads the stored connected account and verifies its upstream owner, toolkit, auth configuration and active status. Callback query parameters cannot supply an account or successful verification.

Website saves use a database batch. Initial saves reuse the workspace UUID as the first project UUID to make concurrent submissions idempotent. Changing the website clears resource verification. Connection writes compare the stored attempt and a monotonic timestamp revision, so an older callback or resource check cannot overwrite a newer selection. GitHub and Analytics resource enumeration follows pagination with explicit caps instead of silently dropping choices.

Selecting a resource performs a fresh list and a bounded provider read. Search Console queries one reporting row, Analytics requests a small report, and GitHub reads repository metadata and root contents. A successful empty Google report is valid. Onboarding prompts for Search Console and GitHub, while the owner can continue independent public inspection with those connections unfinished. A repository-backed review requires verified GitHub selection and a matching saved inspection. Analytics is optional and remains unfinished until a property verifies. Monitoring is available after onboarding. Browser reloads reconstruct progress from database rows.

`tests/unit/connections.test.ts` exercises upstream contracts with controlled responses. `tests/database/onboarding.test.ts` uses real Neon rows and controlled provider responses to verify owner isolation, resume, resource rejection, stale requests, concurrent intake and completion. These tests do not replace live provider consent and verification.

## AI visibility monitoring

Set `OPENAI_API_KEY`, `REDIS_URL` and `PROVIDER_ENCRYPTION_KEY` in ignored `.env.local`. The encryption key must decode to 32 bytes of base64url. Generate it once with `openssl rand -base64 32 | tr '+/' '-_' | tr -d '=\n'` and keep it stable. Changing it makes existing provider credentials unreadable. `ANALYSIS_MODEL` defaults to `gpt-4o-mini`.

Start Redis with `bun run redis`, the persistent worker with `bun run worker`, and Next.js with `bun run dev --hostname 127.0.0.1 --port 3000` in separate terminals. The Redis script binds only to loopback on port 6385 and stores append-only state in ignored `.local/redis`. If the parent shell already exports an OpenAI key, run the app and worker with `env -u OPENAI_API_KEY` so `.env.local` supplies the intended key.

In AI visibility, save the brand, explicit aliases and model settings. Add topics, generate eight questions per topic or enter questions, review them, add competitors, and start an answer check. The current limits are 10 topics, 50 active questions, 10 competitors, 10 replicates and 200 answers per run. Each owner has 20 lifetime included OpenAI answer attempts and 30 analysis operations per UTC day. Reservations count attempts, including failures. Customer keys pay their own answer requests. The app funds question generation, competitor suggestions and sentiment analysis.

Provider keys are verified, encrypted with AES-256-GCM and bound to their workspace and provider. The browser receives only masked hints. Queue messages contain a run ID. Run snapshots preserve questions, brand, competitors, model, route, search mode and system instructions. Raw answers, returned model, source URLs, search evidence and analysis outcomes remain available in run history.

Primary mention rates use successful neutral answers. Search-enabled runs require native search evidence for primary metrics. Branded questions and failed or unconfirmed answers are counted separately. URL strings do not count as prose mentions. Sentiment and recommendation failures remain unknown. Share of voice compares only tracked entities. Small samples display uncertainty and cannot establish market-wide visibility. These are model API measurements, not real users' private chats or Google AI Overviews. DataForSEO is not used.

The worker resumes queued database records after dispatch failures. Only rate limits receive bounded automatic provider retries. Timeouts, transport failures and server errors stop because a paid request may already have completed. Explicit retries reuse captured answers and can retry analysis alone. Recurring schedules and alerts belong to phase 7.

Live verification covered OpenAI question generation, competitor suggestions and a three-answer native-search run. Other provider adapters and the optional Concentrate gateway have controlled contract tests and require customer credentials for live verification. Unit and real-database tests cover tenant isolation, quotas, snapshots, duplicate prevention, metrics, recovery and stale-worker fencing. Stop the worker before running database tests so it does not consume test queue records.

## Search Console reporting

The Search Console dashboard is at `/dashboard/search-console`. It uses the existing read-only Google connection through Composio. No additional Google grant, OpenAI call or DataForSEO account is needed. Analytics remains optional and is not part of this sync.

Choose a preset or bounded custom date range, search type, and optional named filter cohort, then select **Sync data**. The worker requests finalized Web search data for that period and the previous equal period. Dates use Google Search Console's Pacific calendar, with a three-day reporting delay. The dashboard shows the exact dates and time of the saved sync.

Each sync saves an immutable input snapshot and publishes one complete report. The report includes property totals, daily performance, queries, pages, countries and devices. Headline clicks, impressions, CTR and average position come from Google's separate property totals. The app does not sum query rows or average daily positions to produce these totals. Page tables use page aggregation and can differ from property totals.

Google omits anonymized queries and limits detailed rows. The app bounds pagination and labels a dimension when its local row cap is reached. These tables describe the returned top rows, not every search. Missing daily rows remain gaps. An empty successful report is separate from a report that has never synced or failed. Search Console reports Google search activity. It does not isolate AI Overview appearances or explain changes in the separate model API mention rates.

The existing `bun run worker` command runs both monitoring and Search Console queues. Queue payloads contain only a sync ID. Requests are owner-scoped and idempotent. The database preserves queued attempts if Redis dispatch fails, and the worker reconciles them. A running attempt is fenced against a changed website, Google account, property or connection revision before its report is published.

A failed refresh retains the last complete report for the same source. A harmless re-verification can retain historical reports for that source, while selecting another property or account prevents old numbers from appearing as the new property's report. The dashboard shows connection health and offers the Connections page when access needs attention. Recurring sync schedules and alerts remain phase 7.

Verification covered real Magnify syncs for all three reporting windows. Saved totals, daily rows and every returned breakdown row matched independent Google responses through Composio. Production browser checks covered period selection, saved reports, background progress, chart metrics, table filtering and sorting, exact daily data, sync history, Overview integration and layouts at 320 and 390 pixels. Signed-out reporting requests are protected. Unit and real-database tests cover empty data, pagination caps, malformed responses, ownership, duplicate requests, source changes, retained reports, stopped workers and ambiguous Google failures.

Google API references: [Search Analytics query](https://developers.google.com/webmaster-tools/v1/searchanalytics/query), [performance data and limits](https://developers.google.com/webmaster-tools/v1/how-tos/all-your-data). Composio reference: [authenticated proxy requests](https://docs.composio.dev/reference/api-reference/tools/postToolsExecuteProxy).

## SEO agent and approvals

Open **SEO agent**, inspect the website, then start a background review using the saved evidence. The worker reads the pinned workflow and chooses among scoped tools for saved Search Console data, saved AI answer samples, public website inspection, repository content and public research. Each result feeds the next model request. Reviews can propose one supported change, request more evidence, recommend observation or leave the site unchanged.

Activity preserves ordered tool requests, captured observations, evidence references, model usage, concise action explanations and decision summaries. It excludes private chain-of-thought. Interrupted jobs retain their trace; unknown paid outcomes require an explicit restart. Failed reviews can retry the same captured context up to three worker generations, preserving activity and the existing funded allowance. Citation validation uses collected evidence IDs.

For a supported change, confirm public product facts, request a draft and inspect its exact file diff, source preview and checks. The drafting loop can repair failed checks within the same approved scope. Approvals bind the current immutable revision, facts version, source and digest. Rejection and change requests remain in history.

An explicit approved delivery creates a draft pull request through that owner's Composio connection. It records write intents and saved progress. An unresolved external write keeps the approval and source locked until reconciliation completes. Retrying resumes that same approved delivery. Pedicule does not merge or deploy automatically. Refresh GitHub status after the repository's normal process, then run signed-out live verification. A merge alone does not establish deployment, indexing or improved search results.

Repository source and builds are isolated from app credentials. Installation disables lifecycle scripts. Typechecks and tests use network-disabled containers. On Docker 28 or later, the fixed Next.js build command can fetch real Google Fonts through a restricted proxy on an isolated internal network. It cannot make direct Internet, host, metadata or external DNS requests. The proxy has no checkout or app credentials, and TLS verification remains enabled. Next.js build validation receives a nonsecret loopback database placeholder, never a host database credential. Actual database access and private journeys remain untested. Required static checks and actual Git diff validation block unsafe or out-of-scope drafts. Required TypeScript and configured supported test and build checks state what actually ran. Unavailable build prerequisites block delivery and are never reported as passing. Root public Markdown and llms.txt coverage remain required.

Run the existing `bun run worker` command for all three queues. The app and worker load the same ignored environment files. No additional integration credential or DataForSEO account is required. `docs/seo-workflow.md` records the detailed behavior and limits.

## Product decisions

- Next.js, shadcn, Neon Postgres and Drizzle are the existing foundation.
- Better Auth handles Google sign-in; one private owner workspace initially.
- Prompt for Google reporting and GitHub connections during initial onboarding, before the first review.
- Composio handles Search Console, Google Analytics and GitHub authorizations. Store connection references against the owner and selected project resources. A separate reporting grant can use the same Google account as sign-in.
- Use model API monitoring with encrypted customer keys and a bounded included allowance initially. Identify the actual model and measurement surface in every run. DataForSEO is outside the first release.
- The app supplies analysis and SEO agent models with strict per-account usage caps.
- Redis and BullMQ coordinate background work; a persistent worker executes it. Neon stores project state, evidence, jobs, approvals and history.
- Run repository edits and checks in an isolated checkout. An owner reviews the concrete change before publication. Record deployment separately and verify live URLs.
- Public Markdown and root `llms.txt` are required content deliverables from the owner's SEO workflow; exclude private content and keep the public formats synchronized.

## Build in this order

1. **Foundation:** inspect the installed Next.js guides, retain the starter, define owner/project/job records and the application navigation. Verify ownership boundaries and the database workflow.
2. **Auth and connected onboarding:** implement Google sign-in with Better Auth, resume-safe onboarding, website intake and Composio prompts for Search Console, Analytics and GitHub. Select properties and a repository, then perform a bounded read to verify access. Prepare production OAuth callbacks, branding and applicable review early.
3. **AI visibility monitoring:** implement saved questions, provider calls, answer analysis and reporting. Preserve reviewed questions and model settings for each run, separate branded checks, retain sources and show partial failures accurately. Move execution into BullMQ workers rather than copying Supabase auth or cron infrastructure.
4. **Google reporting:** sync Search Console first and build its reporting dashboard. Add Google Analytics later. Record scopes, date windows, freshness and missing data. Keep visits, conversions and model mention rates distinct.
5. **SEO skill runner:** package a pinned, selected runtime version of `launch-app-seo` and its required references. Add site inspection, public research and connected-data tools. Preserve the baseline, confirm product facts, select one useful action and produce a reviewable draft. Record the skill version and evidence.
6. **GitHub changes and approvals:** create an isolated checkout, prepare a branch and draft PR, run relevant checks and show the exact diff and preview. Apply approval to the reviewed revision. Follow repository merge/deployment rules and verify the signed-out live result.
7. **Recurrence and alerts:** prove one manual end-to-end run, then enable owner-selected monitoring and SEO review schedules. Enforce usage limits, retries and duplicate prevention. Alert on review requests, meaningful findings and failures. Optional Google-owned Apps Script delivery is a later extension; routine reporting needs no customer-installed CLI.
8. **Beta verification:** test two-owner separation, revoked access, wrong properties, empty reports, interrupted jobs, rejected changes and deployment failures. Verify production OAuth and alert receipt, then invite a small beta.

## Customer walkthrough

1. Sign in with Google and enter the website URL.
2. Review the suggested brand facts and target market.
3. Connect Google for reporting through Composio and select Search Console. Select Analytics too if it is set up, or add it later.
4. Connect GitHub through Composio and select the website repository. Show any missing permission or resource selection clearly.
5. Review monitoring questions and complete the model-access setup.
6. Start the first review; background workers continue if the browser closes.
7. Inspect saved model answers, competitors, sources and available Google data.
8. Open an SEO proposal, confirm facts and request a draft.
9. Review the preview, checks and PR, then approve, reject or request changes.
10. Follow publication, live verification, subsequent measurements and the next useful action.

The onboarding prompts are part of step 1's first session. The customer should not discover required connections only after trying to run an agent. Missing historical data can remain visible while independent monitoring continues.

Keep navigation compact: Overview; AI visibility with questions, competitors and sources; Google performance; SEO agent; Approvals; Activity and alerts; Connections; Settings.

## Developer skill sources

Canonical project copies are in `.agents/skills/`. Read the applicable skill and its referenced resources when a task uses it. The source manifest records exact revisions, local names, adaptations and content hashes.

| Source                                                                                          | Installed scope                                                           |
| ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| [Anthropic skills](https://github.com/anthropics/skills)                                        | `frontend-design`, the relevant design reference                          |
| [Taste Skill](https://github.com/Leonxlnx/taste-skill)                                          | `design-taste-frontend`, including bundled references, scripts and assets |
| [Hallmark](https://github.com/Nutlope/hallmark)                                                 | `hallmark`, including bundled references and scripts                      |
| [Impeccable](https://impeccable.style/#why) and [source](https://github.com/pbakaus/impeccable) | The project-local Codex `impeccable` skill and launcher                   |
| [Matt Pocock skills](https://github.com/mattpocock/skills)                                      | 31 published engineering, productivity and miscellaneous skills           |
| [Pstack](https://github.com/backnotprop/pstack)                                                 | 60 skills, dependencies, help guides and agent-role references            |

Matt's `tdd` and `teach` are installed as `matt-tdd` and `matt-teach` to preserve both implementations. References to those commands within Matt's skills use the local names. User-invoked skills have a Codex policy preserving explicit invocation.

Use the existing shadcn components and a deliberate dashboard design system. Taste's marketing-page defaults are references for applicable public surfaces; this authenticated application requires server-backed routes. Choose one leading design workflow for a task and use other references for focused review.

The setup copies skills; it does not run their design initializers, install native hooks, enable background automations or configure external model accounts. Impeccable's launcher may obtain its engine on first use; its optional telemetry/catalog behavior can be disabled through its documented settings. Taste's bundled scripts require Node 22+ and Chromium when used; optional integrations and image generation may require their own access.

The customer-facing SEO agent will use the owner's [launch-app-seo](https://github.com/karthiknadar1204/Backend_Notes/tree/main/.agents/skills/launch-app-seo) workflow and applicable [seo-tooling-setup](https://github.com/karthiknadar1204/Backend_Notes/tree/main/.agents/skills/seo-tooling-setup) procedures. Packaging that runtime is phase 5, separate from installing developer skills here.

To update skills, fetch the chosen upstream revision, review the diff, reinstall into staging and preserve the recorded name/link adaptations and licences. Update the manifest hashes after review. The custom provenance manifest is not an auto-update mechanism or a `skills.sh` lock file.
