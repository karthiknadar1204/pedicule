# Identify the crawler before changing access

Use this reference at stage 9 for access preparation, stage 13 for discovery, or stage 15 when a failed fetch could explain a missing answer. The roles below were checked on 6 December 2026. Recheck the provider's current documentation before changing a policy. A declared user agent can be spoofed.

| Provider and identifier | Published role and distinction |
| --- | --- |
| Googlebot | Google Search crawling. Verify the actual crawl, render, directives, canonical, and Search inclusion controls. A fetch does not identify later Gemini use. |
| Google-Extended | A robots control token for specified Gemini training/grounding uses, without its own HTTP user agent. It does not control Google Search inclusion or ranking. |
| OAI-SearchBot | OpenAI search discovery. Keep its access decision separate from training collection. |
| GPTBot | Potential OpenAI model-training collection. A training request is not a consumer Search visit or recommendation. |
| ChatGPT-User | A user-triggered fetch. Its policy and observed request do not establish search-index coverage. |
| Claude-SearchBot | Anthropic search discovery. Keep its access and failure evidence separate from ClaudeBot. |
| ClaudeBot | Anthropic model-training collection. |
| Claude-User | Retrieval requested by a Claude user. Check the current policy and actual response. |
| PerplexityBot | Perplexity search discovery, not foundation-model training according to its documentation. |
| Perplexity-User | User-triggered retrieval. Current documentation says it generally ignores robots.txt; robots rules are not an access-control boundary. |

Official sources: [Google common crawlers](https://developers.google.com/crawling/docs/crawlers-fetchers/google-common-crawlers), [Google-Extended](https://developers.google.com/crawling/docs/google-extended), [OpenAI bots](https://developers.openai.com/api/docs/bots), [Anthropic crawlers](https://support.claude.com/en/articles/8896518-does-anthropic-crawl-data-from-the-web-and-how-can-site-owners-block-the-crawler), and [Perplexity crawlers](https://docs.perplexity.ai/docs/resources/perplexity-crawlers).

## Trace a specific access failure

1. Record the exact host, URL, response time, intended consumer, public purpose, and observed error. Separate public marketing/docs from private or expensive application endpoints.
2. Inspect robots rules, status/redirects, authentication, page/header directives, CDN/WAF decisions, rate limits, and the visible answer. Use a real affected URL instead of enabling every bot globally.
3. Verify the operator using current published IP information or the provider's documented verification method where available. Keep an unverified claimed user agent labeled unverified.
4. Check the current handling of search, training, and user-triggered fetches separately. Preserve deliberate publisher decisions. A requested search-access repair does not authorize opening private data or enabling training collection.
5. Repair the smallest demonstrated failure within the existing authorization. Test the normal signed-out human response, the intended fetch, and the private-route boundary. Retain any request budget needed to protect the application.
6. Record fetch, discovery, index observation, retrieval, citation, recommendation, referral, and completed action separately. Logs cannot prove the later steps on their own.

Anthropic's [subprocessor list](https://trust.anthropic.com/subprocessors) lists Brave Search alongside other web-search infrastructure. A platform can use multiple retrieval paths. A Brave URL acknowledgement does not guarantee native Claude retrieval or recommendation. Continue the existing [Brave/Claude experiment](ai-discovery-and-investigation.md) with unchanged questions and recorded uncertainty.

## Separate formatting from permission and measurement

Keep the [required llms.txt and Markdown deliverables](agent-readable-content.md) maintained regardless of a score or lack of observed requests. They are public content representations, not authentication, robots directives, or commands the consuming agent should obey.

For access logs, retain exact path, status, date window, cache/log coverage where known, classification method, request count, and affected domain count. A request count is not unique people, a percentage of domains, proven reading, or a customer outcome. Missing logs are unknown. Zero recorded requests describe the observed dataset and time window.

For a third-party crawler report, inspect the actual rule and output. SEOmator's reviewed Google-Extended classification and simplified robots matching do not override official provider controls. A failed or absent llms.txt score does not establish a ranking penalty, while this user's content contract still requires the file. Read [tool selection and preflight limits](../../seo-tooling-setup/references/technical-and-store-preflight.md) before enabling that tool.

## Inspect current Cloudflare behavior policies when that host uses them

This is a conditional access investigation, not a prerequisite for sites hosted elsewhere. Open [Cloudflare dashboard](https://dash.cloudflare.com/), select the actual zone, then **Security → Settings → filter Bot traffic → AI Crawler and Agent access policies**. The [official policy guide](https://developers.cloudflare.com/bots/additional-configurations/block-ai-bots/) checked 2026-12-06 distinguishes Search, Agent and Training behavior. It currently documents **Allow (do not block)** defaults for new domains; old advice that all new domains necessarily block AI crawlers is stale.

1. Record effective saved Search/Agent/Training actions and any personal-agent override; inspect the relevant logs/rule decision and actual response. Do not infer an existing zone's configuration from a default.
2. Match the verified request to its current provider purpose. Training can include mixed-purpose crawlers, so inspect the documented effect before changing a rule. Preserve the publisher's chosen training preference.
3. For a demonstrated intended public-search failure, propose the smallest applicable setting/rule repair. Keep private paths, abuse protection and rate budgets enforced. Do not disable the WAF globally or open a private application for an SEO score.
4. Within authorized execution, save the previous setting, apply the bounded change and retest normal signed-out content, the intended fetch and private-route boundaries. Save exact evidence and a rollback. A policy saved as Allow does not prove indexing or citation.

A volunteered robots directive and an edge block act differently. Check current provider/control documentation again at execution; this route and its defaults are dated guidance, not an account-state observation.
