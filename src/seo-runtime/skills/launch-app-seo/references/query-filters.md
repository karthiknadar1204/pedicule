# Search Console query filters

Use these filters when an authorized property already has query data. Before a site has exposure, use [prelaunch research](project-and-research.md). Search Console records searches where this property appeared. It does not expose the full market, private assistant prompts or every search that occurred. A long or imperative query is a research clue, not an AI-user detector.

## Apply a filter and inspect the actual page

1. Open Performance, choose Search results and record finalized dates, search type, country and device. Save the unfiltered baseline. For seasonality, compare equivalent periods.
2. Select Add filter, Query, Custom regex, Matches regex. Paste the pattern itself, without Markdown backticks or slash delimiters. Use Doesn't match regex for an exclusion.
3. Review matched examples before export. Check that a relevant query is included and an unrelated one is excluded. Adjust vocabulary for the actual product, market and language.
4. Sort by relevant impressions or change, then inspect query plus page pairs. Open the actual URL and current search results. High impressions and few clicks can reflect position, result features, broader query mix, intent or a weak promise, as well as a missing answer.
5. Choose an existing-page edit when it serves the task. Create a new page only for a distinct useful answer. Save filter, dates, rows, selected URL, baseline and proposed change in the brief.

## Twenty families

These adapted examples use a small RE2 syntax subset: anchors, alternation, groups, character classes, word boundaries and repetition. They use no lookaround or backreferences. `(?i)` makes the lexical examples explicitly case-insensitive. The word-count expressions accept one or more ordinary whitespace separators and reject leading/trailing whitespace. Normalize an exported string deliberately before a local comparison; do not silently change the production filter.

### 1. Four or more words

```regex
^(?:\S+\s+){3,}\S+$
```

Example match: "best photo editor online". Fixture ID: `four_words`.

#### Five-word variant from the later review

```regex
^(?:\S+\s+){4,}\S+$
```

This is the explicitly requested **five or more words** variant, alongside the preserved four/eight/ten-word families. The supplied `^(\S+\s){4,}\S+$` uses a single separator; this normalized variant accepts one or more separators and rejects leading/trailing whitespace. Test the exact production expression and keep JSON escaping intact. The example “this tabs content is being shared” has six words. Length alone does not identify a question, missing page or AI origin. Apply the question-opening family separately when that is the desired cohort.

After matching, inspect the actual query/page/intent and existing answer before adding a useful subheading/FAQ, improving the page, creating a distinct page, gathering evidence or choosing no change. Use the [page decision record](page-improvement-recipes.md) and [brand/query measurement](measurement-and-panels.md#inspect-brand-and-query-mix-before-ctr-work); high impressions with low clicks are an investigation candidate, not an edit command.

### 2. Eight or more words

```regex
^(?:\S+\s+){7,}\S+$
```

Example match: "how can i compress this pdf without losing quality". Fixture ID: `eight_words`.

### 3. Ten or more words

```regex
^(?:\S+\s+){9,}\S+$
```

Example match: "how can i make a smaller pdf for this application form". Fixture ID: `ten_words`.

### 4. Question openings

```regex
(?i)^(?:who|what|when|where|why|how|which|can|could|should|would|will|do|does|did|is|are|was|were|has|have|had)\b
```

Example match: "How can i export png". Fixture ID: `questions`.

### 5. Request-style openings

```regex
(?i)^(?:give me|show me|help me|explain|recommend|suggest|generate|summari[sz]e|create|list|compare|find me|tell me)\b
```

Example match: "show me a simple invoice". Fixture ID: `imperatives`.

### 6. How-to and instructions

```regex
(?i)\b(?:how to|how do i|guides?|tutorials?|step by step|walkthroughs?|instructions?|getting started)\b
```

Example match: "a guide to compression". Fixture ID: `how_to`.

### 7. Learning and explanation

```regex
(?i)\b(?:learn|learning|explain|explainer|understand|understanding|beginner|basics|methods?)\b
```

Example match: "pdf basics for beginners". Fixture ID: `learning`.

### 8. Definitions and glossary

```regex
(?i)\b(?:what is|what are|define|definitions?|meanings?|stands for|acronyms?)\b
```

Example match: "what is a webhook". Fixture ID: `definitions`.

### 9. Yes-or-no question openings

```regex
(?i)^(?:can|could|should|would|will|do|does|did|is|are|was|were|has|have|had)\b
```

Example match: "does this work offline". Fixture ID: `yes_no`.

### 10. Problems and troubleshooting

```regex
(?i)\b(?:fix|fixing|errors?|issues?|problems?|not working|broken|troubleshoot(?:ing)?|repair|failed|failure|unable to)\b
```

Example match: "export not working". Fixture ID: `problems`.

### 11. Comparisons and switching

```regex
(?i)\b(?:vs|versus|compare|compared|comparing|comparisons?|alternatives?|competitors?|instead of|replacements?|better than|difference between|switch from|switching from)\b
```

Example match: "alpha vs beta". Fixture ID: `comparisons`.

### 12. Prices and billing

```regex
(?i)\b(?:prices?|pricing|costs?|fees?|subscriptions?|how much|per month|per year)\b
```

Example match: "photo editor pricing". Fixture ID: `pricing`.

### 13. Reviews and independent opinion

```regex
(?i)\b(?:reviews?|ratings?|reddit|trustpilot|g2|capterra|worth it|testimonials?)\b
```

Example match: "alpha reviews reddit". Fixture ID: `reviews`.

### 14. Recommendations and rankings

```regex
(?i)\b(?:best|top|better|cheapest|top[- ]rated|recommended|recommendations?|highest rated)\b
```

Example match: "best tool for freelancers". Fixture ID: `best`.

### 15. Purchase or acquisition language

```regex
(?i)\b(?:buy|purchase|order|shop|checkout|hire|book|booking|reserve|reservation|appointment|demo|quote|sign up|free trial|sale|deals?|discount|coupons?|promo(?:tional)? codes?|affordable|budget|cheap|clearance)\b|\bunder\s+[$€£]?\d+
```

Example match: "book a photo session". Fixture ID: `transactional`.

### 16. Freshness and dates

```regex
(?i)\b(?:latest|new|newest|recent|recently|updated|up to date|current|this year|this month|new release|new version)\b|\b20\d{2}\b
```

Example match: "best editors 2026". Fixture ID: `freshness`.

### 17. Support and reputation

```regex
(?i)\b(?:customer service|support|warrant(?:y|ies)|refunds?|return policy|returns?|complaints?|legit|scam|trustworthy)\b
```

Example match: "alpha refund policy". Fixture ID: `support`.

### 18. Product specifications and capabilities

```regex
(?i)\b(?:features?|specs?|specifications?|options?|versions?|models?|quality|compatible|compatibility|dimensions?|colors?|colours?|sizes?|sizing)\b
```

Example match: "compatible image formats". Fixture ID: `features`.

### 19. Software and integrations

```regex
(?i)\b(?:tools?|software|apps?|systems?|platforms?|applications?|programs?|solutions?|portals?|suites?|services?|integrations?|apis?|webhooks?)\b
```

Example match: "webhook testing software". Fixture ID: `software`.

### 20. Availability and location language

```regex
(?i)\b(?:near me|nearby|nearest|open now|opening hours?|opening times?|available|availability|in stock|out of stock|online|delivery|pickup|same day)\b
```

Example match: "photo printing near me". Fixture ID: `availability`.

The `questions` and `yes_no` sets overlap. `learning`, `how_to`, `reviews` and `support` can overlap too. A query belongs to more than one research cohort; do not add those cohort totals as unique demand. Terms such as `online`, `new`, `service`, `best` and `book` are broad. Inspect intent before classifying a result as local, transactional or commercial. The year expression includes old and future years; freshness needs manual interpretation.

These are English examples. RE2 `\b` uses ASCII word characters, so it is a poor boundary rule for many languages and scripts. Research native vocabulary and scripts, then use literal phrases or tested language-appropriate boundaries. Do not reject all non-English questions because they lack an English question word.

## Brand, page type and combined intent

For a brand/nonbrand split, build the actual brand names, common spellings and relevant product names from verified facts. Escape regex metacharacters. `(?i)\b(?:acme|acmephoto)\b` is a demonstration for those two literal names, not a universal brand filter. A brand containing punctuation or non-ASCII text needs its own boundary tests. Keep branded diagnosis separate from unbranded opportunity reporting.

For page-type filtering, choose the Pages dimension and use the real route structure. For example, `/guides/` finds that path segment in a full URL, while `https://example\.com/(?:category|collections)/[^/?#]+/?$` targets one level on that exact host. Check the live canonical URL and subcategory depth before using it. These are URL filters, not query filters.

A service-or-location expression such as `plumber|austin` admits either term on its own. To require both, use a tested sequence in both orders, for example `(?i)(?:\b(?:plumber|plumbing)\b.*\b(?:austin|round rock)\b|\b(?:austin|round rock)\b.*\b(?:plumber|plumbing)\b)`. The word `plumber` still does not prove the business actually serves the requested area.

## API JSON and local tests

In JSON, encode a regex backslash twice. The UI value `\b` is a boundary; the JSON source must contain `\\b`. A JSON `"\b"` decodes to a backspace character and silently changes the filter. Use a JSON encoder rather than manually combining shell quoting and patterns. This example is the Search Analytics request body; [GumCLI](gumcli.md) supplies the surrounding `siteUrl` request shape.

```json
{
  "startDate": "2026-10-01",
  "endDate": "2026-10-28",
  "type": "web",
  "dataState": "final",
  "dimensions": [
    "query",
    "page"
  ],
  "dimensionFilterGroups": [
    {
      "groupType": "and",
      "filters": [
        {
          "dimension": "query",
          "operator": "includingRegex",
          "expression": "(?i)\\b(?:pricing|costs?)\\b"
        },
        {
          "dimension": "query",
          "operator": "excludingRegex",
          "expression": "(?i)\\b(?:acme|acmephoto)\\b"
        }
      ]
    }
  ],
  "rowLimit": 1000
}
```

Replace the dates, brand list and expression with the actual reviewed scope. Page through results when needed and retain omitted-query limitations. An empty successful response is different from a failed call. API row limits and privacy filtering mean an export is not a complete keyword census.

Packaging validation checked all twenty patterns against eighty positive and negative synthetic query examples with an already-installed Go toolchain. Go's documented RE2-compatible engine compiled each pattern, the examples matched as expected, and JSON round trips preserved backslashes. The development fixture remains outside the installed skill. This is an offline syntax/matching check, not a live Search Console test or a ranking result. Before using a selected expression, verify representative matches and exclusions in the actual query report.

## Source basis

The twenty families adapt the visible checklist in [source 108](https://x.com/jakezward/status/2125280032662696172) and its [quoted original](https://x.com/jakezward/status/2125228444531179554). Long-query examples also appeared in [source 080](https://x.com/ethanplusai/status/2127089459363520723). They are search-exposure filters, not causal growth methods. Keep [Google's report definitions](https://support.google.com/webmasters/answer/7576553), [data limitations](https://support.google.com/webmasters/answer/17010575) and the actual installed command contract authoritative.
