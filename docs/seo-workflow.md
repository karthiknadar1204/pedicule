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
