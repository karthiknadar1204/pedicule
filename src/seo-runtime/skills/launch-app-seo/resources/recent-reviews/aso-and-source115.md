> Dated research assessment from 6 December 2026. This records what was read and checked during research, not actions performed for a new project. Private snapshots and development fixtures named below are provenance, not required installed dependencies. Use the current routed procedures in [the refinement map](../../references/recent-refinements.md) for execution; required `llms.txt` and public Markdown remain required.

# App Store keyword triage and Illyism source 115

Reviewed 2026-12-06. Read-only research: no skills changed, account connections, installations, payments, store edits or submissions.

## Two separate inputs

1. The supplied 15-minute ASO passage (review-time private source; not a runtime dependency) proposes 20 seed words, App Store autocomplete, checking five leading apps, excluding a term if all five have 100K+ ratings, then distributing terms across name/subtitle/keyword fields. It was pasted by the user; no separate publication URL was supplied.
2. [Illyism's linked post](https://x.com/illyism/status/2123675279210242167) is our **already archived source 115**: an SEO skill-pack and hosted-MCP catalogue. It is not the source of that App Store passage, and it is not a new dataset/security-hardening instruction.

## ASO: useful idea, with important boundaries

ASO means helping the right people find and choose an app **inside the App Store**. A website's Google keyword report is a separate channel. GumCLI's Search Console reporting does not expose App Store search queries or change store metadata.

| Tactic | What we can actually conclude | How we should use it |
| --- | --- | --- |
| Write 20 words a customer would type. | A quick brainstorm, not validated demand. Twenty is a starting quantity, not a requirement. | Start with the app's real task, audience, supported outcome and relevant synonyms; retain the source of each candidate. |
| Check App Store autocomplete. | Apple's search hints help users formulate searches. A visible hint is a useful candidate, **not a monthly search-volume count**, conversion forecast or guarantee of stable demand. | Record exact suggestion, storefront/language/device and date. Check which task the actual results satisfy. |
| Inspect the top five results. | A practical small sample. The result set can contain ads and different kinds of content, and changes with the market and query. | Distinguish organic competing apps from ads and unrelated results; record the exact apps and observed positions. |
| Skip if all five have 100K+ ratings. | An author's competition shortcut, **not an Apple rule or a universal impossibility threshold**. Large incumbents can signal demand while leaving a specific task poorly served. | Consider relevance, specialization, product quality, pricing, current updates and unmet needs. Use rating count as one competition clue rather than automatic rejection. |
| Keep searched, uncrowded words. | Sensible objective, but this procedure has not measured either quantity precisely. | Label demand/competition evidence and unknowns. Prefer a specific relevant task we can satisfy over a generic term with attractive numbers. |
| Put the strongest term in the name, next in the subtitle. | Clear descriptive metadata can help relevant discovery; this does not guarantee a rank or require stuffing an exact phrase ahead of the brand. | Use a distinctive readable name and truthful supported benefit. Fit the real brand rather than copying a rival. |

Apple documents text relevance and user behavior, including downloads, ratings and reviews, as search considerations, and supports natural-language search. It does not publish an age-to-rank formula or a 100K-rating entry barrier. A rating is not a written review; either count differs from downloads, current download rate, active customers and app age. Competitor downloads are not established by their public rating count; third-party estimates must retain provider/date/market and uncertainty. [Apple's current search explanation](https://developer.apple.com/app-store/search/).

## Verified metadata rules

- **Name: up to 30 characters. Subtitle: up to 30 characters.** Count spaces and punctuation and inspect the real App Store Connect validator. Preserve readable spaces. [Apple product-page guidance](https://developer.apple.com/app-store/product-page/).
- **Keywords have a live documentation discrepancy:** Apple's product/search guidance says **100 characters**, while the [Connect platform-version reference](https://developer.apple.com/help/app-store-connect/reference/app-information/platform-version-information/) says **100 bytes** and terms longer than two characters. Use the stricter UTF-8-byte check, then actual Connect validation, especially for non-ASCII languages. ASCII characters consume one byte; other scripts can consume more. Do not advertise an unqualified 100-character allowance for every language.
- Separate keywords with commas **without spaces adjacent to those commas**. Spaces *inside* a meaningful multiword phrase are allowed. Avoid repeated words, unnecessary singular/plural duplicates and filler. Do not repeat the app name, subtitle/category terms or company name simply to fill the field. Apple's current search guidance specifically covers overlap with name, subtitle and category; the Connect reference also excludes duplicated app/company names. [Apple keyword guidance](https://developer.apple.com/app-store/search/).
- Do not include unauthorized trademarks, competing app/company names, unrelated terms or misleading claims. The rule is not “only the hidden keyword field must be honest”: name, subtitle, screenshots, previews, descriptions and other metadata must describe the actual experience. Purchase requirements must be clear. [App Review Guidelines 2.3 and 2.3.7](https://developer.apple.com/app-store/review/guidelines/#accurate-metadata).
- Research each intended language and storefront separately. Metadata localization and binary/UI localization are distinct; translated metadata does not prove the app, support or purchase journey serves that language. App Store Connect: **Apps → chosen app → language menu → add supported language → enter localized version metadata → Save**; review shared App Information separately. [Apple localization procedure](https://developer.apple.com/help/app-store-connect/manage-app-information/localize-app-information/).

Example only, for a hypothetical shelf that actually supports these tasks:

```text
Name:       Coco Shelf
Subtitle:   Move copied files between apps
Keywords:   clipboard,drag,paste,screenshot
```

This is a format example, not a validated keyword recommendation. It avoids repeating name/subtitle terms in the hidden field; whether each keyword is relevant still requires the actual app evidence.

Local counting example (no accounts or services):

```bash
python3 - <<'PY'
name = 'Coco Shelf'
subtitle = 'Move copied files between apps'
keywords = 'clipboard,drag,paste,screenshot'
print({'name_characters': len(name), 'subtitle_characters': len(subtitle),
       'keyword_characters': len(keywords),
       'keyword_utf8_bytes': len(keywords.encode('utf-8'))})
assert len(name) <= 30 and len(subtitle) <= 30
assert len(keywords.encode('utf-8')) <= 100
assert all(k == k.strip() for k in keywords.split(','))
PY
```

These checks catch basic lengths and comma-adjacent spaces. They do not validate Apple's whole Unicode counting behavior, relevance, trademark permissions, truthful claims or approval.

## A simple complete workflow

1. **Choose the release path and market.** App Store iOS/Mac releases use the store branch. Direct-download Mac apps use their website, installer and first-use journey; App Store keyword fields do not apply. Record app/build, language, storefront, buyer and supported task before research.
2. **Use the 15-minute exercise as initial triage.** Collect seed words, exact suggestions and five relevant competing results in the chosen market. Save promising, rejected and uncertain candidates with reasons. Do not convert missing data into zero demand or competitor review counts into search volume.
3. **Deepen the most relevant candidates.** Read competitor pages, current review complaints and actual capabilities. A large review archive can reveal old problems that have since been fixed; verify the current version and review dates. Ask whether our app offers a defensible specific benefit. Retain a short list that maps to real supported tasks.
4. **Prepare one coherent listing per selected locale.** Write readable name/subtitle, nonduplicative relevant keywords and truthful supporting copy/assets. Check characters, UTF-8 bytes, actual Connect validation and metadata overlap. Save the old version and the reasoning for each proposed change.
5. **Make the visible promise easy to understand.** Lead with a real useful outcome in screenshots, then demonstrate supported features and clear purchase terms. This serves store-page conversion; it does not prove a keyword-rank increase.
6. **Release through the normal submission process.** Use [App Store Connect](https://appstoreconnect.apple.com/apps), select the actual team/app/version, save drafts and keep draft, submitted, approved and publicly released distinct. Editability depends on field, version and status; do not promise instant unrestricted daily keyword/title changes. Verify the released listing matches the correct build and locale.
7. **Measure discovery separately from successful use.** Keep store exposure, product-page views, first downloads, activation, payment, retention and refunds distinct. Compare consistent markets and periods and retain release dates. An ordinary metadata before/after comparison is observational: seasonality, publicity, competitors and product changes may contribute.
8. **Test one clear packaging hypothesis when eligible.** Apple's Product Page Optimization compares icons, screenshots and app previews, **not title/subtitle/keyword alternatives**. Its published flow is aimed at iOS/iPadOS; do not promise that every Mac listing supports it. Tests may have up to three treatments, require appropriate review, run one at a time up to 90 days and can remain inconclusive. Alternate icons need to be in the published binary. Review actual confidence/results and downstream outcomes; no universal 7-day winner. [Apple PPO guidance](https://developer.apple.com/app-store/product-page-optimization/) and [Create Test instructions](https://developer.apple.com/help/app-store-connect/create-product-page-optimization-tests/create-a-test/).
9. **Review and repeat when evidence warrants it.** Keep what works; change unsupported promises or a documented weak step. Low sample size is a reason to retain uncertainty, not to declare an uplift. Keep web SEO research alongside store research rather than merging their keyword datasets or attribution.

## What our installed skills already cover

File references below were inspected locally, with one-based lines as observed on 2026-12-06. No edits were made.

| Existing coverage | Exact evidence | Actual addition from this passage |
| --- | --- | --- |
| Store-specific buyer/competitor research; name/subtitle limits; keyword bytes/characters, commas, duplicates; truthful screenshots; localization | [native-and-specialist-branches.md](../../references/native-and-specialist-branches.md), especially lines11–18 and28 | Mostly reinforcement. Add the explicit small autocomplete/organic-result candidate worksheet, if requested later. |
| Assets, hypothesis-led testing, clean install, paywall/restoration and separate outcomes | [native-and-specialist-branches.md](../../references/native-and-specialist-branches.md), lines36–52 | Explicitly reject 100K-rating cutoffs and clarify that ratings/reviews/downloads/app age are distinct clues. |
| Actual Connect navigation, localization, local byte-count example, draft/review/released states, experiment setup and unsupported-platform boundary | [research-and-distribution-recipes.md](../../references/research-and-distribution-recipes.md), lines102–128 | Explicitly say title/subtitle/keywords are outside PPO asset tests; keep a metadata-change log for observational reviews. |

The existing procedure already avoids most of the shortcut's omissions. The passage should refine the research entry point, not replace the full research, truthful listing, release and measurement process.

## Source 115: actual content, image and repository scope

The archived post advertises an open SEO stack: skill files, a chained-workflow article, video/transcript access, AI-visibility tracking and a tool directory. Its install command is `npx skills add Illyism/seo-skills`. This report **did not run it**. Archived complete post (review-time private source; not a runtime dependency).

Its one archived image was visually inspected: a **GitHub repository social-preview card** headed `Illyism/seo-skills`, with the then-advertised 30-skill description and repository statistics. It contains no extra tutorial, keyword tactic or hidden deployment instruction. Those statistics are historical display values, not evidence of effective SEO. Viewed image (review-time private source; not a runtime dependency).

The current [repository README](https://raw.githubusercontent.com/Illyism/seo-skills/main/README.md) lists **32 named workflows** in five groups: technical/research/on-page; AI search; links/directories; content/distribution; copywriting. They cover GSC, ongoing checks, audits, focused sprints, competitor/SERP research, proof, comparisons, internal links, migrations, title/page refreshes, crawler protection, buyer questions, AI scans/reports, coverage gaps, community drafts, listings/outreach, writing/visuals/video/PR, shipped-change content and customer research/copy. Six example chains combine these jobs. Four optional hosted MCP routes supply GSC/commercial LinkDR tools, AI visibility, transcripts and directory actions. Installing instructions does not connect those services, establish permissions or make their hosted data free. Headline/post counts of30, README32 and the blog's “Browse all36” label differ; these are snapshots/catalogue labels, not a verified count of new capabilities.

The separate [linked walkthrough](https://il.ly/blog/seo-skills) describes chaining instructions and producing concrete reviewable work. Its recipes also contain vendor promotions and ranking/timing/DR targets; these remain proposals, not reproducible guarantees.

Our setup already preserves **all 32 labels with exact upstream files** in [illyism-catalog.md](../../../seo-tooling-setup/references/illyism-catalog.md). It also preserves the four services in [mcp-connections.md](../../../seo-tooling-setup/references/mcp-connections.md) and exact provider routes/first-read boundaries in [provider-execution-recipes.md](../../../seo-tooling-setup/references/provider-execution-recipes.md). The [selective source-review/install/load recipe](../../../seo-tooling-setup/references/provider-execution-recipes.md) records a revision, reads chosen files, pins the reviewed installer/revision, avoids collisions and verifies what loaded. The launch skill's [review coverage](../../references/review-coverage.md) explicitly routes source115/156 there.

**Practical use:** when one job is missing, select and read that specialist, reuse our product facts and existing authorized data, and produce a reviewable artifact. Use GumCLI for an already working GSC connection. Add a hosted MCP only for a real missing capability after checking current scope/cost. Do not mass-install the catalogue, buy ranking credit, publish community replies, submit listings or create recurring jobs merely because the source recommends them. This source mostly reinforces the existing workflow; it is not a reason to discard it or claim32 newly installed skills.
