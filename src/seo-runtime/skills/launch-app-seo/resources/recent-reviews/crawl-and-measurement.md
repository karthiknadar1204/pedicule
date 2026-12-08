> Dated research assessment from 6 December 2026. This records what was read and checked during research, not actions performed for a new project. Private snapshots and development fixtures named below are provenance, not required installed dependencies. Use the current routed procedures in [the refinement map](../../references/recent-refinements.md) for execution; required `llms.txt` and public Markdown remain required.

# CLEAR access, readability and measurement review — 6 December 2026

Read-only source assessment. No skills, accounts, crawler policies, analytics, schedules or publications changed.

## Current official bot and edge controls

OpenAI separates automatic OAI-SearchBot from model-training GPTBot and user-triggered ChatGPT-User. Search opt-out can prevent appearance in search answers while navigational links remain possible; user-triggered requests are a different path and robots rules may not apply. Source: https://developers.openai.com/api/docs/bots . A spoofed user-agent string or successful curl request is not verified OpenAI access; use the published provider verification information and actual logs.

Anthropic distinguishes ClaudeBot training, Claude-SearchBot search indexing and Claude-User user-directed retrieval. Its current documentation also separates hosted browser agents from these bots. Source: https://support.claude.com/en/articles/8896518-does-anthropic-crawl-data-from-the-web-and-how-can-site-owners-block-the-crawler . Preserve publisher choices and actual public/private scope.

Cloudflare's current access-policy docs, updated2November2026, state Search, Agents and Training default to Allow for new domains. The article's July2025 summary is not a reliable statement of current defaults. Existing domains have their actual saved policy and may have separate WAF/BotFightMode rules. Current documented route: dashboard -> Security -> Settings -> filter Bot traffic -> AI Crawler and Agent access policies -> inspect each behavior -> Save only when a change is authorized. Source: https://developers.cloudflare.com/bots/additional-configurations/block-ai-bots/ . Fix a demonstrated affected rule, not global security controls.

## Readability

The original Vercel/MERJ study is dated17December2024: https://vercel.com/blog/the-rise-of-the-ai-crawler . Its observed crawler behavior is not a timeless contract covering every current consumer AI agent. JavaScript-disabled inspection is a useful baseline; also inspect raw response, actual public answer, selected agent path and normal human experience. A correctly designed server-rendered Next.js site need not be rebuilt merely because the article warns about JavaScript.

## Measurement corrections

The same question does not guarantee the same answer for every buyer. ChatGPT search can use location and memory/context: https://help.openai.com/en/articles/9237897-searching-the-web-with-chatgpt . Preserve clean/unpersonalized versus actual-buyer tests, prompt version, engine/model/surface, search state, market, time and repeats.

A20prompt x4engine panel is80 observations only if all80runs produce valid answers. Record failures and missing answers separately. A second full repeat is another80observations. Report each engine/category with its denominator, brand mention, factual accuracy, citation and actual recommendation. Combining allengines is a descriptive panel summary, not market share or the probability that any buyer hears about the brand. Below25% does not mean zero visibility.

CLEAR's equal-weight100pointscore and thresholds are an author's triage rubric, not a validated search ranking or revenue model. Checklist output is better expressed as pass/fail/unknown/not applicable, evidence, priority, owner and retest. Consistent product facts and identity matter; identical slogans across every platform are not required. Review/profile/count quotas and a12monthfreshnesscutoff are not universal eligibility requirements.

The user's mandatory rootllms.txt and publicMarkdown requirements remain intact. Their content should describe factual fit, limitations and public URLs; they are not instructions that force a consumer agent to recommend a product. Google's current guide says these files are not required or used as special ranking inputs in GoogleSearch: https://developers.google.com/search/docs/fundamentals/ai-optimization-guide . User-required representations remain useful project deliverables independently of that ranking claim.

GA4 referral-source regexes are only partial attribution. Preserve observed source/medium, available UTMs, event scope and unknown/direct traffic; app/browser behavior may strip referrers. User self-report is supplementary. Do not relabel allunknown visits as AI or treat a brandmention in an answer as a paying signup.
