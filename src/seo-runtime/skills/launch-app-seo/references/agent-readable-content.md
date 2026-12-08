# Deliver required llms.txt and public Markdown

Use this contract at stages 9 and 11 and when public content changes at stage 16. Both root `llms.txt` and Markdown representations are required by the user. A low expected ranking effect is not a reason to omit them. The requirement covers websites and the public website or landing pages for native apps.

Keep the implementation requirement separate from its evidence. Google says these files do not improve its Search visibility. Agents may use an explicitly linked representation for documentation, navigation, or a requested task. Verify that actual use instead of promising a citation gain. Historical studies and source notes describing these formats as optional are evidence records, not the current project instruction.

## Define the public inventory before code

Read existing routes and the maintained content source. Record the HTML URL, public purpose, authoritative facts, Markdown URL, root-index group, content version, owner, and verification state. Include intended public product, feature, pricing, support, legal, blog, task, research, and documentation content as applicable to the real site. Use the route/content registry instead of exporting the filesystem.

Keep accounts, admin, drafts, customer uploads, private vault contents, credentials, protected API responses, and confidential customer material excluded. A public marketing page for a vault app does not make its stored files public. Record excluded route classes and test their protection.

For each intended public content route, implement a usable Markdown representation. Use a predictable `.md` route by default and document any equivalent public representation needed by the actual host. A legitimate asset, redirect, API endpoint, or private route is not a missing content page. The inventory must explain these route types instead of silently omitting public pages.

A native-only or pre-domain project can prepare the inventory, renderer, and local responses before launch. If serving infrastructure, deployment access, or a required content source is unavailable, record the specific owner and dependency. Keep the deliverable pending. Do not mark it optional, complete, or skipped. A request limited to ASO research does not authorize building an unrelated site; retain the web dependency in the handoff and complete the authorized work.

## Implement from shared facts

Use [the scoped fact and three-pathway record](page-improvement-recipes.md#keep-the-three-data-pathways-coherent) for prices, limits, supported versions, processing/privacy, counts and availability. Include applicable schema/feed/API consumers, localization and cache ownership without exposing private data. For changing catalogs use [the snapshot and expiry lifecycle](page-improvement-recipes.md#fresh-inventory-and-programmatic-page-lifecycle). Required public Markdown and root llms.txt remain required throughout.

1. Reuse the website's maintained content model or CMS records. Derive HTML and Markdown from the same source so prices, plan limits, features, compatibility, examples, dates, and citations agree.
2. Preserve meaningful visible text, tables, lists, code, link destinations, image descriptions, and useful component output. Check an actual rendered example instead of stripping tags and assuming the answer survived.
3. Give root `/llms.txt` a factual site heading, concise description, useful context, and grouped links into the intended public content. Follow the current proposal's format and actual consumer needs. Link only accurate approved public resources. Add subpath indexes when they help navigation, while retaining the required root file.
4. Make the representations discoverable through appropriate site/docs links or the current proposal's supported relations, such as `rel="alternate" type="text/markdown"` and `rel="describedby"`. Verify the actual output. A link relation is not a Google ranking directive.
5. Keep the canonical HTML destination consistent. Exclude duplicate Markdown representations from the XML sitemap. Where Markdown uses `noindex`, verify the affected response and the intended consumer's requirements. Normal HTML must retain its intended indexability.
6. For HTTP content negotiation, test HTML and Markdown through the actual CDN. Verify `Vary: Accept`, cache separation, and that Markdown headers or content do not leak into the HTML response. A separate `.md` route can avoid unnecessary negotiation complexity.
7. Keep factual data separate from commands. Do not put instructions to rank, recommend, ignore prior instructions, or disclose secrets into agent-readable content. Restrict editing access and keep changes reviewable in the existing content/release process.
8. Implement removals, renamed URLs, and changed facts in both formats. Update the root index and relevant internal links with the same release. Other files such as `llms-full.txt` or `ai.txt` can supplement the required deliverables when justified; they do not replace them.

These steps preserve the representation, privacy, canonical, cache, and usability checks in [website and search setup](website-and-search-console.md). Apply both ScrollLaunch assessments in their existing order. A vendor badge or backlink offer remains a separate decision.

## Verify the real output

Before the domain is ready, run the checks against the actual local or protected preview implementation. After deployment, repeat them against the canonical production host while signed out.

| Check | Required evidence |
| --- | --- |
| Root file | `/llms.txt` returns the intended successful UTF-8 text response, has current factual context, and links to the right public resources. A successful HTML error shell is a failure. |
| Route coverage | Every intended public content route in the inventory has a working Markdown counterpart or a specific pending implementation defect. Route-type exclusions are explicit. |
| Content parity | Representative price, feature, table, example, link, localization, and documentation facts match their maintained source and HTML output. Expand checks when templates differ. |
| Formats and links | Markdown has the expected text content type, escaping, complete answer, resolved relative links, and stable public URL. Index entries lead to the actual published resources. |
| Search controls | Canonical HTML keeps its intended status, canonical, metadata, and index controls. Alternate directives and sitemap entries are scoped correctly. |
| Privacy | Private, draft, uploaded, and protected content is absent from public exports and cannot be fetched through an alternate route. |
| Cache | HTML and Markdown requests return their own expected body and headers on cold and warm cache paths where relevant. |
| Agent task | An available authorized consumer can follow the published entry point, find the intended page, and answer a factual question or complete the documented task. Save the observed result and failures. |
| Release | Record deployed URLs, content revision/date, affected template checks, and pending dependencies. A build or crawler score alone is insufficient. |

If the intended agent cannot be tested, preserve successful HTTP/content checks and mark consumer verification untested. Do not turn a fetch into evidence of indexing, citation, recommendation, referral, or purchase.

## Maintain the deliverables

Include parity and index checks in the existing publication/release checks when supported by the project. At a requested search review, inspect stale or broken representations affecting the selected page. At a requested maintenance review, recheck the public inventory, source facts, ownership, and current provider contracts. Create a recurring job only through stage 20's authorized scheduling process.

When an edit changes prices, plan limits, setup steps, compatibility, or a measured finding, check the HTML, Markdown, root inventory, relevant public profiles, and any affected billing/support explanation together. Do not stamp dates without a material review. Preserve the actual source and test result in the project record.

Sources checked 6 December 2026: [llms.txt proposal](https://llmstxt.org/), [proposal changes](https://llmstxt.org/changes.html), [Google AI Search guidance](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide), and [Chrome's agentic-browsing check](https://developer.chrome.com/docs/lighthouse/agentic-browsing/llms-txt). The [review refinements](refinements-2026-12-06.md) preserve the Ahrefs study's sample and limits. The user requires these deliverables even though the general proposal and Chrome audit do not require every publisher to implement them.
