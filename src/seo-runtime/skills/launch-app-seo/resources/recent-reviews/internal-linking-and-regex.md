> Dated research assessment from 6 December 2026. This records what was read and checked during research, not actions performed for a new project. Private snapshots and development fixtures named below are provenance, not required installed dependencies. Use the current routed procedures in [the refinement map](../../references/recent-refinements.md) for execution; required `llms.txt` and public Markdown remain required.

# Internal-linking and question-query tactic review

Checked 6 December 2026. This is a read-only review of the source prompt summarized in the parent task: three months of Search Console data; queries in positions 1–10 as anchor candidates; positions 4–15 as priorities; a post scan proposing a maximum of 3–5 contextual additions; skip headings, openings, existing links, self-links and repeated targets; preserve sentences; approval table, CMS/MCP editing, change log and rollback. No private API data, CMS access, publication, installs or skill changes were performed.

## Verdict in plain words

This is a useful way to find places where an existing article could help readers reach another relevant page. Search Console helps discover wording people already use. An agent can propose links; the site's real editor or repository applies them. The useful new operational detail is a small reviewable patch with a reversible record. The numerical ranking and link-count rules are triage choices, not a proven ranking formula.

Google's [link guidance](https://developers.google.com/search/docs/crawling-indexing/links-crawlable) supports crawlable `<a href>` links, descriptive natural anchors and relevant internal navigation. It says important pages should receive an internal link and supplies no magic ideal link count. This does not establish that a page averaging positions 4–20 is one small edit from the top, or that it no longer needs useful external references. Content, relevance, competition and technical problems may still be the real limitation.

## Keep, refine and reject

| Source idea | Assessment |
| --- | --- |
| Three-month Search Console view | Useful baseline for an established site, provided date, search type, country/device and query/page scope are saved. A new site may have too little data; use real product/research evidence instead of inventing query rows. |
| Use positions 1–10 for anchors | Treat the actual queries as vocabulary candidates. A ranking query is not automatically good anchor text for every sentence. Choose a natural existing phrase that accurately describes the target. Keep brands, navigational terms and irrelevant intent separate. |
| Prioritize positions 4–15 or 4–20 | Reasonable optional investigation buckets. They are aggregate observed positions, not fixed live ranks or evidence of an imminent breakthrough. Preserve which bucket and scope were used; do not silently switch between source ranges. |
| Add 3–5 links per post | Use this as a maximum editing budget if selected, never a minimum or Google requirement. Zero additions is a correct result when no useful existing phrase fits. |
| Skip headings/openings, already-linked text, self-links and duplicate targets | Good conservative rules for this pilot. Headings/openings are editorial exclusions here, not universal Google prohibitions. Parse actual content blocks and existing anchors; a raw regex replacement across HTML/Markdown can corrupt them. |
| Do not rewrite sentences | Keeps this experiment narrow. Add markup around the exact existing phrase; if that makes a misleading or awkward anchor, skip it. Do not silently rewrite copy to satisfy a link quota. |
| Approval table before CMS/MCP edits | Good separation of proposal and publication. In this read-only task return the table/diff only. A later execution uses the user's actual authorization and the selected writer's supported contract. |
| Changelog and rollback | Keep exact before/after revision, block/paragraph, anchor and canonical target. Restore only the introduced changes when appropriate; first re-read the current document so rollback does not erase intervening edits. |
| Monthly introduction but weekly rerun | Clarify the operation: weekly observation can inspect new evidence, while a monthly maintenance review may propose another patch. Neither means automatically relinking the same pages every week. Scheduling still requires a separate request and a verified runner. |

## What is already in our installed skill

Read the current files under `review-time private artifact`:

- `references/query-filters.md` already contains **20 RE2 filter families**, including question openings, yes/no questions, instructions and comparisons; exact UI navigation; API `includingRegex`/`excludingRegex` examples; JSON backslash guidance; market/language limitations; and inspected query/page decisions. It explicitly says a long or imperative query does not identify an AI-origin search.
- `references/content-and-distribution.md` already records incoming/outgoing links in the brief, calls for descriptive contextual links and preserves existing useful sections. Its publication procedure requires a reviewable change and live checks. It rejects fixed exact-match/link-count quotas.
- `references/monitoring-and-decisions.md#save-a-gsc-shortlist` already saves a three-month optional investigation view, with positions above 10 and no worse than 20, then inspects actual landing pages and intent. That range differs from this source's chosen 4–15 bucket; both are selectable research cohorts, not contradictory engine rules.
- `references/gumcli.md` already distinguishes reporting from writing and warns that positions 5–20 are review filters, not a page-one promise. It includes nested Search Analytics request bodies and separates empty results from failed access.

The practical refinement worth adding later is an explicit internal-link proposal table, body-only patch restrictions, current-revision check and surgical rollback. We do not need another question regex family or a new ranking guarantee. No skill was edited in this review.

## A concrete small pilot

The following bounds are a proposed workload, not thresholds proven to improve rankings:

1. **Save the baseline.** In [Search Console](https://search.google.com/search-console/), select the actual property → Performance → Search results. Choose the latest complete three-month window and record filters. Export useful query-plus-page evidence through the UI or authorized GumCLI read. Keep source data/private property details in the project's private record.
2. **Pick two real destination pages.** Inspect buyer relevance, live content, canonical/indexing state and current result formats. Use the selected position bucket only to shortlist. A target with a broken core action or wrong intent gets that problem fixed first.
3. **Select up to five existing source posts.** Read the entire relevant sections. Prefer a genuine next question the destination answers. Record current revision and all existing targets. Skip absent, private, out-of-scope and already-linked cases.
4. **Propose at most two links per source post** for these two targets, at most ten additions across the pilot. Do not force either target into every post. Preserve the source prompt's conservative heading/opening exclusions and avoid any existing anchor/code/preformatted content.
5. **Return the table and diff before writing.** Include the exact sentence and exact anchor span, not just a list of keywords. A row with no safe span is a skip with a reason.
6. **When an edit is authorized, re-read the current revision.** Apply through the actual CMS/repository adapter; use its revision/conditional-update support where available. If content changed, regenerate the proposal for that block instead of overwriting the whole old post.
7. **Verify the delivered page.** Check that rendered visible sentence text is unchanged, only approved anchors were inserted, target links resolve to the intended public canonical pages, and assets/layout/existing links still work. Maintain the required corresponding public Markdown and `llms.txt` inventory where affected. Save the actual production revision and a screenshot or inspectable diff.
8. **Record outcomes rather than immediately repeating the edit.** Check availability after release. Later compare the same finalized query/page/country/device/search-type cohort; inspect useful navigation and product actions too. External changes and small samples limit causal conclusions. No fixed waiting period guarantees enough evidence.

Suggested proposal record:

| Source URL + revision | Exact existing sentence/paragraph | Exact anchor span | Destination canonical + supported answer | Current query/page evidence + filters | Reason / skip | Before/after change + state |
| --- | --- | --- | --- | --- | --- | --- |
| Actual source and current revision | Verbatim existing body text | Unmodified contiguous phrase | Exact target and why this paragraph's reader needs it | Saved dated export row or explicitly absent data | Concrete contextual usefulness or exclusion | Proposed, approved, edited, live-verified or rolled back; actual revision/diff |

One semantic target per source page, no self-link, no nested anchor and no arbitrary exact-match requirement. Keep the actual source/target graph and versioned receipts so reruns propose only new justified work. If the writer cannot preserve the rich-text structure or detect concurrent changes, return an editable draft/diff for the established release process instead of a blind full-body replacement.

## One tested, copyable English question filter

This is **the existing skill's question-openings pattern**, not a new semantic classifier:

```regex
(?i)^(?:who|what|when|where|why|how|which|can|could|should|would|will|do|does|did|is|are|was|were|has|have|had)\b
```

Use the [official regex UI procedure](https://support.google.com/webmasters/answer/17011165): Performance → Search results → **+ Add filter → Queries → Custom (regex) → Matches regex**. Paste the pattern alone, with no slash delimiters/backticks, then Apply. Keep the intended dates and market/device filters. Inspect a real matched row, open its Pages view and read the actual destination before recommending an edit.

Google documents RE2, partial matching by default and case-insensitive matching by default. Here `^` deliberately requires a question opener; `(?i)` makes that intent explicit for reuse; `\b` prevents prefixes such as `howl` from matching `how`. RE2's ASCII word boundary is unsuitable as a universal multilingual question detector. This filter deliberately excludes leading-whitespace, request-style and non-English examples; use the separate existing request/language branches for them.

Local Go RE2-compatible execution passed **24 positive/negative fixtures** and a JSON encode/decode round trip. See `question-regex-test.go` and `question-regex-results.json` beside this report. No Search Console request was made.

| Should match | Deliberately excluded |
| --- | --- |
| `how do i copy a screenshot on mac` | `best clipboard app for mac` |
| `What is a clipboard shelf` | `show me a photo editor` — use the separate request filter |
| `does magnify remove backgrounds` | `my app does not open` — a troubleshooting question in meaning, not this opening form |
| `is the download safe` | `whatsapp desktop clipboard`, `howl audio editor`, `what3words app` |
| `how's this different` | Hindi/Spanish questions — research their actual language patterns separately |

For an API JSON request, use Google's [Search Analytics contract](https://developers.google.com/webmaster-tools/v1/searchanalytics/query) and an encoder: the operator is `includingRegex`, and the string source needs `\\b` to preserve the boundary. The API returns top rows subject to limits; the filtered table is not every query in the market. Never call the question filter an “AI query detector.”

## Why low clicks do not automatically mean “add an FAQ”

[Search Console's definitions](https://support.google.com/webmasters/answer/7576553) distinguish clicks, impressions, CTR and average position. Its [position explanation](https://support.google.com/webmasters/answer/7042828?hl=en) describes an aggregate of the topmost observed results; it is not a stable rank for every searcher. Low CTR may reflect position, the intent mix, result features or the page's title/promise. Inspect those first.

If the actual page lacks a useful answer to the question, add the supported answer in its natural task section, a short visible FAQ, a comparison or a demonstration as appropriate. If it already answers well, another FAQ block may add nothing. If the page serves a different intent, change the mapping or select the right page instead of inserting unrelated questions.

Current status matters: Google's [documentation changelog](https://developers.google.com/search/updates) says FAQ rich results stopped appearing on **7 May 2026** and the documentation was removed on **15 June 2026**. The older 2023 government/health restriction is historical, not the current opportunity. Useful question-and-answer content can remain; FAQPage markup does not restore the retired search appearance or guarantee assistant citations.

## GumCLI's exact role

GumCLI reads the authorized GSC query/page evidence and stored URL-inspection data. It does not turn a read-only reporting grant into CMS write access, publish an article or edit links. The agent interprets the data and produces the table/diff; a separately connected, appropriately scoped CMS/MCP or repository tool applies an authorized change. Tool names and rich-text schemas must come from that actual writer. A CMS connection alone does not prove draft/publish/revision/rollback support, and no universal MCP `update_post` command should be invented.
