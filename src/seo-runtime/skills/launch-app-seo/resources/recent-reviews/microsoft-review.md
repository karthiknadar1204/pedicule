> Dated research assessment from 6 December 2026. This records what was read and checked during research, not actions performed for a new project. Private snapshots and development fixtures named below are provenance, not required installed dependencies. Use the current routed procedures in [the refinement map](../../references/recent-refinements.md) for execution; required `llms.txt` and public Markdown remain required.

# Microsoft retail AI-discovery guide: source check

Checked **6 December 2026**. Read the supplied Alex Groberman text as source material; followed none of its promotional/reply CTAs. Reviewed Microsoft's PDFs with complete text extraction and visual inspection of relevant diagrams/checklists. No skill edits or account actions.

## Official sources and versioning

- [Official landing page](https://about.ads.microsoft.com/en/blog/post/january-2026/from-discovery-to-influence-a-guide-to-geo), dated **6 January 2026**. The older `.../from-discovery-to-influence-a-guide-to-aeo-and-geo` page redirects here. Its current title uses GEO alone.
- [Original official AEO/GEO PDF](https://about.ads.microsoft.com/content/dam/sites/msa-about/global/common/content-lib/pdf/from-discovery-to-influence-a-guide-to-aeo-and-geo.pdf), still available: 16 physical PDF pages; numbered content ends at 15, with a blank final page.
- [Current official GEO PDF](https://about.ads.microsoft.com/content/dam/sites/msa-about/global/common/content-lib/pdf/from-discovery-to-influence-a-guide-to-geo.pdf), reached through the landing page's [download redirect](https://aka.ms/ads/AeoGeo): also 16 pages. Extracted text has **zero AEO occurrences**; its p4 definition and p6 diagram remove the AEO branch. The practical p12–14 checklists remain substantively the same.

The original file's metadata is December 2025 and the current file's metadata March 2026. Metadata does not establish the public revision date. Do not call this a newly released December guide or treat the old terminology distinction as Microsoft's current universal taxonomy.

## Page-level check against the pasted article

Page numbers below are the printed numbers, matching physical PDF pages.

| Location | Verified content and scope |
| --- | --- |
| Original p4 | AEO emphasizes assistants finding/understanding/presenting answers; GEO emphasizes discovery, credibility and authority. Current p4 retains GEO only. |
| p5 | Browser/assistant/agent capabilities overlap. |
| Original p6 | SEO foundations continue; its jacket examples distinguish keywords, detail and credibility. Current p6 drops AEO. |
| p7 diagram | Combines knowledge, page information and user context; includes freshness, relevance, query fan-out and response citations. |
| p8 | Illustrative **Copilot** jacket recommendation using crawled knowledge, price, stock and specifications. |
| p9 | Illustrative live-site cart, promotion, shipping, payment and confirmation journey. |
| p10 | Three data pathways: crawled information, feeds/APIs, live website. |
| p12 | Technical structure and synchronized catalog facts; explicit same-HTML advice. |
| p13 | Intent-based explanations, Q&A/comparisons/specifications, media descriptions/transcripts and cross-surface consistency. |
| p14 | Real reviews, brand references, certifications and factual claims; includes the low-trust-language sentence. |
| p15 | Takeaway concerns retail data and Copilot/Bing discovery. |

These are explanatory diagrams and recommendations. No causal experiment, sample size, disclosed scoring formula, ranking weights or measured lift is supplied for the illustrated outcome. The article's conversion/revenue examples and paid packages are not validated by these pages.

## Schema wording: preserve the recommendation, validate its implementation

The p12 checklist names `Product`, `Offer`, `AggregateRating`, `Review`, `Brand`, `ItemList`, and “FAQ”; fields include `price`, `availability`, `color`, `size`, `SKU`, `GTIN`, `dateModified`, `inLanguage`, and `priceCurrency`. P13 adds `ImageObject`.

This is a retail checklist, not a rule to place every type/property on every page. “FAQ” is informal terminology: the actual applicable Schema.org type is [FAQPage](https://schema.org/FAQPage), with the appropriate question/answer structure. Check each property's valid domain: [dateModified](https://schema.org/dateModified) is documented on CreativeWork/DataFeedItem rather than a universal field on every entity. Property names and placement must follow the selected schema/feed contract, not a literal transcription of the presentation.

For our software sites, start with the actual [SoftwareApplication](https://schema.org/SoftwareApplication) entity and [Google's software-app requirements](https://developers.google.com/search/docs/appearance/structured-data/software-app) where that feature applies. Use truthful offers and genuine displayed review evidence. Google's [structured-data policy](https://developers.google.com/search/docs/appearance/structured-data/sd-policies) requires visible, relevant, accurate data and does not guarantee a rich result. Do not fabricate ratings, GTINs, retail variants or certifications to complete a checklist.

## Important corrections to the article's framing

- **Same HTML:** p12 really says “never serve different HTML to bots.” Its surrounding instruction is about matching visible facts, DOM, schema and feed. Our practical interpretation is to prevent cloaking and contradictory facts. It does not establish that we must remove faithful public Markdown or `llms.txt`; keep those user-required deliverables synchronized and distinguish that requirement from proven ranking impact.
- **Trust wording:** p14 really says “AI systems penalize low-trust language.” Treat that as Microsoft's high-level recommendation to avoid exaggerated/unverifiable claims. The PDF does not identify a measurable universal penalty, banned-word list or ChatGPT trust score. The article's claim that trust is a measurable ranking factor overstates what this guide demonstrates.
- **Article volume:** neither version prescribes dozens of articles, says one or two pages cannot help, or establishes that a long-form content bundle is necessary. Those are the author's additions and sales connections. Our page count should follow distinct buyer needs, real evidence and maintenance capacity.
- **Backlinks/packages:** the guide's reputation/examples do not validate buying high-DR links or the named packages. Qualify exact referring pages, real audiences, provenance and policy fit through the existing backlink workflow.
- **ChatGPT generalization:** references to ChatGPT/Gemini in the ecosystem discussion do not reveal their private recommendation algorithms or promise that Microsoft's shopping-feed mechanism applies identically to them. Label the p8 mechanism as a Copilot illustration and test each actual engine/surface separately.
- **Outcome promises:** no guaranteed citation, traffic, revenue or 30-day result follows from the guide. A source can be official and still be product/industry guidance rather than experimentally established causation.

## Beginner implications for our apps

These are proposed applications, not additional claims proved by Microsoft:

1. Keep one verified product fact record: supported task, OS/browser versions, real price/terms, limits and privacy. Use it to check the website, app listing, structured data and public Markdown after a release.
2. Build a page around an actual buyer task and tested demonstration. Explain who it helps, conditions, limitations and next action. Add a comparison or FAQ only when it answers a real question.
3. Test the complete signed-out journey: find the answer, try/download/install the app, obtain the promised result, and purchase/restore where applicable. A crawler-readable page with a broken action still wastes a visitor.
4. Collect genuine reviews, expert references and public product evidence. Record each source and date; disclose affiliation. Inspect exact links and referrals rather than treating a domain score as success.
5. Keep retail feeds/stock/shipping/GTIN work in the eligible ecommerce branch. A Mac utility, iOS vault or SaaS does not become a physical retailer simply because the guide uses jackets. Native App Store discovery remains its own metadata/storefront/device workflow.
6. Measure separate stages: access/indexing, answer mention/citation/recommendation, referred visit, first success and paid outcome. Investigate failures and improve one supported bottleneck before scaling a page family.

## Inspection evidence

Original PDF: all text read; visual pages inspected **4, 6, 7, 8, 9, 10, 12, 13, 14**. Current PDF: relevant text comparison and visual p4/p6 inspected. Text and PNG render intermediates are in `microsoft-source/` beside this report; no copied marketing CTA was executed.

SHA-256: original `4fcb303dd84d78def4c56c8708bc2d81b3434c8ed086d68dd9fb418a30be6e4a`; current `3c2c95b5b363e246e25d8ba83927d058fc824de8de0728f63c51ddb0dcf35d88`. Downloaded PDFs were read from temporary files. Primary Microsoft/schema/Google sources only support this report; no secondary blog was used as proof.
