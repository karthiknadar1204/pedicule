# AI discovery and recommendation investigation

Read this for the AI question registry, Jam/OpenAEO audit, a missing or incorrect AI recommendation, or the optional Brave experiment. Use it at stages 6, 13 and 15, then hand a supported improvement to stage 16. Ordinary keyword research belongs in [project and research](project-and-research.md). Publication and outreach use [content and distribution](content-and-distribution.md) and [backlinks and distribution](backlinks-and-distribution.md).

## Build the question registry

Start with the app's facts and proof record. List its working capabilities, the buyer who needs each one, the constraints it actually satisfies, and the public URL demonstrating it. Complete the important task yourself where the execution scope permits. A page describing an unavailable feature is not evidence that the app can perform it.

1. For each important capability, collect questions from customers, reviews, support and relevant discussions. Cover the task, use case, feature, buyer type and material constraints such as budget or supported integration. Treat generated questions as candidates until product and market evidence support them.
2. Include ordinary problem language as well as category terminology. For a tool that converts a supported document into slides, a buyer might describe the document and desired output without knowing the product category. Inspect those questions for accidental brand or competitor hints.
3. Keep branded accuracy checks in a separate group. Asking about our product by name tests its description. It does not establish that an unfamiliar buyer would discover it.
4. Reject questions the product cannot satisfy. Record the reason rather than counting every absence as a lost sale.
5. Give each retained question a stable ID, exact text, capability, market, language, buyer context, expected evidence and priority. Review the set before collection. Preserve approved wording across baseline and follow-up runs. Record an intentional wording change as a new version.

Begin with a manageable set of commercially important questions. Repeat the most valuable ones enough to observe ordinary answer variation. A suggested number of questions or runs is a collection choice, not statistical assurance.

The registry is ready when each question has a supported buyer need and a stable ID, branded checks are identifiable, and unsuitable questions have a reason for exclusion. [OpenAEO course, source 022](https://x.com/notdwd/status/2128961952403849361) · [Public OpenAEO playbook, source 067](https://github.com/wespreadjam/openaeo)

## Collect raw answers in clean sessions

Choose the engine and collection method before collecting a baseline. Record the consumer product or API, model when shown, search setting, account or temporary-session context, date, market, language, and run number. Use a fresh conversation without prior product research, attached sales material, an own-product system prompt or a seeded recommendation list. Record personalization settings that can affect the result.

For each question, save the actual answer before analysis, including its source links in displayed order and any exposed search queries. Preserve unavailable answers, errors and blocked collection as failed or unmeasured runs. A model's recollection of another engine's answer is not a collected answer. Observe search traces that the product exposes; do not claim access to undisclosed reasoning or retrieval.

Use manual consumer-engine collection when that is the surface being investigated. An API model, a search API, an MCP-enabled session and the ordinary consumer app can produce different results. Keep separate datasets for them. OpenAEO's manual paste packs can organize consumer runs. Its optional Claude CLI route requires the actual runtime and authorized access. Do not represent either route as an automatic test of every consumer engine.

Record these outcomes independently:

| Outcome | Evidence to retain |
| --- | --- |
| Mention | The brand appears, with enough context to resolve name collisions. |
| Owned-site citation | The answer links a specific URL we control. |
| Third-party citation | The answer links an independent, competitor, community or directory page. |
| Recommendation | The answer positively selects the product for the stated task. Record qualifications and alternatives. |
| Referral | A visitor arrives through an attributable link or source. |
| Business result | A visitor completes the actual task, becomes a qualified lead, pays or remains a customer. |

A competitor can receive the recommendation while our article supplies a cited fact. Count both observations accurately. Review automatic name matching and recommendation labels against the raw answer. Keep ambiguous identities unresolved until checked.

An ordered answer can supply an observed list position for that exact question and run. Save the order and any qualifications; leave position unmeasured for prose, unordered lists and ambiguous selections. There is no stable universal "ChatGPT rank" that can be inferred across questions, sessions, dates or products. Keep branded pricing/feature accuracy checks separate from unfamiliar-buyer discovery questions.

Complete collection with a raw-answer archive and a coverage table showing successful, failed and unmeasured runs by question and engine. Preserve denominators in every summary. [OpenAEO method and helper scope](https://github.com/wespreadjam/openaeo) · [Sponsored buyer-question and Reddit playbook, source 137](https://kalashvasaniya.medium.com/how-to-get-your-brand-recommended-by-chatgpt-3cfd749c7d31)

## Diagnose an important missed recommendation

Select a small set of valuable losses before expanding the audit. For each loss, read the raw answer and open the exact cited URLs, including deep pages. A domain's authority score cannot explain the sentence the engine used.

Classify each source as owned, competitor-controlled, independent publisher, community, directory, research or other. Record its exact URL, access date, relevant passage or fact, product coverage, controller or likely editor, and any contact uncertainty. Preserve an inaccessible page as unverified. A guessed email address is not a verified owner.

Optionally add a page-format label to each exact cited URL: category/year best-of, product page, alternatives, audience-specific best-of, direct comparison, standalone review, top-N list, service/location, budget/total-cost guide or buying instructions. Add documentation, pricing or another observed format when the page warrants it. Label the page actually cited rather than guessing from its domain; controller and format are separate fields. These are useful investigation labels, not a requirement to publish all formats. See [page families](page-families.md) for the evidence each format needs.

Keep these measurements distinct when reviewing a format:

| Measurement | Numerator and denominator | What it can establish |
| --- | --- | --- |
| Answer prevalence | Successful measured answers containing at least one citation of the format / all successful measured answers in the defined panel. | How often the format appeared in these answers. Several formats can occur in one answer, so shares can overlap. |
| Citation share | Citation occurrences assigned to the format / all citation occurrences in the same collection, using a stated repeat/deduplication rule. | The format's share of recorded citations, which differs from the share of answers or unique pages. |
| Distinct cited pages/sites | Unique exact URLs or hosts under an explicit normalization rule. | Breadth within the cited sample; it does not reveal all candidate pages the engine could have selected. |
| Page-selection probability | Selection events / a defined set of eligible page-selection opportunities. | This needs a defensible candidate/opportunity denominator. Citation shares and a list of cited pages do not supply it, so leave it unknown when that evidence is unavailable. |

[CrowdReply's ten-slide sample](https://x.com/CrowdReply_io/status/2128918175219908629) reports 2,271 citations from 320 answers across 12 brands, 4 November–4 December 2026. Its underlying answers were not supplied in the review; its domain/title examples are not exact citation receipts. Its reported answer percentages are research leads, not weights, new-page citation odds or universal engine preferences. Other studies use different industries, prompts, surfaces, dates and denominators; preserve those scopes rather than pooling headline percentages.

Google describes [query fan-out](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide): an answer can use related searches across subtopics instead of one literal query. For example, a supported document-to-slides buying question might expose searches about input formats, output editing or plan limits. Treat that as an illustrative decomposition until the run exposes those searches. Add a related need to the registry only when buyer/product evidence supports it; equivalent phrasing does not require a separate page. Exposed queries show observable retrieval activity, not private reasoning or an exclusive search-provider contract.

| Observed answer | Investigation | Concrete deliverable |
| --- | --- | --- |
| Our page is cited, but another product is chosen | Compare our page's product row, prices, capability explanation and switching criteria with the actual buyer need. | A revision to the relevant page or a supported comparison section, with evidence for each changed claim. |
| Our product is named but rejected | Read the explicit reason and check it against current behavior and terms. | A factual correction, a product limitation to fix, or an accurate explanation of poor fit. |
| Our product never enters the shortlist | Inspect exposed searches, recurring sources and current owned coverage. Separate a missing answer from missing independent corroboration. | An existing-page improvement, a justified task-page brief, or a target-specific editorial contribution. |
| A price, feature or limitation is wrong | Trace the claim to an owned or outside source. Check current product facts and old URLs. | The exact corrected statement, affected URLs and evidence supporting the correction. |
| The question is unsuitable for our app | Check the actual constraint rather than forcing a favorable interpretation. | An excluded question with its reason, or a documented product research question. |
| Collection failed or the answer is ambiguous | Inspect the collection error or identity collision. | A corrected collection task or an explicit unknown, rather than a visibility verdict. |

Connect every finding to a question ID, run ID and source URL. Connect each action to a finding, intended owner, affected page, useful outcome and verification method. Review supported findings that produced no action so a useful correction does not disappear during summarization.

For external sources, prepare the actual proposed addition, correction, original evidence or eligible listing details. Follow the authorization and paid-link rules in [backlinks and distribution](backlinks-and-distribution.md). A source being cited does not authorize contacting it or guarantee that inclusion changes an answer.

The investigation is complete when the selected losses have evidence-backed actions, justified exclusions or specific unresolved evidence gaps. A visibility score alone is not a diagnosis. [OpenAEO actions and source ownership](https://github.com/wespreadjam/openaeo) · [Jam public workflow](https://docs.spreadjam.com/)

## Diagnose incorrect pricing answers

Start from the actual current offer and its checked date. Inspect the public pricing page while signed out, the relevant billing documentation and pricing FAQs as a connected set. Keep protected invoices, account details and checkout private while making the public offer understandable. Cross-link the useful explanations and reconcile currency, billing period, annual-versus-monthly presentation, per-seat or usage units, included allowances, overages, free/trial conditions, renewal and cancellation terms. Include taxes, discounts or negotiated pricing only to the extent the actual offer supports them. Adapt wording to each audience while keeping the facts consistent.

Put commercially important pricing questions in the accuracy group of the registry: the actual total for a stated usage/seat scenario, what a plan includes, what changes at a limit, and how trials or renewal work. Preserve exact wording and repeat clean runs using the normal collection record. Compare each answer with the dated offer, retain its exact cited sources and mark correct, stale, incomplete or unverified claims individually. A correct mention without a pricing citation is a different observation from an owned pricing-page citation.

When a price is wrong, trace the claimed number or condition to its source. Correct stale owned pages and public Markdown together under the [website preparation procedure](website-and-search-console.md); prepare a supported correction for an outside source when appropriate. Save affected URLs, the factual change and release date, then repeat the unchanged questions. A new machine-readable representation or cross-link does not by itself prove that an answer used it.

The [Growth Unhinged pricing study](https://www.growthunhinged.com/p/ai-pricing-visibility-data) reviewed 7,675 Cloud 100 pricing answers across six engines, 29 July–10 August 2026. Owned pricing pages appeared in 46% and first in 12% of that sample. The proposed pricing/docs/FAQ set is a practical diagnosis pattern; these observations do not demonstrate that adding any component causes a citation increase or price accuracy. Public pricing, task guides and budget pages still need their own buyer purpose and evidence.

## Ship and retest a task-specific answer

Use a task page when the product genuinely performs a distinct job that the current site explains poorly. Show the working input, supported steps, actual output, constraints, price or plan conditions, and the next action. Use [page families](page-families.md) to choose the format and [content and distribution](content-and-distribution.md) for the brief and review. Keep equivalent questions together.

The fake-app experiment in sources 098/102/106 demonstrates that narrow wording can appear in sampled answers. Its dead buttons and hypothetical customers are not a product validation method. A legitimate unreleased offer needs an honest availability statement and a working waitlist or other truthful continuation. [Source 098](https://x.com/AntoineRSX/status/2125518247113990163)

After an authorized change, inspect the live page and record its actual release date. Reuse the same questions, collection method and relevant settings for follow-up runs. Compare repeated results with unchanged baseline variation. Inspect whether an answer uses the changed page or fact. Report mentions, citations, recommendations and downstream results separately. A before/after movement can support the next decision without proving the change caused it. Use [monitoring and decisions](monitoring-and-decisions.md) for the ongoing record.

Jam is an optional commercial way to collect evidence and propose work. Check current engine coverage, raw-answer access, permissions, metering and available budget before connecting it. The public OpenAEO method can be used without a Jam account. Preserve proposed drafts, pull requests, live changes and measured results as different states. [Jam documentation](https://docs.spreadjam.com/) · [Jam pricing endpoint](https://api.spreadjam.com/v1/pricing)

## Optional Brave and Claude discovery experiment

For the separate optional API/MCP integration, follow [the complete Brave Search MCP setup recipe](../../seo-tooling-setup/references/provider-execution-recipes.md#optional-brave-search-mcp). It supplies the dashboard routes, selected software, private API-key file, host-specific registration and bounded verification. URL submission below needs no MCP setup.

Use this only for a useful, already-live public page and an explicit discovery experiment. Sources 015/025 propose Brave submission as a Claude shortcut; they do not demonstrate a guaranteed recommendation.

1. Inspect the public page, successful response, readable answer, intended indexing directives, canonical and discovery links. Record the exact URL and current evidence of Brave presence, where observable.
2. Save unchanged buyer questions and clean-session Claude baseline answers using the method above. Record whether this is native Claude search, Claude with a Brave MCP tool, an API experiment or another configuration.
3. Open the current [Brave URL form](https://search.brave.com/submit-url) in a browser and read the actual form, limits and terms. Its JavaScript shell is not evidence that the submission succeeded. If submitting this public URL is within the user's authorized scope, submit once and retain the actual acknowledgement. Otherwise record the prepared URL and pending action.
4. Check later for observable discovery or inclusion and repeat the unchanged questions under comparable conditions. Keep form acceptance, indexing, retrieval, citation, recommendation and referral as separate outcomes. Repeated submissions are not a substitute for diagnosing access or content.
5. Report the evidence and uncertainty. If the page remains absent, return to the failed stage rather than promising a deadline.

Form detail checked live on 2026-12-06: open [the submission page](https://search.brave.com/submit-url), paste the exact canonical public URL into **Enter a valid url**, and use **Submit** only within the authorized submission scope. The empty field was required and Submit was disabled until a value was entered. Browser inspection verified the entry form, not the post-submission acknowledgement, limits, processing time or later inclusion. Read the current page before each selected experiment; record the real response after submission instead of assuming it succeeded. No submission was made during preparation of this skill.

[Brave's Claude Desktop tutorial](https://brave.com/search/api/guides/use-with-claude-desktop-with-mcp/) describes an optional search tool integration. It requires its own software, API access and cost review. It does not establish native Claude's provider choice or make a submitted page a guaranteed recommendation. Consult its current contract only when that integration is actually needed. [Source 015](https://x.com/sergiverdugo_/status/2128941471222866344) · [Source 025](https://x.com/arthuryuzbashev/status/2128616596729970854)

## Preserve the measured surface and panel denominator

Use the canonical [repeatable AI panel record](measurement-and-panels.md#record-a-repeatable-ai-panel) for question IDs/versions, buyer cohorts, exact surface, country/language, raw answers, collection validity, separate mention/citation/recommendation labels and matched gains/losses. A failed read stays failed rather than becoming an absent brand. An advertised tool name or API response does not establish equivalence to native consumer answers; verify the [collector evidence contract](../../seo-tooling-setup/references/collector-evidence-contract.md).

The [CLEAR evidence summary](measurement-and-panels.md#use-clear-as-an-evidence-summary) can explain findings without treating author score bands as model weights. Follow the [metric-unit and attribution ledger](measurement-and-panels.md#keep-metric-units-and-attribution-explicit) before converting a screenshot or recommendation count into a claimed audience or sales outcome. Current provider reports, valid panel observations and real referrals remain distinct. Required `llms.txt`/Markdown remain unchanged.
