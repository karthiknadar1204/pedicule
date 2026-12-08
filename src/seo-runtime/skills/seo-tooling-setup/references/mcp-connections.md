# Connect and verify an SEO provider

Use this reference when live data or a service action is needed and the existing tools cannot supply it. The endpoints below come from the reviewed Illyism README. No endpoint's live authentication or current commercial contract was tested by that static review. Check the provider's current instructions before connection.

## Choose the data and permission

Record the buyer task and missing evidence first. Then record the provider, underlying data source, chosen account/workspace/property, requested read or write operations, market, data freshness, price, rate limits, retention, and any recurring charge. Keep a cost unknown when the public documentation does not establish it.

Use an existing connector when it provides the needed data. A marketplace connection in the current host can be sufficient; another MCP configuration may add no value. A skill installation does not create a provider account or grant Google access.

| Optional service | Endpoint | What to establish before use |
| --- | --- | --- |
| [LinkDR GSC](https://linkdr.com/gsc) | `https://linkdr.com/mcp` | README advertises four free read-only GSC tools, including analytics, inspection, and sitemap reads. The endpoint also exposes project and commercial quote/checkout operations. Reuse GumCLI unless the hosted interface solves a real problem. Confirm the Google account, selected sites, grant, limits, and operation list. |
| [AI SEO Tracker](https://aiseotracker.com) | `https://aiseotracker.com/api/agent/mcp` | Check the provider's [MCP instructions](https://github.com/Illyism/aiseotracker-mcp), required account and authorization, plan, prompt limits, underlying engines, market, raw answers, and meaning of its metrics. API-model observations and consumer-app results are different data. |
| [Scribiz](https://scribiz.com) | `https://scribiz.com/mcp` | Check account/API authentication, media limits, transcription price, supported URL or upload inputs, storage, and output. Verify a small authorized transcript against the original recording before relying on it. |
| [Awesome Tools](https://awesome.tools) | `https://awesome.tools/mcp` | Reviewed [MCP documentation](https://github.com/Illyism/awesome-tools-mcp) and skill describe public research plus submission and backlink-verification actions. Inspect the current tool schemas and listing terms. A tool that can submit or send feedback is not a read-only research operation. |

For LinkDR's hosted GSC route, its README directs the user to connect Google at `https://linkdr.com/gsc` and select sites. Treat the browser consent as a separate grant. An existing GumCLI token is not automatically shared with that service. Confirm the visible grant and intended sites before completing a new connection.

Awesome Tools' reviewed documentation says its public MCP does not require an API key. Recheck that contract before using it. A real listing request still transmits contact/intake data and may cause status email. A preview, saved submission, successful backlink check, scheduled listing, public listing, and indexed page need separate evidence. A checkout URL is not a completed purchase. Assess reciprocal backlink requirements and paid listings against current link policy and genuine advertising/referral value.

## Configure the actual host

Use [provider execution recipes](provider-execution-recipes.md#host-configuration-and-first-read) for current direct operating links, account-selection steps, and an actual first-read example for each hosted option. For Brave's separate API-backed search tool, follow [the complete Brave setup](provider-execution-recipes.md#optional-brave-search-mcp). Submitting a URL to Brave Search belongs to the main launch workflow and does not require this API integration.

When the existing task authorizes a connection, inspect the host's current configuration and reuse a matching endpoint. For a generic MCP client, enter the chosen name, Streamable HTTP transport, and exact URL using that client's documented setup. Add authentication only as the provider specifies. Keep tokens in the host's credential or secret store.

Installed Codex CLI help on 2026-12-05 verified the `mcp add NAME --url URL` contract. These are alternative configuration examples, not instructions to connect all four:

```bash
codex mcp add linkdr --url https://linkdr.com/mcp
codex mcp add aiseotracker --url https://aiseotracker.com/api/agent/mcp
codex mcp add scribiz --url https://scribiz.com/mcp
codex mcp add awesome-tools --url https://awesome.tools/mcp
```

If the chosen provider supports OAuth and the host requests it, Codex has this login command:

```bash
codex mcp login linkdr
```

The command's existence does not prove that any particular endpoint supports OAuth. For a documented bearer token, the verified Codex add option is `--bearer-token-env-var ENV_NAME`. Use the provider's actual credential mechanism and inspect `codex mcp add --help` before a later setup. Never paste a secret into a URL or example command argument.

Claude Code's reviewed source example uses `claude mcp add --transport http NAME URL`. Check that host's installed help before using it. A browser/chat host without configurable MCP can use an existing connector, a public provider page, or an authorized export instead.

## Verify a connection

1. Confirm the host loaded the chosen endpoint and inspect the actual tool list and schemas.
2. Confirm the intended account, property/workspace, market, and grant using a permitted read. A configuration entry alone does not establish access.
3. Read a small known item, such as the intended verified property or a published public listing. Check raw fields against the source where possible.
4. Record status as connected and tested, configured but untested, access denied, unavailable, or successful with no data. Keep those outcomes distinct.
5. Record which operations are appropriate for the current task. A commercial, publication, submission, or recurring action still needs authorization for that action, even when the same endpoint also supplies free reads.

For sampled AI visibility, retain the prompt, date, market, exact product/model, repeat count, raw answer, cited URLs, and failures. Classify brand mention, positive recommendation, owned citation, third-party citation, referral visit, and product completion separately. An aggregated provider score is not proof that the consumer product recommends the app.

For backlink work, retain the exact referring page, destination, link attributes, relevance, editorial mechanism, observed status/date, estimated audience, and referral reason. A provider's DR, traffic estimate, or citation count is not Google approval. Distinguish an earned reference from a commercial placement.

Connection is complete only when the needed read works for the right scope and the remaining limits are recorded. Return its useful evidence to `launch-app-seo`; keep publication and distribution in that workflow.

Before using the result as a baseline, apply the [collector evidence contract](collector-evidence-contract.md). It supplies the run record, actual API/native-product surface distinction, raw-answer labels, valid-empty/partial/failure handling and repeated-panel denominators. Retain the loaded schema rather than assuming every advertised tool is available or every “read” is free of cost or stored state.

## Local technical collection and direct APIs

The four hosted options above remain separate alternatives. An optional local SEOmator server uses **stdio**, launched as `seomator mcp`; it is not a fifth hosted URL. Read [technical and store preflight](technical-and-store-preflight.md#use-the-actual-stdio-mcp-contract) for the actual nine tool schemas, run polling, crawl bounds, audit retention, and network permissions. The repository's root `.mcp.json` configures a development shadcn server, not the audit server. The compliance repository supplies local procedures/helpers and no MCP endpoint.

Direct Ahrefs API access is also a separate provider route, not permission inherited from GumCLI or one of these MCPs. See [its current API scope and cost distinctions](alternatives.md#direct-ahrefs-api-as-an-optional-data-provider), including the free Domain Rating endpoint exception. A key, subscription, connector entry, and successful scoped data read are different states. This reference does not create an account/key, connect a provider, or authorize a metered request.
