# Native apps and specialist branches

Read the relevant branch when the app has an App Store release, serves a real local business, sells physical products, exposes developer integrations, needs another market or domain, or requires a separately authorized paid-acquisition plan. These branches support stages 10, 13, 17 and 21. Keep the main research and verification sequence. Use [page families](page-families.md) for page selection and [backlinks and distribution](backlinks-and-distribution.md) for listings, editorial references and channel publication.

## Prepare an iOS or Mac App Store release

For the operating console URLs and ordered metadata/localization/test navigation, use [App Store Connect execution](research-and-distribution-recipes.md#app-store-connect-metadata-localization-and-experiments). Use [business and merchant console routes](research-and-distribution-recipes.md#local-business-and-merchant-console-routes) only when those later specialist branches apply.

Use the actual app, bundle record, supported devices, current build and target storefronts. Record which parts are draft, submitted, approved and publicly released. A working website or approved store metadata does not establish that the downloadable build works.

Before writing store fields, complete [App Store keyword candidate research](research-and-distribution-recipes.md#research-app-store-keyword-candidates-before-metadata): real task seeds → exact storefront/language/device suggestions → a small labeled sample of organic competing results → current capability/review evidence → selected/rejected/uncertain candidates. Autocomplete is not volume. The source's 100K-rating cutoff is not an Apple rule; public rating counts do not establish competitor downloads, app age, active customers or revenue. Preserve web and store evidence separately; a large incumbent can leave a useful specific task poorly served.

1. Research the store's actual buyer tasks and relevant competing results in the intended language and territory. Give the app name a clear connection to what it does without copying a rival or filling it with unrelated terms. Apple's current name limit is 30 characters.
2. Write a subtitle describing a supported benefit, audience or use case. Its current limit is also 30 characters. Count spaces and punctuation in both fields and inspect the actual App Store Connect validation.
3. Prepare the keyword field from relevant terms. The common shorthand is 30/30/100 for name, subtitle and keywords. Apple's product-page guide describes 100 characters for keywords, while its Connect field reference specifies 100 bytes. Count UTF-8 bytes for non-ASCII text and verify what Connect accepts. Separate terms with commas without adjacent spaces. Preserve spaces inside a multiword phrase when useful, for example `invoice,receipt,expense tracker`. Avoid duplicate words, unnecessary plural variants, app/company names already supplied and unauthorized competitor or trademark terms. Keep ordinary readable spaces in the name and subtitle. [Apple metadata guidance](https://developer.apple.com/app-store/product-page/) · [Connect field reference](https://developer.apple.com/help/app-store-connect/reference/app-information/platform-version-information/)
4. Show the real outcome in the first useful screenshot, followed by authentic app screens explaining the important capabilities. Check readability at the actual store/search size. Capture the supported device, locale and app version. A mockup must not claim an output or feature the build cannot produce.
5. Localize only markets the product can serve. Research native wording, check the translated interface and task, and review support, pricing and subscription terms. A translated keyword list alone does not establish local demand. [Apple search](https://developer.apple.com/app-store/search/)
6. Use the platform's review mechanism after a genuine successful moment. Ask neutrally and respect platform limits. Keep negative feedback possible; do not reward reviews or select only satisfied users. Follow current [Apple ratings and reviews guidance](https://developer.apple.com/app-store/ratings-and-reviews/).

Save current metadata, a proposed version with its rationale, the actual asset set, locale checks and the first-action test. Minimalist Screens is an optional Apple research/asset service. Compare its current coverage, limits and price with the missing task before signing up or paying. Its screenshot export support does not establish Google Play keyword coverage. [Six-rule source 092](https://x.com/tyd3n_/status/2125998027290677367) · [Minimalist Screens](https://minimalistscreens.com/en)

### Optional reviewed store-submission preflight

When static submission preparation is a missing capability, consult the sibling setup guide's [technical and store preflight](../../seo-tooling-setup/references/technical-and-store-preflight.md) for the reviewed App Store Compliance specialist and exact-revision/license/installation choices. It covers Apple and Google Play preparation; it supplies neither store-demand data nor an Apple approval service. Reading the reviewed procedure does not require an installer, hook, account connection or scheduled monitor. Select only the capability the release needs.

Start with the real app type, build/commit, target platforms/storefronts, exported metadata and current official rule behind each material finding. Preserve the source/configuration/dependency scope actually scanned, skipped or unreadable files, scanner/version and unresolved findings. Keep static observations separate from observed device/backend behavior and from a supplied readiness attestation. A source-code match or structurally valid privacy manifest does not prove runtime collection, SDK behavior, a reachable review backend or a working customer flow.

| Release evidence | What must be observed or left pending |
| --- | --- |
| Metadata and assets | Actual exported fields, locale/device/version, supported claims and screenshots matching the tested build. Keep the **100 UTF-8-byte Apple keyword limit** and actual Connect validation for non-ASCII terms; the reviewed helper counts characters and cannot replace this check. A failed URL HEAD check alone does not establish that a normal page fetch fails. |
| Review access and backend | A real clean-install login, any required review account/instructions, reachable backend, permissions and first useful action in the intended environment. Apply equivalent-login/payment requirements and exceptions to the actual business model, storefront and current official rule. |
| Privacy and account lifecycle | Accessible privacy/support information, declared data use compared with observed app/SDK behavior, required-reason API declarations, and an actual account-deletion flow where account creation is supported. A valid plist is a structural check, not proof that declarations are complete or truthful. |
| Purchase, restoration and entitlement | Actual permitted test evidence for purchase, restore/reinstall/account behavior, renewal/trial/cancellation terms and entitlement state, using the detailed journey below. Keep timing-, account- or environment-dependent cases pending when unavailable. |
| Final review package | Current build, truthful screenshots/notes, issue disposition and unresolved manual evidence. If investigating rejection, begin with the actual rejection letter and guideline rather than a generic severity score. |

The reviewed guard's `CLEAR`/exit 0 means no critical finding in what it scanned; high findings and unfinished manual checks can remain. Its release wrapper blocks critical/high findings and distinguishes incomplete scans. Report the actual tool verdict, scan coverage, manual evidence and remaining release decision separately. A JSON readiness record is an attestation until its linked evidence has been inspected. Do not turn either verdict into "Apple approved" or an approval promise. [Reviewed scan limits](https://github.com/mjmirza/app-store-compliance/blob/ad37ccff08d6aeb3d0eb7eeb8ab4e8145412eade/docs/WHAT-THE-SCAN-PROVES.md) · [Apple App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/) · [Apple privacy manifests](https://developer.apple.com/documentation/bundleresources/privacy-manifest-files)

## Test packaging and the web-to-store journey

Use a specific hypothesis for the icon, screenshot order, preview, onboarding or paywall. Inspect the current funnel before selecting it. A low-revenue app does not automatically have a packaging defect.

For a store experiment, retain the original assets, selected treatment, locale, exposure, start date and the platform's actual result. Apple's product page optimization can compare eligible icons, screenshots and previews. Review engagement and purchases after download before declaring the treatment useful. A more attractive listing can recruit poorly matched users. [Apple product page optimization](https://developer.apple.com/app-store/product-page-optimization/)

PPO is an eligible asset experiment, **not a title/subtitle/keyword experiment**. Inspect iOS/iPadOS/platform/account eligibility and alternate-icon binary requirements through the [ordered Connect test recipe](research-and-distribution-recipes.md#app-store-connect-metadata-localization-and-experiments); do not promise it for every Mac listing. Treat ordinary metadata changes as observational, with the old values, release dates, target storefront/localization, comparable period, exposure and concurrent publicity/product changes recorded. Retain actual confidence and inconclusive states rather than a seven-day winner rule.

A localization is complete only when the actual app/UI, first useful task, support and purchase/restore terms serve that market. Compare store exposure, product-page use, downloads, activation, payment, retention and refunds within consistent locale/storefront cohorts. A translated listing or a change in relative rating counts does not establish served demand, incremental downloads or a competitor's revenue.

For onboarding, complete the first supported task on a clean installation. Check the explanation, permissions, loading, empty/error states and useful result. Remove an unnecessary step only after confirming what users need to understand. A three-screen sequence or video is a test idea, not a required design. For a paywall, show actual price, billing period, renewal/trial terms and an understandable choice. Compare payment, retention and refunds rather than copying weekly prices or a large claimed discount. [Packaging source 135](https://x.com/PaulSolt/status/2123825679888269320)

Verify the complete acquisition path:

1. Open the relevant public web landing page on the intended device. Confirm that its promise matches the actual app and that the store or download button opens the correct app and territory.
2. Use supported campaign links or attribution mechanisms where appropriate. Preserve the original external source without tagging ordinary internal navigation as another acquisition. Record what cannot be joined across the website, store and device.
3. Inspect the live store page after release. Install or update the intended build where authorized, complete its first useful action and verify any purchase entitlement using the permitted test flow.
4. Where purchases support restoration, test restore after reinstalling and across supported device or account changes. Confirm that the correct purchase account restores its entitlement and that another account does not receive it incorrectly. For subscriptions, verify the displayed trial duration, renewal price and timing, cancellation route, and entitlement after cancellation or expiry using the permitted test environment. Record each tested build, environment and observed result. Keep unavailable store, account or timing-dependent tests pending with the reason; do not infer that they passed from a successful initial purchase.
5. Report web impressions/clicks, store-button clicks, store impressions/page views, downloads, successful use, payments, retained customers and refunds separately. A store-button click is not an install. A first download is not a paying retained customer.

For a directly distributed Mac app, use the corresponding download, installation, update, permission and first-action checks. App Store keyword fields do not apply to that download route. For Google Play, consult its own metadata and [listing experiments](https://play.google.com/console/about/store-listing-experiments/) instead of transferring Apple's limits. Save the released URL/build and tested funnel as completion evidence.

## Eligible business profiles and local search

Use local work only for a genuine eligible business. Collect its real services, public contact details, staffed offices or service-area model, operating hours, booking path and actual coverage. Read [Google Business Profile eligibility](https://support.google.com/business/answer/7039811) before creating or changing a profile. A global online app must not invent an office to obtain local exposure.

Inspect an existing profile before proposing another. Verify the real category, services, website destination, contact and booking details. Prepare current job photos and consented proof. Ask for honest reviews through a neutral process and respond without exposing customer details. Check [Google review rules](https://support.google.com/contributionpolicy/answer/7400114). Measure qualified calls, bookings and completed work separately from map views and sampled grid positions.

Check ChatGPT Business Hub only when the entity and market qualify. Read its current eligibility and available verification methods, search for the exact business and match its website and location. Reuse an existing claim or draft. Complete authorized verification and inspect the resulting profile before recording it as managed. Keep a submitted claim or pending review in that state. Some local listings may be claimable while adding a new local listing is unavailable; eligible online businesses have a different route. Correcting facts or claiming a profile does not purchase an independent recommendation. [OpenAI Business Hub instructions](https://help.openai.com/en/articles/20001635-setting-up-your-business-on-chatgpt) · [Source 001](https://x.com/ShenyuanNext/status/2129076781689053409)

Keep a Business Hub record with separate states for the entity match, eligibility, requested/verified ownership, managed profile, supported feeds, insights and any agent publication. The [official announcement](https://openai.com/index/introducing-businesses-chatgpt/), rechecked 6 December 2026, describes verified business information, product feeds and aggregated discovery insights. Its 19 November update expands agent eligibility for ecommerce and online service businesses outside the US. Recheck current help and account availability before acting; a matched business, a verified profile and permission to publish an agent are different facts.

| Available capability | Evidence and status to retain |
| --- | --- |
| Profile facts | Verified business identity, website/location where relevant, public facts, authorized manager and the exact fields/changes inspected. Preserve draft, submitted, pending review, verified and live states rather than assuming a claim is already published. |
| Supported product feed | Actual supported feed route and permissions, current product identifiers, pricing/currency and availability compared with visible landing pages and the real offer. Record submitted, accepted, rejected, pending and live evidence separately; feed acceptance does not establish a recommendation or sale. |
| Aggregate insights | Available aggregate mentions, website clicks and discovery topics with their date range, definition and export/screenshot evidence. Record privacy-threshold suppression, absent capability, unavailable access and successful zero as different states. Aggregate topics are not private individual conversations or an exact raw buyer-question panel. |
| Agent or other publishing | Current entity/market/product eligibility, granted permissions, data/action scope, configured/draft/review/live state and actual publication receipt. Keep publishing eligibility separate from profile correction or ownership. Verify the public experience only within standing authorization; profile access alone does not authorize new publication or expanded permissions. |

Use the insight definitions provided by the product. A mention is not a click; a website click is not activation, a booking or revenue. Add relevant observed topics to buyer research only after checking product fit, and keep the repeated raw-answer registry as its own measurement. Missing or suppressed data must not be filled with inferred zeros.

Choose among these nine local formats using real demand and evidence:

| Format | What the draft must establish |
| --- | --- |
| Service | The exact work, who needs it, process, limits, proof and a working enquiry action. |
| Service and town | Actual coverage and useful local facts that change the answer. Consolidate interchangeable location copies. |
| Real office | The genuine location, people or service, hours, access details and fitting profile destination. |
| Cost | Verified ranges or examples, assumptions, inclusions and factors that change the quote. |
| Best fit | Defensible criteria, fair alternatives and the publisher's commercial interest. Independent roundup inclusion is a separate editorial task. |
| Comparison | Equivalent dimensions, real tradeoffs, dated facts and a supported next step. |
| Answers | Repeated customer questions with useful direct explanations and relevant service links. |
| Calculator | Valid inputs, assumptions, tested results, limitations and a route to an actual quote. |
| Second language | Real language demand plus a supported enquiry and service journey in that language. |

Publish the smallest useful set, test the phone/call/booking path and verify live facts and appropriate markup. Add relevant local editorial references through the authority procedure rather than a directory blast. A model-generated city name or keyword combination is not evidence of distinct local service. [Nine-format source 149](https://x.com/BowTiedBills/status/2123186325675295074) · [HVAC example, source 150](https://x.com/bloggersarvesh/status/2123075784676090249)

For a bounded local investigation, complete this mini-audit before proposing a new page or activity schedule:

```text
Real business, eligibility evidence, service/office/service-area model:
Market/language and actual service coverage:
Existing profile URL, ownership/status, category and checked public facts:
Main service/area page and live query/results checked:
Gap 1 — exact observed evidence, affected customer task, useful correction:
Gap 2 — exact observed evidence, affected customer task, useful correction:
Gap 3 — exact observed evidence, affected customer task, useful correction:
Working call/form/booking path and actual test result:
Qualified-call/booking definition, measurement source, baseline and date range:
Selected improvement, owner, live verification and comparable follow-up:
```

Use the three gap fields for material observed problems; if fewer are found, say so rather than inventing the remainder. Business-supplied jobs, current price examples, guarantees and consented photos can provide original evidence. Track qualified calls, bookings and completed jobs with consistent definitions and periods; map views, sampled positions and a vendor's modeled traffic remain distinct. This is a compact application of the [local agency example](https://x.com/VengeonsP/status/2129124811452334547), not evidence that its partial-month growth, tool or internal links caused the result. Do not import mandatory posting/page quotas, a 90-day no-edit clock, service-keyword review requests or agency-sales outreach volumes into the organic workflow.

## Ecommerce categories, products and feeds

Start with the store's actual inventory and current results. Use a category for browsing intent, a product page for the particular item, and a guide for a genuine selection problem. The page's original contribution can be verified specifications, compatibility, measurement or buying help. A supplier description is insufficient evidence for an invented review.

1. Map categories, products, variants and important filters to existing URLs. Give an indexable filter combination its own page only when it answers distinct demand with useful inventory and facts. Design crawl, canonical and indexing controls together. A robots block does not let Google read a new `noindex` directive.
2. Make names, prices, currency, availability, delivery, returns and genuine reviews visible and consistent with the actual offer. Explain model identifiers and supported variants. Keep temporarily unavailable items truthful; redirect permanent removals only to a relevant equivalent, otherwise use an honest removal response.
3. Check menus, breadcrumbs, product/category links, archive pagination and load-more URLs. Verify that intended inventory and the answer appear in fetched/rendered content. Use [website and Search Console](website-and-search-console.md) for live access checks.
4. Add appropriate visible product facts to supported markup. If Merchant Center free listings apply, inspect the existing account/feed and current eligibility. Validate actual feed items and landing-page consistency, then retain accepted, disapproved and pending item states separately. A submitted feed does not establish a Shopping impression or sale.
5. Test a representative category-to-product-to-checkout path and the actual stock/payment entitlement behavior. Review organic landing revenue and refunds by meaningful cohorts. Use [monitoring and decisions](monitoring-and-decisions.md) for brand/nonbrand and page/query comparisons.

[Ecommerce source 110](https://x.com/noelcetaSEO/status/2125246229068022191) · [Google product structured data](https://developers.google.com/search/docs/appearance/structured-data/product) · [Merchant Center free listings](https://support.google.com/merchants/answer/9199328)

## Developer tools, SDKs and real integrations

Use this branch when a customer or agent should be able to integrate the product. Begin with the supported workflow and public documentation. Inspect installation, authentication, version, scopes, limits, example input, expected output and errors. In a clean permitted environment, complete the documented quickstart and retain the actual result. If execution or credentials are unavailable, deliver the corrected procedure or test plan and label it untested. Documentation that merely sounds agent-friendly does not prove a working integration.

An SDK, MCP server or Slack app should provide useful product capability. Before implementing one, specify the actual task, data exposed, required permissions and account model. When testing is in scope, verify a supported read/action, an expected failure and the intended install/connection path. Keep private routes and secrets out of public discovery material. Then prepare accurate documentation and registry details, verify the registry's actual eligibility and terms, and inspect its published entry and working destination. Submission or approval is separate from use and customer value.

For Slack Marketplace, check current requirements for meaningful Slack utility, real workspace use, installation and review. Avoid sign-in-only or artificial-install approaches. For MCP directories, check price, ownership proof, supported transport and actual server details before submission. A paid registry listing remains a paid distribution choice and is not guaranteed authority or AI visibility. [Slack requirements](https://docs.slack.dev/slack-marketplace/slack-marketplace-app-guidelines-and-requirements/) · [MCP registry documentation](https://modelcontextprotocol.io/registry/about) · [Source 128](https://x.com/tarasshyn/status/2124146651530994087) · [OpenAEO developer-only branch](https://github.com/wespreadjam/openaeo)

## Localization and migration

For a new market, collect native buyer wording and live local results. Confirm that the product, support, legal terms, currency and conversion path serve that market. Map equivalent content and supported language URLs, then test navigation, canonical and hreflang relationships. A translated keyword list or a country name alone does not justify a new page. Retain the locale's actual useful action and outcomes. [Google localized versions](https://developers.google.com/search/docs/specialty/international/localized-versions) · [Market-specific research, source 120](https://x.com/NicholasDulait/status/2124587828633903541) · [Local research, source 151](https://x.com/VengeonsP/status/2123050782052262069)

For a domain, CMS or path migration, first record the reason, current useful URLs, actual search/landing baselines, important links and rollback path. Map equivalent old and new destinations. Verify redirects, canonicals, internal links, sitemap, language relationships, analytics and product actions on the intended release. Inspect the live responses afterward and monitor both domains/paths. Preserve unaffected routes where practical. A prettier slug, low traffic alone or the presence of WordPress is not sufficient migration evidence. [Google site moves](https://developers.google.com/search/docs/crawling-indexing/site-move-with-url-changes) · [Bundled migration case, source 145](https://x.com/fba/status/2123019249237037501)

## Paid acquisition and service offers

Keep ad spend at $0 for the organic workflow. Prepare a separately budgeted plan only when requested. Before any launch or paid account action, identify the buyer, actual offer, platform eligibility, creative/landing page, attribution, permitted spend, cost ceiling, success measure and stopping condition. Verify the working conversion path first. Use current official terms rather than prices or rollout claims from a social post.

| Option | What a separate authorized test must distinguish |
| --- | --- |
| Apple Ads | Paid store placement, organic store search, listing conversion and retained paid acquisition. Use current [Apple Ads](https://ads.apple.com/) guidance. |
| ChatGPT ads | Actual campaign eligibility, spend, tagged referrals, activation and payment. Ads do not buy the answer's independent recommendation. [Availability](https://help.openai.com/en/articles/20001245-ads-manager-availability) · [Campaign setup](https://help.openai.com/en/articles/20001210-creating-campaigns-for-chatgpt-ads) · [Ads and answers](https://help.openai.com/en/articles/20001047-ads-in-chatgpt) · [Sources 133/134](https://x.com/IndianAppGuy/status/2123990146294947915) |
| Google Search, Shopping or AI Mode advertising | Current market/campaign eligibility, actual search terms, costs and completed conversions. Long question wording does not identify AI Mode traffic. [Google Ads help](https://support.google.com/google-ads/) · [Source 119](https://x.com/noelcetaSEO/status/2124667589078990925) |
| Paid creators or UGC | Disclosed sponsorship, original lawful assets, truthful stories, view validity, fair payment/caps and attributable retained customers. A paid creator campaign is paid acquisition even when its posts circulate outside an ad manager. [Source 155](https://x.com/singhscales/status/2121651702755455366) |
| Paid directory, editorial or managed SEO offer | Exact deliverable, target, price, editorial control, link qualification, account permissions and live receipt. Use [backlinks and distribution](backlinks-and-distribution.md). |

Reject fabricated personal journeys, planted endorsement questions, fake engagement, evasion accounts and efforts to bypass advertising restrictions. An unexplained revenue chart or cheap click rate is insufficient evidence for a campaign budget. Keep approvals, pending reviews, live campaigns and measured return separate.
