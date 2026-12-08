# SEO review and GitHub delivery contract

An owner uses saved measurements, public website evidence and the selected website repository to decide one useful SEO action. Each step records what happened and the source version it used.

## Review

The review captures the website, selected connections, repository commit, runtime manifest, saved AI answer sample and Search Console report windows. A bounded fresh query/page request can investigate actual landing-page pairs. Independent query and page lists are never joined as evidence.

Website and repository content are untrusted input. The model cannot select credentials, run shell commands, contact people or publish. Reviews may recommend a change, gather missing evidence, observe or leave the site unchanged. Unknown facts stay unknown. Private measurements inform the decision and are not automatically public content.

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

Neon saves ordered model request intents and outcomes, tool inputs, bounded observations, evidence references, concise action explanations and final decision summaries. These records describe actions and evidence. Private model chain-of-thought is neither requested nor stored. Provider continuation items remain in worker memory. A stopped job retains its activity and requires explicit restart; automatic continuation across arbitrary process crashes is not implemented.

Launch limits are ten model rounds, twenty tool calls, five minutes, fourteen actual model request attempts and a reported-token limit. Each attempt also reserves the owner's daily analysis allowance. Timeouts and other unknown paid outcomes stop without automatic replay. Repeated unchanged tools reuse captured observations and stop if they make no progress.

Drafting permits three candidates, including two repairs. Only the latest actually checked candidate can finish. Failed required checks remain visible and prevent approval. Customer repository code runs in isolated containers without app credentials; execution networking is disabled. Missing offline build prerequisites remain unavailable rather than passed. Static parsing does not execute macros or customer source.

Each GitHub mutation records its intent before the request. Once an external write begins, an interrupted delivery keeps its approval and source locked until the complete result is reconciled. Intermediate receipts retain this conservative lock. An explicit retry uses the same approved revision and saved progress. No model can approve, merge or deploy its own change.

Failed reviews can be explicitly restarted against the same captured input, up to three worker generations. The original job and activity remain attached. Restart requests are owner-scoped and idempotent, and do not reset funded usage. Each worker attempt checks the source again. New context requires a new review. Activity inserts can recover a lost database acknowledgement by reading the identical sequence back; this does not replay a model or GitHub request.

The model request budget also respects the account's remaining included allowance. The final available request is reserved for completion. Nested model research becomes unavailable when the remaining allowance cannot cover it and a final response; the tool dispatcher enforces that restriction after provider retries too.

## Verification record

On 8 December 2026, the production build, 127 unit tests and 15 SEO database tests passed. The database tests cover ownership, immutable approvals, stale workers, explicit review restarts, lost activity acknowledgements and uncertain GitHub outcomes. Delivery writes are tested with controlled provider responses. No customer pull request was published during verification.

A real browser-triggered review restart inspected Magnify's public homepage and saved Search Console report. Its activity retained the original failed generation, the explicit restart and every subsequent request and observation. The final model answer reused fact identifiers and was rejected. The run then stopped at the existing daily allowance of 30 analysis calls. This verifies the activity and stopping behavior, but does not establish a successful live recommendation. The allowance was not reset or increased.

The actual pinned Magnify checkout passed isolated dependency installation, type generation, TypeScript and Vitest checks. Its network-disabled production build could not fetch Google Fonts and remains unavailable. A successful Pedicule build does not change that customer check result.
