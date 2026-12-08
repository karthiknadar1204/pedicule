# GumCLI setup, keyword research, and search reviews

GumCLI reads Google API data. Use an agent to interpret the results and the app's code or CMS to publish changes. Browser research, editorial outreach, backlink discovery, and cross-model recommendation checks need suitable separate tools. A read-only Search Console grant does not include Keyword Planner access or permission to write sitemaps. For choosing or installing other tools, use the companion [SEO tooling setup](../../seo-tooling-setup/SKILL.md).

This reference contains instructions for later authorized execution. Reading it does not install software, change OAuth, run a report, or create monitoring. Reuse a working connection. Keep ad spend at $0 unless a separate task authorizes advertising.

## Check the available command and access

The executable is `gum`, not `gumcli`. The command contracts below were checked against GumCLI 2.3.3 on 2026-12-05. Inspect the installed contract before a later execution, especially after an upgrade:

```bash
gum --version
gum read --help
gum describe searchconsole.sites.list
gum describe searchconsole.searchanalytics.query
gum describe searchconsole.urlInspection.index.inspect
```

These are local help/catalogue checks. A `gum read` of a Google operation is a live API read and requires the authorized account. `gum search --help` documents local operation discovery; it does not discover market keywords or search the public web.

Before the public domain is chosen, research demand with customer evidence and live results. Optional Keyword Planner research can use its own account. Owned-site performance requires a live site and a verified Search Console property. Follow [website and Search Console setup](website-and-search-console.md), then run the property read below. Do not report an unverified future domain as a connected property.

## Reuse access or set up an operator profile

For exact Cloud/API/consent/client entry URLs and current UI navigation, use [stage 14 operator Desktop setup](google-console-recipes.md#stage-14-operator-desktop-client-entry-steps), then execute the unchanged commands below. That recipe also documents the conditional new-project Personal mode; existing External grants retain their original setup.

Try an existing profile first. Ask the user for an account or desktop login only if the existing grant cannot read the verified property.

```bash
gum --profile seo read searchconsole.sites.list --output json
```

If the property appears, copy its exact `siteUrl`. You can reuse the same profile for any property listed under the authorized account. For a new profile:

1. Run `gum --version`. When software installation is authorized and this binary is absent, the provider's Mac/Homebrew path is below. The qualified formula selects the Google API CLI; an unrelated package also uses the name `gum`. Verify the resulting version and operation catalogue before login.

```bash
brew tap ehmo/tap https://github.com/ehmo/homebrew-tap
brew install ehmo/tap/gum
gum --version
```

2. In the Google Cloud project used by the operator, open **APIs & Services → Library → Google Search Console API → Enable**. Keep the operator setup distinct from the public app's web OAuth client. For a fresh setup, a separate operator project keeps the read permission and publishing state out of the public sign-in project.
3. Configure **Google Auth Platform**. Use only `https://www.googleapis.com/auth/webmasters.readonly` in **Data Access** for these reports. If **Audience** is **External → Testing**, add the Google account with access to the property under **Test users**. A refresh token for this scope in that mode expires after seven days. Repeat login when the grant expires.
4. Go to **Clients → Create client → Desktop app**. Name it for the operator workflow. Copy the client ID and secret into the prompts in Terminal. The shell keeps the secret hidden and passes it to GumCLI through standard input.

```bash
printf 'Paste the Desktop client ID and press Enter: '
read -r GUM_DESKTOP_ID
printf 'Paste the Desktop client secret and press Enter: '
read -rs GUM_DESKTOP_SECRET
printf '\n'

printf '%s' "$GUM_DESKTOP_SECRET" |
  gum --profile seo auth use-oauth-client \
    --client-id "$GUM_DESKTOP_ID" --secret-stdin

unset GUM_DESKTOP_ID GUM_DESKTOP_SECRET

gum --profile seo auth login \
  --scope https://www.googleapis.com/auth/webmasters.readonly
gum --profile seo read searchconsole.sites.list --output json
```

Select the Search Console account in the browser and authorize the read. Confirm success with `sites.list`. The explicit `--scope` requests only `webmasters.readonly`; it overrides GumCLI's service selection. Do not add `--all` or broaden the grant merely to make reporting work. A domain property starts with `sc-domain:`. A URL-prefix property includes the full scheme and any trailing slash. Copy a returned exact property string rather than normalizing it by hand.

This Desktop client is for an operator who reads reporting data. The public app's production Google sign-in is a separate web OAuth client with its own branding, consent, authorized origins/redirects, and any required review. It does not need Search Console permission just to sign users in. Read [Google sign-in and alerts](google-sign-in-and-alerts.md) for the production checks.

| Symptom | Check before changing access |
| --- | --- |
| Command missing or wrong operations | Confirm the intended qualified GumCLI package and version. Do not replace an unrelated `gum` silently. |
| Property missing or 403 | Selected Google account, property permission, exact returned `siteUrl`, and the active GumCLI profile. |
| API disabled | Enable Search Console API in the project that issued this Desktop client. |
| `SCOPE_MISSING` | Reuse the correct profile or renew its explicit `webmasters.readonly` grant when authorized. |
| Login worked last week and now fails | Check revocation or expiry. External Testing can expire this scope's refresh token after seven days; a token problem is not evidence that the site lost indexing. |
| Read succeeded but has no rows | Check dates, search type, filters, property, and available impressions. Keep this separate from authentication failure. |

Keep client secrets, refresh tokens, and developer tokens in GumCLI's credential store and out of reports, command JSON, source control, and screenshots. [GumCLI installation](https://gumcli.dev/install) · [GumCLI authorization](https://gumcli.dev/auth) · [Search Console scope](https://gumcli.dev/auth-guides/search-console) · [Token expiration](https://developers.google.com/identity/protocols/oauth2#expiration)

## Run the reports

Use the authorized profile, exact property, and a finalized date window. Search Console uses Pacific Time. For a baseline and a comparison, use the latest 28 finalized days and the preceding 28 days where data exists. Keep search type and any country or device filters comparable.

These are the request shapes tested with GumCLI 2.3.3. Search Console arguments use nested `body` objects. The installed operation summary is the contract to inspect if a provider guide shows a different shape. Replace the example property, homepage, and dates.

```bash
gum --profile seo read searchconsole.searchanalytics.query \
  --args '{"siteUrl":"sc-domain:example.com","body":{"startDate":"2026-10-18","endDate":"2026-11-14","type":"web","dataState":"final","dimensions":["page","query"],"rowLimit":1000}}' \
  --output json

gum --profile seo read searchconsole.urlInspection.index.inspect \
  --args '{"body":{"siteUrl":"sc-domain:example.com","inspectionUrl":"https://www.example.com/"}}' \
  --output json
```

Repeat the performance query with `dimensions` omitted for property totals, `["page"]` for landing pages, and `["query"]` for search terms. Run `type: image` separately if image search matters. The API supports other search types, but the bundled script intentionally accepts `web` and `image` only. Compare the same market, device, type, and page/query cohort; save any filters alongside the export.

Use the **saved shortlist of 10–20 candidate queries** from keyword research as a review cohort. Retain the shortlist's source/date, intended country/language, buyer task, mapped page, and unknown estimates; Search Console supplies observed performance only where the live property has data. Save exact query, page, country, and device filters so the next review uses the same scope. Follow [query filters](query-filters.md) for reusable cohorts; [research, articles, and distribution](content-and-distribution.md) connects that shortlist to one useful page or repair.

For a scoped read, use the Search Analytics API's nested `body.dimensionFilterGroups` through the direct GumCLI request above, or apply the same filters in Search Console and export. An AND group can contain `{"dimension":"country","operator":"equals","expression":"usa"}`, `{"dimension":"device","operator":"equals","expression":"MOBILE"}`, and `{"dimension":"query","operator":"equals","expression":"product photo editor"}`; replace these with the actual market, device, and query. Country uses the API's three-letter country code. For a multi-query regular expression, inspect supported operators and RE2 limits in the current [API contract](https://developers.google.com/webmaster-tools/v1/searchanalytics/query), and retain the exact pattern. The bundled `search_console_report.py` has **no country, device, or query filter flags**; do not invent those flags or claim its default reports collected this scoped cohort. Use a direct API request or console export and store that evidence alongside the script report.

Run URL Inspection for selected priority pages from the live sitemap rather than every URL without a request budget. Read `coverageState`, `lastCrawlTime`, and `googleCanonical`. URL Inspection via GumCLI reports Google's stored result. Use Search Console's live test or crawl-request UI when that separate action is needed. Read sitemap status with `searchconsole.sitemaps.list`; submitting a sitemap is a write. Keep reporting read-only and use the native console for an authorized submission rather than broadening the reporting grant.

For repeat runs, the bundled script collects both date windows and all four report views. It writes JSON to standard output and optionally inspects individual URLs. Run it from the skill folder or use the absolute script path. The default end date is three calendar days before today in Pacific Time. Pass `--end-date` to reproduce a specific comparison. Keep any saved report in a private location.

```bash
python3 scripts/search_console_report.py \
  --profile seo \
  --site-url sc-domain:example.com \
  --end-date 2026-11-14 \
  --inspect https://www.example.com/
```

The default script behavior stays at one request per view, up to 1,000 rows, for eight analytics reads plus the requested inspections. It preserves each raw response. It prints the final JSON only after every requested operation succeeds, and exits with an error if an operation or JSON parse fails. Treat a missing report file after failure as an incomplete run, not zero traffic.

For a larger authorized export, opt into a request budget:

```bash
python3 scripts/search_console_report.py \
  --profile seo \
  --site-url sc-domain:example.com \
  --end-date 2026-11-14 \
  --row-limit 25000 \
  --max-pages 3
```

`--row-limit` accepts 1 to 25,000; `--max-pages` accepts 1 to 100 and defaults to 1. With more than one page, the script pages each of the three grouped views in each window using `startRow`, stops after a short/empty page or the cap, and attaches a `pagination` object to that grouped response. `reachedPageLimit: true` means a full last page reached the requested cap; more rows may exist. The totals view stays one read per window. The maximum analytics calls are `2 + 6 * maxPages`, plus inspections. Select the smallest budget that answers the question. Larger requests keep the same 30-second timeout per call and can take longer overall.

Custom row limits or pagination pass GumCLI's verified `--max-items all` flag so its client item cap does not silently truncate a requested API page. This does not remove Google's limits. In the default mode GumCLI's profile cap can still apply; inspect it before treating a 1,000-row request as 1,000 available rows. The opt-in pagination mode requires raw Search Analytics JSON, validates its rows, and fails if a wrapper or malformed response prevents reliable pagination. It does not silently reinterpret unknown output.

Even an export that stops on an empty page is not a complete keyword census. The API returns top rows, privacy rules omit queries, and per-day/search-type limits apply. Use a bulk export or an appropriately scoped daily export when the API result is insufficient. Do not sum grouped query rows to reconstruct property totals, or average page CTR/positions without the appropriate denominators. Use property totals to distinguish a sparse query table from no recorded impressions. [GumCLI Search Console guide](https://gumcli.dev/search-console) · [Search Analytics API](https://developers.google.com/webmaster-tools/v1/searchanalytics/query) · [API export limits](https://developers.google.com/webmaster-tools/v1/how-tos/all-your-data)

## Research keywords with optional Keyword Planner access

**CURRENT OVERRIDE — provider change checked 6 December 2026:** Google now grants Ads API access to the Cloud project; developer tokens were sunset on 9 September 2026. For new setup follow the [current Cloud Ads access recipe](google-console-recipes.md#optional-keyword-planner-and-current-google-ads-access) before the preserved compatibility instructions below. Do not apply for a new token in the manager API Center. GumCLI 2.3.3 still documents a stored developer-token header; use an existing token only when that installed client requires it, or verify an updated compatible client. Do not invent a token. If the client cannot use the current access flow, record the tooling gap and use the UI/manual research fallback. The exact Ads OAuth scope is `https://www.googleapis.com/auth/adwords`; it is not a read-only scope, so use the separate `seo-keywords` profile and read operations only. [Google migration policy](https://developers.google.com/google-ads/api/docs/api-policy/developer-token).

Use this section during keyword research when estimates would help. Keep ad spend at $0. Read Keyword Planner data without creating campaigns or running ads. If access is unavailable, continue with live results and customer questions and mark volume unknown.

1. Reuse an authorized Google Ads profile when available. Otherwise register an operator Desktop OAuth client for a separate profile such as `seo-keywords`. Reuse the hidden-input client registration above, but replace `--profile seo` with `--profile seo-keywords` for that registration. Keep the `seo` Search Console profile read-only.
2. Enable the **Google Ads API** in the operator's Cloud project. Obtain an eligible developer token through a Google Ads manager account. Identify the accessible client customer ID. A pending token, missing account access, or incomplete account setup can block research even after OAuth succeeds. Follow [GumCLI Google Ads setup](https://gumcli.dev/auth-guides/google-ads) for current requirements.
3. Store the developer token through hidden input and authorize Google Ads. The Google Ads OAuth scope is broader than Search Console's read-only scope. Authorize this separate setup only when it is in scope. Use only `gum read` for keyword research.

```bash
printf 'Paste the Google Ads developer token and press Enter: '
read -rs GUM_SEO_ADS_TOKEN
printf '\n'
printf '%s' "$GUM_SEO_ADS_TOKEN" |
  gum --profile seo-keywords auth use-ads-developer-token --stdin
unset GUM_SEO_ADS_TOKEN

gum --profile seo-keywords auth login --service googleads
```

4. Inspect the installed command contracts before using them. These operations were checked against GumCLI 2.3.3. Both take flat arguments, unlike the Search Console `body` examples above.

```bash
gum describe googleads.keywordPlanIdeas.generateKeywordIdeas
gum describe googleads.keywordPlanIdeas.generateKeywordHistoricalMetrics
```

5. Replace the example customer ID, keywords, location, language, and optional seed URL. Use the ten-digit client customer ID without hyphens, not the manager ID. These examples use United States searches in English. Select the actual buyer's market rather than the operator's location. If access uses a manager, add its digits-only `loginCustomerId` to each request. Keep credentials out of argument JSON.

```bash
gum --profile seo-keywords read googleads.keywordPlanIdeas.generateKeywordIdeas \
  --args '{"customerId":"1234567890","keywords":["product photo editor","edit product photos"],"url":"https://www.example.com/","geoTargetConstants":["2840"],"language":"1000","keywordPlanNetwork":"GOOGLE_SEARCH","pageSize":50}' \
  --output json

gum --profile seo-keywords read googleads.keywordPlanIdeas.generateKeywordHistoricalMetrics \
  --args '{"customerId":"1234567890","keywords":["product photo editor","edit product photos"],"geoTargetConstants":["2840"],"language":"1000","keywordPlanNetwork":"GOOGLE_SEARCH"}' \
  --output json
```

6. Record the source, date, market, average monthly searches, available monthly history, and merged close variants. Estimates are rounded. Missing metrics do not prove no demand. Omitting the country or language broadens the figures, so do not present those results as local demand. Competition and bids describe advertisers, not organic ranking difficulty or our conversion rate. Compare the live results before choosing a page.

[Keyword Planner guide](https://gumcli.dev/keyword-planner) · [Google metric definitions](https://support.google.com/google-ads/answer/3022575)

## Review and pick one change

Run the bundled report weekly when requested. Compare the same search type, query, page, country, and device filters where practical. Preserve the before-change baseline. Review early signals around day 14 and finalized 28-day comparisons around day 28. Do not promise results within those periods. Use longer windows when counts are small, and account for seasonality and changes to the product.

| What the report shows | Start here |
| --- | --- |
| Key page missing from Google's index | Check live fetch, robots rules, `noindex`, canonical, sitemap entry, and internal links. |
| Key pages indexed and useful query data is sparse | Improve the page that already best answers the buyer's job and offers a working action. Use real search results and customer language. |
| Relevant queries have impressions around positions 5 to 20 | Inspect the live results and existing answer. Add a missing useful section, example, or relevant incoming internal link. The position range is a review filter, not a promise that one edit reaches page one. |
| A relevant query shows the page prominently but rarely earns a click | Inspect the results and test a clearer title or opening. Compare the same query and page. |
| A page loses clicks across comparable periods | Check query mix, impressions, position, seasonality, indexing, and recent changes before deciding whether to refresh it. |
| Multiple pages answer the same need | Compare their purpose and performance. Improve or merge redundant answers, redirecting only to an equivalent destination. Preserve useful distinct pages. |
| Related queries suggest a distinct job the homepage barely covers | Build one focused page with proof and a direct next action. Link it from a useful public page. |
| Clicks grow but few people complete the first action | Test the signup and product flow, then fix the step blocking completion. |
| People complete the action but rarely buy | Check audience fit, the offer, pricing, and checkout against real behavior. More articles may not fix the issue. |

End the review with one selected page or qualified outreach target, the evidence, a concrete reviewable change or draft, and its next measurement window. Retain the previous page, date of change, query/page cohort, and product conversion evidence. A report alone does not finish an execution request. Use the brief in [research, articles, and distribution](content-and-distribution.md) before writing.

When recurring monitoring is requested, define the property, views and query filters, time zone, cadence, data lag, maximum reads/provider spend, allowed actions, notification destination, and stop condition before creating it. Have each run read data, diagnose a specific change, produce a reviewable page/content/outreach result within its authorization, verify the served result after any permitted publication, and compare it again on the same cohort. Alert on failed collection separately from an observed traffic change. Use the requested thresholds and longer windows for low counts; do not turn a small random change into an emergency. This reference does not itself create a schedule. Follow [Google sign-in and alerts](google-sign-in-and-alerts.md) for the launch alerts and [query filters](query-filters.md) for reusable query cohorts.

## Check AI visibility separately

Check **Settings → Search generative AI** in Search Console when relevant. Inspect the **Generative AI performance report** for supported Google AI impressions. The report can be absent when impressions are insufficient. Use its export if the installed GumCLI operation catalog does not expose it. Do not claim the bundled Search Console script collects this separate report without checking support.

The Google AI report contains data included in Web search reporting. Do not add both totals as if they represented separate audiences. The report does not measure ChatGPT or Perplexity recommendations. Save any manual AI checks as dated observations, with brand mentions and source citations recorded separately. [AI inclusion control](https://support.google.com/webmasters/answer/16908024) · [AI performance report](https://support.google.com/webmasters/answer/16984139)

## Add scoped evidence without inventing CLI capabilities

For an exact country/query exclusion example, use the [brand/query GumCLI request](measurement-and-panels.md#read-the-same-cohort-through-gumcli). Verify `gum describe searchconsole.searchanalytics.query` and the installed help first. It retains `siteUrl` plus nested `body`, JSON-escaped regex, finalized periods and the selected filters. It is an example, not a completed Google read. The bundled report adapter does not gain country/device/query flags from this documentation.

Recheck the [actual Google/Bing AI reports](measurement-and-panels.md#recheck-current-reporting-capability) and use native exports when the installed catalogue does not expose their fields. Current Google AI help includes clicks, impressions and CTR; its overlap with Web is unchanged. A supported impressions column is not a statement that impressions are the only available metric. Keep API availability, successful empty data, denied access and missing report eligibility distinct. GumCLI reads evidence; publishing code, CMS edits, outbound distribution and model-answer collection still require their own authorized capability.

Documentation discrepancy checked 2026-12-06: the provider's public Search Console guide displays flattened request examples, while installed2.3.3 operation summaries explicitly require `args.body` for Search Analytics and URL Inspection. The working examples in this skill keep the nested-body form. Re-run `gum describe` after upgrading and inspect the actual binding; do not flatten requests solely to match an unversioned guide or treat a generated example as stronger evidence than the operation contract. No account read was made during this skill update.
