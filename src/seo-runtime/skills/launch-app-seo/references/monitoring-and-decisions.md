# Monitoring and decisions

Read this for the manual recurring pipeline, delivery of a supported improvement, scheduler setup, or the completion record at stages 16, 18, 20 and 22. Use [GumCLI](gumcli.md) for request shapes and grants, [query filters](query-filters.md) for the regex library, and [AI investigation](ai-discovery-and-investigation.md) for answer collection. Investigate a major decline with [ranking, quality and recovery](ranking-quality-and-recovery.md).

## Run one complete cycle manually

Use the project's existing private app record or task board. Reuse verified setup instead of recreating profiles, properties, events or scheduled jobs. Start with the app, intended buyer action, last successful run, available evidence and unfinished tasks.

1. **Collect.** Read authorized search totals, pages, queries and page/query pairs. Collect the relevant indexing state, product events and confirmed business outcomes. Add an AI answer panel, store report or local profile report only for the branch being assessed. Save retrieval dates, source names and raw evidence.
2. **Validate.** Confirm the property, dates, filters, aggregation, units and completeness. Check access errors, missing rows, provisional dates, failed events and attribution gaps before interpreting movement. A successful empty response is different from a failed request.
3. **Diagnose.** Apply an appropriate query filter and inspect its actual landing pages. Separate discovery, indexing, relevance, click-through and conversion problems. Check live results and the working product. Use the decision table below to choose a specific next investigation or change.
4. **Choose a deliverable.** Write one task with the affected URL or product step, supporting evidence, baseline, proposed artifact, expected useful outcome and verification. Depending on the finding, the artifact can be a title revision, missing answer, internal-link change, corrected fact, working utility, merged-page plan, integration fix or target-specific distribution draft. A generic report is not a substitute for the supported deliverable.
5. **Produce and verify.** Complete work within the existing authorization. Follow the brief and independent review in [content and distribution](content-and-distribution.md). Confirm the actual deployed page, changed fact, working link, event or other result. Keep an unsent draft or unmerged pull request in its actual state.
6. **Measure and retain the decision.** Save the release date and comparable follow-up window. Record improved, worse, no clear difference, too early or unmeasured, with the evidence and next action. Return to research, the page brief or diagnosis as needed. Repeat a successful job only when new evidence or a due review justifies it.

The manual cycle is complete when its inputs are traceable, the chosen artifact has a verified state and its next review or evidence gap is recorded. It need not produce a new article. [Grounded operating loop, source 096](https://x.com/David_cbolt/status/2125645809211371714) · [Nine-job feedback loop, source 132](https://x.com/AntoineRSX/status/2123779105271259329) · [Existing-page and attribution case, source 154](https://x.com/surendra_pandar/status/2122372302730113103)

## Validate the comparison before choosing work

Use finalized, comparable windows. The usual review compares the latest complete 28-day period with the previous one, preserving search type, market, device and other relevant filters. Weekly checks are useful for triage. They are not a promise of a measurable effect in seven days. Use longer periods for sparse data and account for seasonality, releases, campaigns, tracking changes and major update timing.

GSC query tables omit some information and can be truncated. Compare property totals separately from grouped tables. Preserve page/query scope before interpreting average position or CTR. A query filter exposes observed searches for this property, not the market's entire demand. Use [query filters](query-filters.md), then inspect whether the page already answers the topic in different words. [Google data discrepancies](https://support.google.com/webmasters/answer/17010575) · [GSC filtering](https://support.google.com/webmasters/answer/17011165)

Keep these cohorts and denominators distinct:

- Brand lookup and nonbrand discovery. Branded growth can reflect upstream activity, but it does not identify its source by itself.
- Page performance and site totals. Preserve canonical attribution and the queried dimension.
- Google Web and the separate Google generative AI report. The latter overlaps Web reporting, so their totals must not be added as separate traffic.
- Bing citations and grounding-query topics, manual AI answers, API samples and attributable referral visits. Each measures something different.
- Visitors, signup starts, completed signups, successful product actions, qualified enquiries, payments, refunds and retained customers. Use actual completion events.
- Active paying customers, historical first payments, revenue, recurring revenue and mixed income. Preserve period and cohort before calculating a rate.

If cited-page formats help the investigation, label exact URLs as product, pricing, review, comparison, alternatives, best-of, audience guide, budget guide, buying guide, task guide or another documented format. Keep the source controller alongside the format. Define the unit before counting:

- Answer prevalence is the number of comparable valid answers containing at least one page of a format divided by all comparable valid answers. An answer can contain several formats.
- Citation share is the number of citation occurrences assigned to a format divided by all citation occurrences in that sample. State how repeated URLs, multiple formats and unclassified citations are counted.
- Distinct cited-page count deduplicates exact URLs using a recorded normalization rule. It is separate from both answer prevalence and citation share.

None of these measures gives an uncited new page's probability of selection. Keep question mix, intent, engine, market, dates and sample coverage with the result. Do not pool studies with incompatible denominators or turn a vendor format share into a publishing quota. The [reviewed ten-format slides](https://x.com/CrowdReply_io/status/2128918175219908629) report answers containing each format, with overlapping formats. They do not report ten exclusive citation shares.

Keep source income labels equally precise. Source 140's [September 2026 image](https://miro.medium.com/v2/0*DRO3l4DhXnIp6YWF) reports $7,415.33 in mixed income and a $5,271 ScrollLaunch line marked "+campaign". It does not establish $7,000 SaaS MRR or SEO-attributed sales. The [three-tool article](https://kalashvasaniya.medium.com/these-are-the-3-seo-tools-im-using-to-grow-my-saas-to-7-000-month-9acd8dfa28d2) and the separate $4,500/month pSEO claim remain author reports with unverified causal attribution. Revenue, expenses, refunds, recurring status and channel attribution each need their own evidence.

Use consented session evidence or aggregate behavior to investigate a real funnel failure. Preserve unknown acquisition sources. An optional survey asking where a buyer first heard the name can add context, but self-report and first-touch attribution remain different measures. [Source 120](https://x.com/NicholasDulait/status/2124587828633903541) · [Source 140](https://kalashvasaniya.medium.com/these-are-the-3-seo-tools-im-using-to-grow-my-saas-to-7-000-month-9acd8dfa28d2) · [Google AI report](https://support.google.com/webmasters/answer/16984139)

### Save a GSC shortlist

For an established property, optionally save a dated triage view from the latest complete three-month period. Preserve property, search type, country, device and any query filters. Enable average position, retain queries above 10 and no worse than 20, then order by impressions. Use "high impressions" relative to that site's supported buyer tasks and available data, rather than a universal cutoff.

Open each useful query's Pages view and save its actual landing URLs. Inspect the current result, page intent, answer, product behavior, result features and relevant internal links. When several URLs appear, determine whether they serve distinct needs or split one useful answer before proposing a consolidation. Record the selected page, observed mismatch, baseline and proposed change in the [page brief](content-and-distribution.md).

The [source screenshots](https://x.com/noelcetaSEO/status/2129205486058692982) show a baseline opportunity, not an after-change result. Average position is an aggregate, not proof that every impression appeared on a second results page. This optional view neither guarantees a rank increase nor justifies automatic redirects, exact-match quotas or a fixed no-edit interval. Request recrawl when appropriate, then compare the same finalized segment after enough exposure. Repeated recrawl requests do not make inclusion certain.

### Trace the inventory to qualified actions

Use this optional worksheet when a site has many pages, high reported index inclusion or weak commercial results. It follows intended sitemap URLs through verified index status, search exposure by page family and real buyer actions. Start with a canonical URL inventory and preserve the cohort when joining reports.

```text
Inventory snapshot and canonical-URL rule:
Country, language, device and search type:
Performance period and index-status check date:
Page families and supported buyer tasks:
Sources, access gaps and known coverage limits:
Observed counts and their denominators:
Modeled estimates, provider, method and assumptions:
Actual qualified-action event and attribution rule:
Finding, affected URLs and next verified change:
```

| Step | Observed evidence and denominator | Estimates and gaps to keep separate |
| --- | --- | --- |
| Intended sitemap inventory | Count unique intended public, canonical, indexable URLs by family and locale. Retain excluded and obsolete routes separately. | A submitted entry does not establish discovery, fetching or index inclusion. |
| Verified indexed subset | Record stored inspection or index-report evidence, source date and inspected coverage against the intended cohort. Retain reasons for excluded URLs. | A sampled check supports only that sample. A `site:` result count is not an exhaustive index inventory. |
| Search exposure and ranking distribution | Join query/page evidence to the cohort by family, market and period. Preserve query scope and any recorded position buckets. | GSC average position is an aggregate. Provider rank coverage and modeled traffic are separate estimates with their own sample and date. |
| Buyer-relevant landing visits | Use actual analytics landing visits, observed queries and the supported task. State which visits can be attributed and which remain unknown. | Provider estimated traffic is not observed visits. Query-table omissions can prevent a complete join. |
| Completed and qualified actions | Count successful product events, qualified enquiries, purchases or retained customers for the matched landing cohort. Define the event and qualification rule. | Missing events, unknown attribution and unmeasured retention remain gaps. A page count or impression is not a customer action. |

Calculate a transition rate only when the numerator and denominator share a defined cohort and compatible scope. Index state is a dated status, while visits and actions cover a period. Record those differences rather than forcing one continuous conversion rate. Keep observed counts and modeled estimates in separate fields.

The [Clear Cortex audit](https://x.com/achromaticqod6/status/2129026208394522934) illustrates the diagnostic question: many reportedly indexed glossary pages can coexist with weak estimated commercial search performance. Its private indexation figures and modeled traffic were not independently reproduced. Use that example to inspect our real inventory and outcomes, not to infer blanket redirects, translation bans or an authority threshold.

## Choose the next action

| Evidence | Inspect next | Deliverable and proof |
| --- | --- | --- |
| Priority URL absent from search | Live response, crawl/render access, directives, canonical, discovery and the reported exclusion reason. | Fix the observed failure, then retain live checks and the later stored inspection status. |
| Relevant query exposure with few clicks | Exact page/query scope, result features, market/device, title promise and actual answer. | A justified title or answer test with the same segment and a recorded baseline. |
| Page/query loses exposure or clicks | Indexing, demand, competitors, release history, seasonality and update timing. | A diagnosis with evidence before a refresh or consolidation. |
| Several URLs appear for a query | Whether they serve the same need and whether one useful answer is split. | Preserve distinct pages, or prepare an equivalent-destination merge and verify redirects and internal links. |
| A distinct supported task lacks a clear answer | Existing inventory and live result format. | A page brief and working example through [page families](page-families.md). |
| An AI answer misses or misdescribes the app | Raw answer, actual cited URL, ownership and current product facts. | A traceable correction, task page or editorial draft, then a matched retest. |
| Visits grow without successful use | Landing promise, platform compatibility, signup, permissions and the core action. | A repaired user step and a verified completion event. |
| Successful use grows without sustainable payment | Buyer fit, terms, price, purchase flow, entitlement, refunds and retention. | A product or offer experiment with the affected cohort. More publishing may be irrelevant. |
| No usable search data yet | Access and indexing, then real buyer questions and live market evidence. | A justified first page or an explicit evidence-collection task. |

Position bands such as 5 to 20 are browsing aids. They do not establish the cause or guarantee a jump. A fixed waiting period must not delay repairing a wrong fact, inaccessible page or broken product action.

## Preserve resumable, idempotent work

Keep one canonical task record for the chosen app and deliverable. Give runs, findings and changes stable IDs in the existing project convention. Record at least the source evidence, affected URL, artifact location, current state, owner, last attempt, release date if any, and next check.

Use states that preserve the actual handoff: proposed, drafted, checked, ready for the authorized action, live, measured, failed, blocked or intentionally skipped. An external submission needs separate submitted, pending review and verified live states. Record the blocker and evidence needed to continue. A completed form, accepted sitemap, successful tool call or agent's assertion does not establish a published or indexed result.

Before retrying, read the current task and actual destination. Check whether the intended change, draft, submission or job already exists. Resume incomplete work without publishing duplicate pages, sending duplicate messages, creating another schedule or repeating a charge. Keep independent app records and job outputs separate. If two jobs could change the same page, use one accountable publisher and recheck the page before writing.

After a draft changes, review the changed final artifact again. The reviewed file and deployed version must agree. Store only the safe evidence needed to reproduce the decision, without secrets or private customer content. [Repo and live-proof loop, source 097](https://x.com/BuildingWaves/status/2125548551891800242) · [Proposal-versus-shipment distinction, source 151](https://x.com/VengeonsP/status/2123050782052262069)

## Configure future automation only after the manual run

For exact operating steps, use [scheduler recipes](scheduler-recipes.md): Codex desktop scheduling through its current tool, or a complete Mac LaunchAgent and tested read-only report wrapper. Select one adapter, verify its real first run and failure delivery, and keep the manual research/deliverable loop above. These instructions alone create no schedule.

An instruction to review weekly does not create a scheduler. Create or alter recurring work only when the user requests it. Use the actual scheduler's supported contract and keep the manual procedure available when unattended access is unavailable.

1. Record the requested job, app/property, timezone, cadence, scope and output destination. Inspect existing schedules for the same work before creating another.
2. Verify that the manual job can obtain its intended evidence and produce the expected artifact. List consumer-engine steps that still need a person. An API substitute changes the experiment and needs its own dataset.
3. Set explicit resource limits supported by the runtime: allowed tools and write operations, maximum calls or metered cost, runtime, retry limit and output size. Keep incremental paid spend at zero unless a separate budget is authorized. Stop and report when a required source exceeds the available grant or budget.
4. Define failure behavior and alerts for expired access, quota limits, missing input, repeated tool errors, a broken priority page or a failed publication. Reuse existing operational alerts. Choose thresholds from the app's baseline so ordinary noise does not produce repeated urgent notices.
5. Save the schedule and inspect its persisted settings. Report the job ID, timezone, next run and limits. Record an actual first execution and its output before claiming the recurring pipeline works. If no run has occurred, state that it is configured and untested.
6. Make retries safe using the task state above. A repeated collection can create a new dated sample; a publication or message must first check whether its intended result already exists.

Keep publication, outreach, store submission and paid account actions within the user's existing authorization. An unattended data report does not grant broader authority. End each run with collected evidence, the selected deliverable, actual completion state, costs where applicable, unresolved gaps and the next decision. [Recurring-job source 101](https://x.com/BuildingWaves/status/2125231321970880804) · [OpenAEO collection limits](https://github.com/wespreadjam/openaeo)

## Refine a review with the actual cohort and changed evidence

Before a CTR rewrite, inspect [brand classification and page/query mix](measurement-and-panels.md#inspect-brand-and-query-mix-before-ctr-work). Save total organic, estimated brand/nonbrand and unknown coverage together. Then complete the [15-question page decision record](page-improvement-recipes.md) once for the selected URL; a confirmed wrong fact need not wait for unknown historical evidence. The next deliverable can be a reversible internal-link proposal, not a new article.

Use [explicit metric units](measurement-and-panels.md#keep-metric-units-and-attribution-explicit) and [matched comparison records](measurement-and-panels.md#compare-changes-without-inventing-causation). Log changed and untouched pages, demand/publicity/releases, finalized periods and alternative explanations; comparison pages reveal common changes without proving causality. Inspect [current reporting capability](measurement-and-panels.md#recheck-current-reporting-capability) instead of preserving an old screenshot's columns as permanent product limits. AI panel failures, gains and losses use the [canonical collection record](measurement-and-panels.md#record-a-repeatable-ai-panel).

A contextual linking pilot uses the exact source revision/sentence/anchor/target and reversible changes in [page-improvement recipes](page-improvement-recipes.md). A weekly observation or monthly maintenance cadence is a chosen operating schedule, not authorization to run jobs or repeatedly add quota-driven links. Keep the same existing automation controls and next review date.
