# Measure a search opportunity and its actual outcome

Read the applicable section at stages 5, 14, 15, 18 or 22. Reuse the project's private record, [GumCLI requests](gumcli.md), [query filters](query-filters.md) and [AI investigation](ai-discovery-and-investigation.md). This reference adds explicit evidence records; it does not create a report, account connection or recurring task merely by being loaded.

## Inspect brand and query mix before CTR work

1. Open [Search Console](https://search.google.com/search-console/), select the exact authorized property, then **Performance → Search results**. Choose a complete comparable period, search type and relevant market/device. Save unfiltered totals and their definitions first.
2. Use the available **Query → Branded/Non-branded** controls if offered. Google documents [classification limitations](https://support.google.com/webmasters/answer/17011259) and [brand variations](https://support.google.com/webmasters/answer/17010961). Inspect actual rows rather than treating the classifier as verified ground truth. The article's handwritten URL suffix is not an API contract.
3. Maintain the following product-specific dictionary alongside the automatic result. Include real misspellings/aliases only when observed or supported; escape regex syntax. Ordinary words such as **Magnify** can express a generic task as well as a brand. Do not classify every occurrence as branded automatically.

```text
Dictionary version, property, market, language and date:
Verified brand/domain/product names and aliases:
Observed misspellings with source rows:
Ambiguous common words or rival/name collisions:
Manual row label: brand | nonbrand | uncertain
Automatic label, disagreement and resolution evidence:
Omitted/private/truncated rows and other coverage limits:
```

4. Keep **total organic**, **estimated brand organic** and **estimated nonbrand organic** together, plus uncertainty. Brand searches are useful demand and organic visits; they are not automatically attributable to one social campaign. Filtered totals and query-row sums can differ because of anonymity and truncation. Do not force a complete partition from incomplete tables.
5. Select a candidate **page**, then inspect its actual **queries**. Separate brand lookup, distinct buyer tasks, device/country and result formats before explaining its average CTR or position. Inspect current search results for representative meaningful queries. A low CTR and a good blended page position can be consistent with sitelinks; they do not prove sitelinks caused every impression.
6. Record the selected query/page cohort and choose a supported investigation or change through the existing brief. A position band is a browsing aid. Average position is not a fixed result slot or literal results-page number. Zero clicks alone does not establish a missing page, poor title or penalty.

**Done:** the proposed edit has a named buyer task, actual landing URL, saved cohort, observed mismatch and a declared uncertainty. If data is unavailable or successfully empty, retain that state and use prelaunch/customer evidence where applicable. A confirmed wrong fact can be corrected without inventing a historical traffic explanation.

### Read the same cohort through GumCLI

Use only an existing authorized reporting profile or follow its separate setup recipe. `gum describe searchconsole.searchanalytics.query` is a local contract check; `gum read` below is a live Google read during a later authorized execution. Search Console arguments have a nested `body`. Replace the property, finalized dates, market and illustrative brand expression.

```bash
gum --version
gum describe searchconsole.searchanalytics.query
gum --profile seo read searchconsole.searchanalytics.query \
  --args '{"siteUrl":"sc-domain:example.com","body":{"startDate":"2026-11-01","endDate":"2026-11-28","type":"web","dataState":"final","dimensions":["page","query"],"dimensionFilterGroups":[{"groupType":"and","filters":[{"dimension":"country","operator":"equals","expression":"usa"},{"dimension":"query","operator":"excludingRegex","expression":"(?i)\\b(?:examplebrand|examplebrand\\.com)\\b"}]}],"rowLimit":1000}}' \
  --output json
```

This excludes a literal illustrative name; it does not reproduce Google's AI brand classifier. Inspect actual matches and ambiguous terms. Save property totals with no query filter separately. Do not use a query-filtered row sum as the unfiltered property total. Use the existing bounded pagination procedure only when its extra reads answer a real need. The bundled collector has no country/device/query flags; keep this scoped evidence beside its unfiltered report rather than inventing flags.

Contracts checked on 2026-12-06: local GumCLI **2.3.3** help/catalogue and [Google's query API](https://developers.google.com/webmaster-tools/v1/searchanalytics/query). Request JSON/escaping is an offline-checkable example, not a successful account read or keyword-demand estimate.

## Record a repeatable AI panel

Use the registry's reviewed question IDs and exact versions. Source reviews and customer comments generate candidates; they do not reveal what every buyer typed. Separate branded factual accuracy, unaided category discovery, constrained requirements and explicit competitor comparisons. A question can have several tags, so tags are not necessarily disjoint cohorts.

1. Select the actual consumer surface or API collector, countries/languages, question mix, repeat design and permitted call/time/cost budget. A small priority panel can precede expansion. Record provider limits; an account's free tier is not unlimited access.
2. For an API/MCP collector, verify its actual schema, permission, metering, measured product and raw-answer export through [SEO tooling setup](../../seo-tooling-setup/SKILL.md). An ordinary API response, a Brave-enabled agent, an MCP tool called `check_ai_visibility` and native consumer search are separate measurements. A tool name is not evidence of its implementation.
3. For the selected consumer test, begin a clean/unpersonalized context and record search state, location/language, account context, model when shown and time. Keep a realistic personalized-buyer test separate when needed. [ChatGPT search](https://help.openai.com/en/articles/9237897-searching-the-web-with-chatgpt) can use rewritten queries, memory and location; one result is not exactly what every buyer sees.
4. Save each actual response and exact cited deep URLs before interpretation. Inspect important citations, exposed search traces and product claims. A model's explanation of its choice is observable wording, not disclosure of private ranking weights.
5. Code identity-resolved mentions, positive recommendation with qualifications, owned/third-party citations and observed ordered position independently. An unordered answer has no measured first place. A recommendation can be unsuitable or factually wrong; retain that separately.
6. Preserve failures, blocked collection and unavailable evidence as distinct states. A successful answer without the brand is different from no answer. Where automated labels are ambiguous, inspect the raw answer and keep unresolved identity/meaning unknown.

Use one row per question × engine/surface × round:

```text
Question ID/version/text; buyer task; branded/discovery/requirements/comparison tags:
Country/language and semantic-equivalence review for localized variants:
Engine/product/API; model/version shown; search/tool configuration:
Session/personalization context; timestamp; round; run ID:
Collection state: valid | failed | blocked | unmeasured, and reason:
Raw-answer location; exact citation URLs and their source controllers:
Brand mention; suitable recommendation; qualifications; factual accuracy:
Owned citation; third-party citation; ordered position or unmeasured:
Finding, affected fact/page, proposed deliverable, uncertainty and retest:
```

### Count the denominator before calculating a rate

**20 questions × 4 engines = 80 planned cells per round. Two complete rounds = 160 planned observations.** Keep rounds explicit. If 76 of 80 planned cells yield valid answers, report valid coverage **76/80**, four failures separately and mention rate **named valid answers/76**. Do not silently count failed reads as zero mentions.

A valid response can still have an unresolved identity or label. For each metric separately retain positive, negative, unknown and not-applicable counts, with **labelled coverage/responses eligible for that metric**. Never count an unknown as a negative. With76 valid eligible responses,66 resolved mention labels and33 positives, report33/66 (**50% of resolved labels**),10 unknowns and66/76 labelled coverage;33/76 (**43.4%**) is only the observed-positive lower bound across all valid eligible responses. Report the upper bound if useful and explain selection/missingness rather than presenting the resolved subset as unbiased. The earlier named/76 example assumes all76 have resolved labels.

Show engine and intent/language cohorts before pooling. A pooled rate describes that chosen panel; it is not market share, all-buyer exposure, ranking probability or the chance a new page will be cited. “Below 25% means never heard of” is invalid. Citation occurrences, distinct cited URLs and answers with any citation have different denominators.

For a matched retest, preserve question versions, surface/configuration, market/language and repeat design. Save **stable positives, gained positives, lost positives, stable negatives and invalid/unmatched cells**, not just net mention movement. The ClipUtils example's 46→50 mentions with 15 losses/19 gains yields 31 stable positives and 34 changed presences; it does not isolate a content intervention's effect. Treat translations as reviewed intent equivalents, not necessarily identical market experiments.

**Done:** every result can be traced to a raw valid response, stated cohort and measurement definition. Every important finding has a justified action, exclusion or evidence gap. A changed answer supports investigation; it does not automatically prove which page edit caused it.

## Use CLEAR as an evidence summary

Use these labels to explain a diagnosis simply. Keep the detailed procedures and actual product task as the source of the decision.

| Category | Inspect | Result to record |
| --- | --- | --- |
| Crawlable | Intended public URL, actual provider identity/access, robots, host security and response | Exact access evidence or unavailable check |
| Legible | Useful answer in the received/rendered content, pricing/limits and appropriate accurate structure | Missing answer or verified readable facts |
| Entity | Correct identity, supported use, pricing, limits and factual consistency across relevant sources | Specific accurate/stale/ambiguous claim and source |
| Authority | Relevant independent references, exact cited publisher pages, real reviews and source gaps | Qualified evidence/contribution opportunity, not a DR quota |
| Recommended | Repeated suitable buyer questions and actual coded answers | Mention/citation/recommendation outcomes with valid denominators |

For each check use **observed pass, observed problem, untested, unavailable or not applicable**, with source/date, impact and next action. CLEAR's equal-weight 100 points are mathematically consistent but not disclosed engine weights. Its score bands, authority quotas, 12-month freshness rule and 25% boundary are author heuristics. A total must not hide an urgent defect or classify missing access as failure. A brand may be described through outside sources; passing technical checks alone does not establish product fit or recommendation.

Keep truthful facts consistent; platform-appropriate wording, languages and bio lengths can differ. Genuine community/video references and reviews should follow audience fit and current rules. Cosmetic date changes and manufactured mentions do not create useful proof. Root `llms.txt` and intended public Markdown remain required under this project's contract, regardless of any checklist score.

## Keep metric units and attribution explicit

| Observation | Unit and scope to retain | Different outcome it cannot substitute for |
| --- | --- | --- |
| GSC impressions/clicks | Report, search type, property/page/query aggregation, period and filters | Unique visitors, completed tasks or purchases |
| Bing/Google AI report | Current product/report metric definition, available columns, coverage and overlap | Every assistant's raw prompts or independent extra traffic |
| Manual/API AI panel | Valid question-engine-round answers, labels, exact sources and sample design | Representative market share or buyers reached |
| Bot/server request | Verified/claimed operator, URL/status/time and log/cache coverage | Unique humans, citations or referral visits |
| Analytics visit/user/session | Actual platform definition, source/medium, landing page, window and attribution rule | Successful file outputs, retention or payment |
| Tool/file result | Defined successful completion event, input/output/retries and attribution | People sent: one person can make many files |
| Signup/checkout/payment | Actual completed event, entitlement, billing units, refunds and cohort | Each other: checkout starts are not payments; one-time sales are not MRR |

The ClipUtils 26,417/6,888 example is approximately **3.835 times as many files**, not visitors. Preserve the chart's unit and cohort. The RemJobs weekly figures also require reconciling periods/definitions before reporting a ChatGPT traffic share. Author screenshots are observed displays, not independently audited private data.

For attributable arrivals retain the raw observed referrer and permitted campaign values, landing URL, time, source/medium and the project's stated first/last-touch or session rule. Separate observed, inferred and unknown attribution. Tagged links can be copied; app browsers can omit referrers; returning-user attribution depends on implementation. A loose AI-domain regex is a useful candidate grouping, not identity proof. Keep referral visits, successful actions, payment and buyer self-report as distinct evidence. Use external campaign tags deliberately; do not add acquisition UTMs to ordinary internal links.

## Compare changes without inventing causation

Before an intervention, save the exact content/release version, query/page cohort, primary intended outcome and review date. Record other changes, outages, demand/seasonality, confirmed update timing and publicity. Where useful, inspect several reasonably matched **untouched pages and pre-trends** over the same finalized periods. They can reveal a common change, not establish a randomized control or prove that the edited page had zero effect.

Separate the hypothesis from the observation:

```text
Hypothesis and smallest proposed change:
Baseline/query-page-market-device cohort and data completeness:
Released artifact/version/time and verified live behavior:
Comparison pages, selection rationale, pre-trends and shared events:
Follow-up period, actual outcome, gains/losses and alternative explanations:
Conclusion: improved | worse | no clear difference | too early | unmeasured
Next evidence/action, owner, and due review:
```

Use the existing monitoring pipeline to produce one supported artifact or a justified observe/no-change decision. A confirmed factual, access or checkout defect can be repaired promptly; a proposed measurement window is not a prohibition on fixing it.

## Recheck current reporting capability

At baseline and after a relevant provider change, open the actual report and save its checked date, available metrics, definitions, export/API support and limitations. Current [Google AI performance help](https://support.google.com/webmasters/answer/16984139) includes clicks, impressions and CTR, excludes non-Search Gemini app activity and overlaps Web reporting. Do not add both as disjoint traffic or freeze an older impressions-only screenshot as a product limitation. Read [Bing AI Performance](https://www.bing.com/webmasters/help/ai-performance-9f8e7d6c) for its actual citations/grounding definitions; grounding phrases are not necessarily user prompts.

If installed GumCLI does not expose that report, use an authorized native export and label it separately. A beta report absent for a property, a failed API read and a successful zero are different states. Record provider/interface/version where observable; do not fabricate a universal command for unavailable metrics.
