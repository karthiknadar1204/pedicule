> Dated research assessment from 6 December 2026. This records what was read and checked during research, not actions performed for a new project. Private snapshots and development fixtures named below are provenance, not required installed dependencies. Use the current routed procedures in [the refinement map](../../references/recent-refinements.md) for execution; required `llms.txt` and public Markdown remain required.

# Query filters and opportunity decisions — 6 December 2026

Read-only review of the two pasted filters. No Search Console reads, app edits, skill edits or schedules were performed.

## What the patterns mean

The first pattern finds English query openings in the supplied word list. It is valid in Search Console RE2. Default GSC regex matching is case-insensitive, so missing `(?i)` is not a UI bug. It does not include every question opener (the existing skill includes `had`) and does not detect search intent or an AI source. The literal word boundary prevents matches on words like howl/what3words; native-language research needs other expressions.

The second pattern, `^(\S+\s){4,}\S+$`, finds at least five non-whitespace tokens when separators are one whitespace each. It is a word-count filter, not a question filter. A more whitespace-tolerant equivalent for the same anchored inventory is `^(?:\S+\s+){4,}\S+$`. Both deliberately reject leading/trailing whitespace in this form. Normalize an exported dataset deliberately or adapt boundaries after observing real strings.

Source: https://support.google.com/webmasters/answer/17011165 documents RE2, default partial/case-insensitive matching, filtering procedure, and query-filter/privacy effects.

## Actual fixture execution

`regex-check.go` tests the supplied question expression (with `(?i)` to emulate GSC's default), the supplied five-word expression and the normalized separator variant. 39 match checks and three JSON round trips passed on an already-installed Go1.27.3 SDK; no Google request occurred. The default Go1.25 invocation failed to find its regexp package; the separate existing SDK with an isolated task cache ran successfully. No software was downloaded/installed.

## 467 impressions and zero clicks

This identifies an observed query worth investigating, not necessarily a missing page. Record query/page/date/search-type/country/device, inspect position and current results, and establish the task and product fit. The page may already answer it, may be poorly positioned, may receive a result format that satisfies the search without a click, or may be a mismatch. The shared-tab phrase is plausibly a troubleshooting request; a source-specific inspection must establish its actual intent.

Choose existing-page correction, relevant answer/section, internal navigation, a distinct useful page, evidence collection or no change. Publishing a page merely because a long phrase has zero clicks is not justified. Source: https://developers.google.com/search/docs/fundamentals/ai-optimization-guide warns against separate pages for every variation primarily to manipulate visibility.

## Practical record for later skill refinement

At existing stages5/7/18 retain: matched query+actual landing URL; branded/nonbrand/uncertain classification; available finalized cohort; current intent and results; known answer gap; product/task fit; proposed minimal deliverable; original proof; next useful action; success measure and review date. Preserve all20existing filter families and add the five-word variant explicitly near the word-count family when the user requests a skill update. A main-stage requirement already mentions it, but the installed reference's printed word-count patterns are4+,8+,10+; the5+variant should be made discoverable without deleting those.
