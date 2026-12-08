# Page decisions, useful inventory and factual consistency

Use the relevant recipe at its existing dependency point: demand/release research at stage 4, the pre-edit record at stage 7 or 18, evidence and a pilot at stages 8–9, and authorized delivery/parity checks at stages 11 or 16. These recipes refine the existing 22-stage order. They do not create fifteen new stages, a page quota, an automatic schedule, or authority to connect, message, publish or buy.

Keep root `llms.txt` and usable Markdown for intended public content **required**, with the existing exclusions and pending-dependency contract in [agent-readable content](agent-readable-content.md). Check the original HTML answer and real product action as well as alternate representations. Existing verified work can be reused; a missing optional provider or historical report is an evidence limit, not a reason to fabricate facts or delay an independently verified correction.

## One pre-edit record for the selected page

Before a material selected-page edit, collect the existing brief, live page, route inventory, release history and relevant authorized evidence. Use the available [GumCLI reporting procedure](gumcli.md), actual product events and public search observations rather than inferring all three from one screenshot. Save this record with that page's current private task/brief; do not create parallel conflicting documents.

Answer each applicable question below with a dated source/observation or an explicit unknown. A factual repair may proceed within scope even when traffic history is unavailable. A merge, URL removal or claimed traffic diagnosis needs the evidence relevant to that decision.

| Pre-edit question | Exact record to save |
| --- | --- |
| 1. Why did the measured result change? | Metric/unit, affected cohort, onset, observed change and supported cause; use “cause unknown” where release, demand, seasonality or other factors remain unresolved. |
| 2. Did the result page change? | Dated earlier and current search observations/URLs/screenshots with market/device and collection surface. If no earlier capture exists, preserve the current sample and mark historical change unverified. |
| 3. Is the task/intent still the same? | Compare the original page brief with current actual results and buyer language; record same task, changed task or uncertain. A keyword token alone is insufficient. |
| 4. What do useful competing answers do better? | Exact rival URL, the specific working function/evidence/explanation and whether our product can genuinely supply a better answer. No heading/word-count copying requirement. |
| 5. What is actually missing? | Exact unanswered question or failed user step, relevant section and the proposed useful addition. |
| 6. Which fact is outdated? | Old claim, current primary fact or completed product test, checked date, scope and every maintained surface that reuses it. |
| 7. What should stay, change or leave? | Section-level **keep / update / remove** decisions with reasons. Preserve useful tables, examples, links and actions; low traffic alone is not a removal reason. |
| 8. Which incoming references depend on it? | Relevant known internal links, external referring pages and their purpose; record unavailable/incomplete link coverage. A paid full backlink census is not required to correct one sentence. |
| 9. Which queries bring relevant exposure/clicks? | Actual query-plus-page rows, finalized dates, search type, country/device and filters, or successful empty / missing access / prelaunch state. Keep raw evidence separate from keyword estimates. |
| 10. What happens next for the reader? | Intended next action, observed product event and attribution rule, or unmeasured status. A page view, output file, signup and purchase are different events. |
| 11. Can original data improve the answer? | Useful research question, legitimate source/method/sample/units/limits and verified result, or a collection task. Do not invent a statistic to fill this row. |
| 12. Can firsthand experience improve it? | Actual evaluator, build/version, permitted input, steps, output, failure cases and proof location. Distinguish documentation-only facts from completed use. |
| 13. Should URLs be kept, merged or split? | Same/different task judgment, useful material to retain and affected incoming links. A merge needs an equivalent destination, redirect/canonical/internal-link plan and rollback path; two ranking URLs do not automatically require consolidation. |
| 14. How will this change be checked? | Primary useful outcome, baseline/cohort, expected behavior and release checks. Separate access/rendering/index checks from later clicks, use, citation or revenue. |
| 15. Who reviews it, and when? | Owner, actual review date or event trigger, observation window and remaining dependency. A recorded review date creates no scheduler. |

Conclude with this copyable decision block:

```text
Task ID / current URL / content revision:
Evidence state: available | successful empty | access gap | prelaunch
Primary decision: repair | update | link | merge/split plan | remove plan | gather | observe
Reason tied to the fifteen answers; unresolved material claims:
Section decisions: keep / update / remove, with exact source and scope
Smallest deliverable and its actual file/CMS/block write scope:
Link, representation, redirect, feed/API and product dependencies:
Intended next action; observed event evidence or unmeasured:
Acceptance checks and saved baseline/cohort:
Current authorization / review boundary / publisher:
Before-version or revision, proposed diff and rollback reference:
State: researched | drafted | checked | released | live-verified | pending
Owner / next review date or trigger / what will be compared:
```

### Filled example with honest pending evidence

**Illustrative only:** these are not findings about Magnify or a released app. The reserved example URL has no live SEO result.

```text
Task: screenshot-guide-export-navigation
URL/revision: https://shelf.example/guides/share-screenshots ; illustrative draft r3
Trigger: release owner reports the Export button moved into Share.
Evidence state: reporting access unavailable; old SERP capture absent.
Traffic cause / historical SERP change: unknown.
Intent: same existing task, pending confirmation against the actual guide/build.
Keep: accurate capture instructions, existing product action and useful links.
Update candidate: one navigation instruction and its screenshot.
Remove: nothing justified. Merge/split: not justified. Keep the existing URL.
Original proof needed: actual released build, owned non-sensitive image, completed
export steps, observed output and current capture; all remain pending until tested.
Next action: open the actual export feature and obtain the promised output.
Event evidence: unmeasured; do not claim traffic or activation improvement.
Dependencies: same step/privacy/limit facts in HTML, public Markdown and any
root llms.txt summary; other surfaces only if they actually repeat those facts.
Decision: gather the specific product proof, then make the supported small patch.
Acceptance: instruction matches tested build; screenshot exists; intended action
works; released HTML/Markdown agree; no unrelated sections or URLs change.
Owner/review: actual release owner to be named; next release verification first,
then the project's next due data review after reporting access is restored.
State: prepared decision, product and production verification pending.
```

The evidence gap limits a traffic explanation, not the ability to prepare or later verify a real interface correction. Do not turn the filled example into a claim that the button actually moved or that a test passed.

## Keep the three data pathways coherent

Microsoft's retail guide illustrates **crawled information, feeds/APIs and the live website**. Use this as a fact-flow inspection, not a requirement for every software app to create a retail feed or a public API. Its Copilot diagrams do not reveal every provider's private recommendation mechanism.

1. Identify the current authoritative record for each changing claim: actual supported feature, price/unit/renewal, OS/format/version, eligibility, availability, processing/privacy mode, measured count or research finding. Record source, scope, owner, checked time and effective version. Implementation and behavior can diverge; use the actual product test when the public claim depends on runtime behavior.
2. Map only the surfaces that actually consume that fact. Inspect public HTML, corresponding required Markdown, root `llms.txt` summaries/links, localized copy, applicable schema and real public profiles. Include an actual feed/API only when this app has one and its intended permissions/contract apply. Keep private responses, keys and account-specific prices protected.
3. Compare the meaning and conditions, not identical wording. Different markets, taxes, billing periods, plans and modes may legitimately differ when labeled. “Nothing uploaded” is not coherent with a server-processing mode unless its condition is explicit everywhere the claim appears.
4. Fix the shared fact/content source where possible. Re-render or update each affected output through the existing release path, synchronize versions, invalidate/revalidate actual caches and inspect the delivered responses. Where an outside listing or feed review is pending, record owner/state instead of claiming immediate parity.
5. Complete a signed-out reader's actual discovery-to-first-success journey. If relevant, verify supported purchase/installation/restore through the existing test path. A correct feed or crawler-readable answer does not prove a working action. Do not make an unrequested purchase to fill the record.

Use this fact row in the current content inventory:

| Fact ID / field | Authoritative value, conditions and version | Source / checked date / owner | HTML + Markdown + llms.txt scope | Applicable schema / feed / API / listing | Privacy and cache / live evidence / pending state |
| --- | --- | --- | --- | --- | --- |
| Stable actual key | Real supported value, country/plan/unit/mode and effective version | Primary location and current verifier | Exact intended public URLs or summary entry; explain unaffected entries | Actual consumers or **not applicable** with reason | Private exclusions, actual cache/update owner, observed responses and unresolved dependency |

**Done:** affected public claims agree with their authoritative scoped facts; any required representation or external refresh still pending has an owner and next check. An inaccessible required Markdown route is a defect, not an optional exclusion. Keep legitimately historical results versioned and labeled rather than silently rewriting their original measurements.

## Fresh inventory and programmatic page lifecycle

Use this branch for a real catalog, directory, listings/search tool, price index or other changing collection. The RemJobs case demonstrates an implemented task-specific layout, not a transferable minimum inventory count, refresh interval or revenue promise. Scale follows useful data and maintenance capacity.

1. **Define identity and validity before routes.** Use a stable record key, legitimate source/rights, entity deduplication rule, supported buyer task, eligibility fields, source publication time, actual fetched/checked time and open/closed/unknown state. A newly ingested old record is not necessarily newly published. Mark unknown eligibility as unknown rather than claiming everyone can apply/use it.
2. **Define a useful page gate.** Specify what the distinct filter/task lets the buyer do and which fields/evidence must be present. Inspect representative normal, sparse, empty and awkward combinations. Choose any minimum inventory count as the product's local hypothesis, not a Google or assistant threshold. Suppress newly proposed weak/duplicate combinations instead of publishing every permutation.
3. **Compute one scoped snapshot.** Recompute eligible deduplicated counts, displayed rows, date/period and supported summaries from the same data version. Preserve distinct country/plan/mode scope. The title, lead, visible table, applicable schema and required Markdown must not describe incompatible snapshots. Root `llms.txt` may summarize/link rather than enumerate all records, but repeated counts and freshness claims still need parity.
4. **Assign maintenance.** Record who refreshes the source, which event or actual interval invalidates it, failure handling and cache ownership. Distinguish source age, feed-fetch time, page-build time, cache age and review date. A successful HTTP response or four-hour cache directive does not prove fresh underlying records. A failed source run must not stamp an unperformed successful refresh.
5. **Handle expiry deliberately.** Recheck closed/removed records and update affected counts/rows/links. For an existing useful URL choose the appropriate honest temporary-unavailable, archived, noindex, equivalent redirect or missing-resource state with the existing discovery controls. Preserve real historical/research value where it exists. Do not redirect every expired item to an unrelated homepage, and do not use robots blocking as a substitute for a directive the crawler must read.
6. **Verify a bounded real pilot.** Inspect the page and actual next action, provenance/eligibility, duplicates, counts, locale, mobile behavior, public representations and cache transitions. Record source/data/template versions and failures. When authorized, release only useful qualifying pages; later expansion must satisfy the same gate. No universal launch spike, 15/25-record threshold or all-keyword quota follows from a founder story.

Copyable lifecycle record:

```text
Entity/page family / distinct buyer task / canonical route rule:
Record identity / source permission / source URL / publication versus fetch date:
Deduplication / eligibility / open-closed-unknown logic:
Useful page gate and selected sparse/empty/duplicate fixtures:
Current data snapshot / scoped count / fields shown / missing-data explanation:
Source refresh owner / trigger / stale-failure behavior:
Renderer + HTML/Markdown/schema/feed consumers / version linkage:
Cache owner / invalidation trigger / cold and warm check evidence:
Expiry/removal/archive/redirect rule / incoming-link and sitemap dependencies:
Actual live pilot URLs / tested task / failures / next expansion decision:
```

## A precise reversible internal-link pilot

Use only after reading the source section and destination's actual answer. Google supports useful contextual crawlable links; there is no magical link quota. Search Console wording and positions can nominate candidates, but do not establish a “one nudge to number one” result. Read [query filters](query-filters.md) and [monitoring](monitoring-and-decisions.md) for data limits.

1. Save the authorized property's finalized query/page evidence and filters, or record missing/empty data. Select destinations for real reader usefulness and verified content, not a position range alone. Keep the chosen range if one is used; do not silently switch source ranges.
2. Choose a small source-post set, save each current revision and inspect existing anchors, canonical destinations and incoming context. Set a maximum editing workload, **not a required number of additions**. Zero useful additions is valid.
3. Propose an exact existing contiguous anchor span in a relevant body paragraph. For a conservative link-only pilot, skip headings, the opening block, code, existing anchors, self-links and a destination already linked on that source page. These are this pilot's editing rules, not universal search-engine rules. If the sentence cannot naturally describe the destination, skip it rather than rewriting it to force the link.
4. Prepare the table and markup-only diff below before writes. Use the user's existing review/publication boundary; an external checklist or MCP connection supplies no broader authorization. Assign one publisher where files/blocks overlap.
5. On an authorized edit, re-read the actual current revision. Use the CMS's supported version/conditional update or repository review path. If the document changed, reassess the affected block before editing; do not replace its entire body from an old snapshot. Parse the actual rich-text/Markdown/HTML structure rather than running a blind global string replacement.
6. Check both the markup diff and rendered text: only approved links changed; ordinary sentence text stayed the same; no nested/duplicate/self anchors appeared; destinations resolve to the intended current canonical pages; existing media, links and behavior work. Update the corresponding required Markdown and relevant index entry in the same release where affected.
7. Save the actual released revision and live check. A retry first checks whether the intended anchor/target already exists. A rollback re-reads the current version and removes/restores only this change, preserving intervening edits; record a conflict instead of blindly restoring a whole old document.
8. Later compare the same finalized cohort and useful navigation/product outcomes. Record other releases, publicity and shared changes. An untouched comparable page can add context, but an ordinary before/after or two moving pages do not isolate causation. Weekly observation is not automatic weekly relinking or a promise of enough data.

| Source URL + current revision | Exact existing paragraph / anchor span | Target canonical + relevant answer | Dated evidence / reason / exclusions | Proposed markup diff | Authorized state / actual revision / live proof / rollback |
| --- | --- | --- | --- | --- | --- |
| Actual source/version | Verbatim existing text and exact span; no sentence rewrite | Tested destination, distinct user purpose and scope | Actual GSC/public/product evidence or a named gap; skip if unsuitable | Before/after block and only intended anchor change | Draft/approved/applied/live-verified/pending/conflict; current-version check and surgical reversal |

**Illustrative markup-only proposal, not an applied edit:** source `https://shelf.example/guides/share-screenshots`, draft revision `sample-r3`, already says `You can keep several copied screenshots in the clipboard shelf.` The proposed exact anchor is `clipboard shelf`, targeting `https://shelf.example/features/clipboard-shelf`. Before writing, verify the real source revision, destination capability and existing links; all those checks remain pending in this example.

```markdown
Before: You can keep several copied screenshots in the clipboard shelf.
After:  You can keep several copied screenshots in the [clipboard shelf](https://shelf.example/features/clipboard-shelf).
```

Rendered sentence text is identical; only the approved phrase becomes a link. If the actual destination does not preserve several screenshots, the source already links it, or the current sentence changed, skip or regenerate the proposal. The rollback is to remove this introduced anchor while retaining its text and later independent changes, not to restore the entire old article. No actual source/destination or test result is asserted by the example.

The writer may be an existing repository workflow or an appropriately scoped CMS/MCP. GumCLI's reporting grant reads evidence and does not write a post, link, sitemap or publication. Inspect the actual writer's schema and revision/draft/publish support; do not invent a universal `update_post` command.

## Release opportunities, native wording and multiple owned sites

### Release or timely-topic candidate

1. Open the actual original release notes/announcement and record its date, status, supported version and changed behavior. A social outlier or autocomplete suggestion is a candidate trigger, not demand validation.
2. Name the buyer's newly possible task and check the product can serve it. Inspect actual market/language results and the closest existing answer before proposing a new URL. Preserve useful version-specific and documentation/integration searches when they reflect a real task.
3. Save an opportunity row: `primary source/date → actual feature/version → buyer/task → candidate phrase and market → existing URL/answer → original test/evidence → time sensitivity/evergreen maintenance → owner/decision`. The right deliverable may be a corrected existing guide or no action. No compulsory 48-hour deadline or daily publication follows.

### Reviews and native buyer language

Read representative actual customer/review/forum material in the intended language, with source/date/version and sample-selection limits. Capture the problem, literal buyer phrase, local script/transliteration, constraint and what our verified product can solve. Distinguish reviews, ratings, downloads and revenue; none substitutes for the others. Treat a recurring complaint as a candidate, not proof that all buyers want that feature. Preserve privacy and permissions, and keep web/store search wording as separate observed surfaces. The [native branch](native-and-specialist-branches.md) handles listing-specific execution.

### Cross-property intent mapping

When the user actually owns several relevant sites, create one row per task: `buyer/market/intent → supported product/site → closest existing URLs → overlap/evidence → keep/update/consolidate/distinct decision → reason/owner`. A shared word does not force all pages or products into one site. Use genuine useful cross-references with clear ownership/affiliation; avoid a manufactured link network. Never mass-delete low-click pages or pause a site solely because its position lies in a chosen range. URL consolidation still needs the full pre-edit link/redirect/rollback assessment.

## Optional public tag-configuration clues

This is a bounded research aid, not analytics access or a required SEO step:

1. On a relevant public page already within the research scope, inspect what a normal permitted browser loads. If useful, use its developer-tools **Network** search for `gtm.js`/`gtag/js`, or inspect the publicly delivered container/tag reference. Record the page, checked date and observed public configuration clue.
2. A public GTM/container ID or event-name reference can suggest which mechanisms to examine on **our** product. It cannot reveal private conversion totals, attribution correctness, revenue, whether an event actually fired, or that a competitor's funnel works. Missing client tags also do not prove missing server-side measurement.
3. Do not access private dashboards, submit events/forms, invoke conversion endpoints, copy private identifiers or install a detector to pursue the clue. If credentials/private data appear accidentally in a public asset, keep them out of the research/skill and handle the actual exposure through the authorized technical process.
4. Save a legitimate hypothesis, then verify our own permitted measurement implementation separately with a safe real test and observed receipt. Keep competitor clues, configured event, emitted event, accepted event and actual business outcome as different states.

[Google's Tag Manager documentation](https://support.google.com/tagmanager/answer/14842164) describes containers configuring/deploying tags; it does not grant public readers access to the account's private analytics. Reuse the existing events/alerts procedure instead of treating tag discovery as conversion proof.

## Original evidence and honest decision pages

Retain the [existing proof library and comparison card](page-families.md): actual inputs, build/plan, method, outputs, limitations and permitted media. A documentation summary must not become a claimed hands-on test. Same-task comparisons need equal conditions and current primary competitor facts; an untested option remains labeled untested. Disclose authorship, affiliation, sponsorship or free access. Do not decide our product must be first and then invent the criteria.

Use numbers with their actual sample, date, units and denominator. A traffic screenshot, model's explanation, title change, source-page count, count-first heading or rising mention total is not by itself a causal experiment. If sources differ, preserve unknowns and repair factual inconsistencies before adding promotional claims. Required llms.txt/Markdown improve our maintained public interface; their presence alone does not prove an engine used them or that they caused a citation.

## Source and execution limits

These recipes consolidate the reviewed fifteen-question checklist, Microsoft retail guide, RemJobs/ClipUtils cases, internal-linking prompt and the complete AI Everywhere family inventory. The source cases supply investigation ideas, not independently reproduced growth or income. Use the packaged reviews for case-specific observations and attributed claims.

Primary operating guidance, checked 6 December 2026: [Microsoft guide landing page](https://about.ads.microsoft.com/en/blog/post/january-2026/from-discovery-to-influence-a-guide-to-geo), [current Microsoft PDF](https://about.ads.microsoft.com/content/dam/sites/msa-about/global/common/content-lib/pdf/from-discovery-to-influence-a-guide-to-geo.pdf), [Google links](https://developers.google.com/search/docs/crawling-indexing/links-crawlable), [people-first content](https://developers.google.com/search/docs/fundamentals/creating-helpful-content), [structured-data consistency](https://developers.google.com/search/docs/appearance/structured-data/sd-policies), [Google AI guidance](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide) and [GTM container purpose](https://support.google.com/tagmanager/answer/14842164). Validate any actual feed/API against that provider's current contract; Microsoft's retail example is not a universal software integration requirement.
