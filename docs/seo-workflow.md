# SEO review and GitHub delivery contract

An owner uses saved measurements, public website evidence and the selected website repository to decide one useful SEO action. Each step records what happened and the source version it used.

## Collection and Google onboarding

App sign-in and website reporting use separate Google authorizations. Onboarding offers Search Console, optional Analytics, and GitHub connections. The reporting account can differ from the sign-in account. A pending replacement does not erase the verified account or property. Callback state expires, is single use, and binds the owner, project, and connection attempt. A selected Search Console property must cover the website and pass a provider read.

Website inspection runs before paid analysis. It follows signed-out public links, robots declarations, nested sitemaps, Markdown, root content indexes, and safe repository routes. The collector preserves URL paths until a real response establishes a redirect. Repository reads use a frozen tree and verify each blob's SHA, size, mode, and UTF-8 content. Static imports can discover supporting wording and content files. Private routes, credentials, unsupported imports, JavaScript shells, and missing formats remain explicit gaps.

Neon checkpoints the frontier and captured evidence after bounded batches. An inspection can resume without a model call or repeating verified blobs. Each attempt allows at most 200 public requests, 12 MB of public responses, 150 repository reads, and 2 MB of repository contents. A job pauses at its time or collection boundary. An owner can explicitly freeze partial evidence; it never becomes a complete audit. A new review requires a ready inspection matching the current selected source and pinned repository head.

Search Console supports explicit dates, Web and Image search, typed AND filters, regex cohorts, URL inspection, and sitemap status through Composio. The model's fresh Google reads bind the complete frozen connection identity and recheck it after responses. Search Console queries are owned-site observations, not market search volumes. Google Ads keyword estimates, Analytics reporting, schedules, and alerts remain outside this release.

## Review

The review captures the website, selected connections, repository commit, runtime manifest, saved AI answer sample and Search Console report windows. A bounded fresh query/page request can investigate actual landing-page pairs. Independent query and page lists are never joined as evidence.

Website and repository content are untrusted input. The model cannot select credentials, run shell commands, contact people or publish. Reviews may recommend a change, gather missing evidence, observe or leave the site unchanged. Unknown facts stay unknown. Private measurements inform the decision and are not automatically public content.

The current application policy exposes bounded, hashed reads of the pinned Markdown procedures. All original runtime bytes remain unchanged. A procedure being readable does not establish that its work ran. Twenty-two workflow assessments require matching observed evidence and supported capabilities. Unavailable specialist work stays pending.

Model-facing product facts omit internal identifiers. Current-policy facts must quote observed public text or repository literals. The server validates their citations, deduplicates them, and assigns stable identifiers. A change requires a saved opportunity for its exact target, a specific saved buyer question or keyword, and a matching contribution. Owned-site wording is labelled as a candidate, not measured demand. Saved keywords, customer questions, and opportunities retain source IDs, market, language, and observation time. Market volume and predicted gains remain unknown unless a separate supported source supplies them. The exact fifteen source questions form the page brief.

The owner confirms public product facts before requesting a draft. The review preserves citations, the brief, a public-route inventory, the required content-format checks and a next measurement trigger. GumCLI reporting is supplied by the existing Composio adapter. Analytics, Apps Script alerts and recurrence remain later work.

## Revision

Every draft has immutable file bytes, a base commit, a facts version and a digest. An isolated checkout contains only that repository snapshot. Checks record their actual scope, result, time, commands and execution environment. Customer repository code never runs with Pedicule credentials. Unavailable checks stay unavailable.

Changes reuse the repository's existing content system. Public HTML, Markdown and root `llms.txt` remain synchronized. Authentication, billing, secrets, customer data, migrations, workflow permissions and package configuration are outside the SEO write scope.

The owner sees the changed files, actual diff, safe preview and check results. A new draft or changed facts invalidate the previous approval. A preview must identify the bytes it represents. A model-generated illustration is not a checked website preview.

## Approval and delivery

Approval identifies the owner, exact revision, digest, facts version and repository context. Rejection and change requests are recorded. An approval consumed by active GitHub delivery is locked against conflicting mutations until that delivery reaches a known outcome.

Delivery rechecks the selected repository and expected base. It creates a deterministic branch and draft pull request through that owner's Composio account. It never force-updates an unexpected branch. Each external operation is recoverable after a lost response. Repeated requests resume the same approved change rather than creating duplicate pull requests.

Draft PR creation is separate from merge, deployment and verified publication. The owner follows the repository's normal GitHub review and merge rules. Pedicule refreshes actual PR and check status. A changed remote head requires review before the app can attest the approved change.

After a merge, explicit live verification reads the affected public HTML, Markdown and root index on the project's canonical website. A commit, build or merged PR alone never becomes a verified live release.

## Optional sitemap submission

A live-verified, currently approved delivery can offer a separate sitemap approval. It identifies the exact canonical sitemap, Google account, property, delivered digest, and immutable target hash. A reporting grant cannot submit it. The optional management authorization needs its configured Composio connection and the owner's consent.

The app verifies successful live XML and every affected HTML path before saving the write intent. The receipt is durable before the fixed Google PUT. A repeated request never resends an intent or uncertain outcome. A read-only status check reconciles the exact URL and Google submission timestamp. Acceptance does not establish indexing or ranking improvement.

An uncertain receipt protects its original source and approval while recovery remains active. If the original Google grant is revoked, the owner can explicitly stop recovery without resubmitting. That terminal state preserves the unknown outcome and original target, releases source locks, and cannot create another submission for the same delivery. Missing management access offers the manual Search Console path.

## Verification

The implementation must prove owner isolation, duplicate prevention, quota limits, facts and base changes, approval invalidation, stale worker fencing, interrupted GitHub operations, closed or changed PRs, safe file paths, preview isolation, truthful check states and public-format coverage. Real model, website, repository and browser checks complement controlled provider tests. Customer GitHub writes require approval of a concrete reviewed draft.

## Delivery milestones

1. Pin the runtime, define the contracts and verify their integrity.
2. Add the persistence and evidence-backed review flow.
3. Add immutable drafts, checks, previews and owner decisions.
4. Add approved, recoverable draft PR delivery and publication tracking.
5. Verify the integrated experience and push the final reviewed changes.

## Background tool loop and activity

Research and drafting each run as one bounded BullMQ job. The model selects a scoped native function, the server validates and executes it, and its actual observation becomes input to the next model round. The tool registry defines both advertised schemas and permitted execution. Citation schemas restrict the model to evidence already observed. Initial reads use an empty evidence list.

Neon saves ordered model request intents and outcomes, tool inputs, bounded observations, evidence references, concise action explanations and final decision summaries. These records describe actions and evidence. Private model chain-of-thought is neither requested nor stored. Provider continuation items remain in worker memory. A stopped job retains its activity. Current-policy analysis that exhausts its limits after a completed model round can retain a labelled partial evidence report. It has no accepted product facts or content change and cannot create a draft. Startup quota refusals, unknown paid outcomes, stale sources, and journal failures remain failures. Automatic continuation across arbitrary process crashes is not implemented.

Launch limits are ten model rounds, twenty tool calls, five minutes, fourteen actual model request attempts and a reported-token limit. Each attempt also reserves the owner's daily analysis allowance. Timeouts and other unknown paid outcomes stop without automatic replay. Repeated unchanged tools reuse captured observations and stop if they make no progress.

Drafting permits three candidates, including two repairs. Only the latest actually checked candidate can finish. Failed required checks remain visible and prevent approval. Customer repository code runs in isolated containers without app credentials. Typechecks and tests have no network. The fixed Next.js production build uses an isolated internal network with a trusted proxy for only Google Fonts HTTPS tunnels. Direct Internet, host, metadata and external DNS access remain blocked. TLS verification stays enabled. Docker 28 or later is required for this build network. Missing build prerequisites remain unavailable rather than passed. Static parsing does not execute macros or customer source.

Each GitHub mutation records its intent before the request. Once an external write begins, an interrupted delivery keeps its approval and source locked until the complete result is reconciled. Intermediate receipts retain this conservative lock. An explicit retry uses the same approved revision and saved progress. No model can approve, merge or deploy its own change.

Failed reviews can be explicitly restarted against the same captured input, up to three worker generations. The original job and activity remain attached. Restart requests are owner-scoped and idempotent, and do not reset funded usage. Each worker attempt checks the source again. New context requires a new review. Activity inserts can recover a lost database acknowledgement by reading the identical sequence back; this does not replay a model or GitHub request.

The model request budget also respects the account's remaining included allowance. Reviews begin completion with two attempts remaining, retaining one validation correction within the same limits. Drafts reserve their final attempt for completion. Nested model research becomes unavailable when the remaining allowance cannot cover it and a final response; the tool dispatcher enforces that restriction after provider retries too.

## Verification record

Before this extension on 8 December 2026, the production build, 127 unit tests and 15 SEO database tests passed. The database tests cover ownership, immutable approvals, stale workers, explicit review restarts, lost activity acknowledgements and uncertain GitHub outcomes. Delivery writes are tested with controlled provider responses. No customer pull request was published during verification.

A real browser-triggered review restart inspected Magnify's public homepage and saved Search Console report. Its activity retained the original failed generation, the explicit restart and every subsequent request and observation. The final model answer reused fact identifiers and was rejected. The run then stopped at the existing daily allowance of 30 analysis calls. This verifies the activity and stopping behavior, but does not establish a successful live recommendation. The allowance was not reset or increased.

The actual pinned Magnify checkout passed isolated dependency installation, type generation, TypeScript and Vitest checks. Its network-disabled production build could not fetch Google Fonts and remains unavailable. A successful Pedicule build does not change that customer check result.

The manual-workflow extension passed 189 unit tests, a 44-test full database suite, and the expanded eight-test sitemap recovery suite. Follow-up checks cover partial-result persistence and its draft prohibition. TypeScript and lint for changed files pass. Full-repository lint retains the two unchanged starter effect-state errors in the carousel and mobile hook.

Magnify's live inspection made 20 public requests and captured 41 pinned repository files. It recorded six successful HTML pages, eight Markdown representations, and explicit coverage gaps. Real Composio reads verified Google identity, owned account listing, a filtered query, URL inspection, and sitemap status. No live Google write ran.

A separate developer verification used the owner's approved limit of 12 model request attempts without changing customer usage or review counts. The first result was structurally valid but too generic and included an unsupported citation. Stricter evidence qualification rejected the later proposed change. It did not establish a publishable live recommendation. An offline replay of the recorded invalid final response verified labelled partial evidence retention with no further paid requests. No customer PR, merge, or deployment was performed.

Final browser verification passed fresh Google sign-out and sign-in on port 3001, correct owner identity, separate reporting-account selection, and cancellation preserving the existing verified property. A live named brand cohort sync completed through BullMQ and saved a separate empty report without reusing unfiltered totals. Mobile checks at 320 and 390 pixels found no horizontal overflow in the tested connection, evidence, inspection, and reporting controls. Across the full suite and follow-up checks, 46 distinct database tests passed.

The December 8 loop repair reproduced the recorded Magnify failure. The model supplied action descriptions in `writeScope`, saved unlinked content opportunities, and attempted its first finish with no correction allowance. Initial review context now includes actual writable paths, public routes and literal source excerpts. Long observations retain bounded descriptions and headings. One shared qualification rule controls saved opportunities, advertised change choices and final acceptance. Review completion reserves one correction within existing limits. Exhausted tool calls stop before another paid model request. The original invalid output remains rejected.

Repository collection also missed multiline imports. Static JavaScript and TypeScript imports now use the TypeScript parser, preserving existing readable-path and pinned-blob checks. A fresh Magnify inspection started through the signed-in application and completed through BullMQ. It captured 45 verified files, including the previously omitted Markdown renderer, against the same repository commit. The earlier 41-file snapshot remains unchanged. Coverage is still explicitly partial.

Repair verification passed 204 unit tests, the full 46-test database suite with a 30-second per-test timeout, production build, TypeScript and changed-file lint. A controlled replay using actual Magnify evidence rejected the invalid research and write scope, then accepted a corrected brief within six scripted requests. This was not a live model recommendation. Read-only Google checks and actual repository HEAD verification passed. The existing 12-call developer grant remains exhausted, and no additional paid requests, owner confirmations, approvals or remote writes were performed. Fresh live review and drafting require a separately approved developer allowance. Customer limits remain unchanged.

The earlier local fixture exercised an actual pinned Magnify checkout and the real Docker runner. Source scope, blob identity, syntax, shared HTML/Markdown/llms connections, diff integrity, dependency installation, route types, TypeScript and repository tests passed. Its production build was initially `not_run` because the offline runner could not fetch Google Fonts. The fixture was never approved or published and did not establish successful live AI drafting or deployed-page verification.

The font prerequisite follow-up passed a real Docker integration test that fetched actual Google font CSS and a font asset with TLS validation, rejected unrelated and metadata CONNECT requests, blocked direct Internet, host, metadata and DNS probes, and removed its temporary network. The proxy container has no customer checkout or app credentials. A subsequent pinned Magnify checkout passed all twelve required checks, including the production build. Compilation uses the explicit nonsecret database value `postgresql://build:build@127.0.0.1:1/build` because Magnify validates database configuration during module initialization. No real database is connected or mocked. This build validates compilation and public content code, not database access or private user journeys. The reviewed file bytes stayed unchanged by the checks.
