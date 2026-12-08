# Exact Google, search ownership, and alert setup recipes

Use these recipes at their existing workflow stages: stage 12 for customer login and alerts, stage 13 for search ownership, stage 14 for the separate operator reporting client. Official documentation checked **6 December 2026**. Console links require the intended Google account and selected project/property; authenticated controls were not exercised during this documentation update. Record the actual current labels and result when executing.

## Entry links and account selection

| Work | Open this URL | Select before changing anything |
| --- | --- | --- |
| Google Cloud project | [Project dashboard](https://console.cloud.google.com/home/dashboard) | Account avatar, then top project selector; copy the actual project ID from Project info |
| Enable operator reporting API | [Search Console API library](https://console.cloud.google.com/apis/library/searchconsole.googleapis.com) | The project issuing the operator's Desktop OAuth client |
| Customer consent identity | [Branding](https://console.developers.google.com/auth/branding) | The product's production Google project |
| User audience | [Audience](https://console.developers.google.com/auth/audience) | Same project; public sign-in and operator-only reporting need not share one project |
| Requested scopes | [Data Access](https://console.developers.google.com/auth/scopes) | Same project and actual requested access |
| OAuth clients | [Clients](https://console.developers.google.com/auth/clients) | Correct Web/native/Desktop client |
| Additional scope review | [Verification Center](https://console.developers.google.com/auth/verification) | Product project; review is distinct from publishing branding |
| Domain ownership and search reports | [Search Console](https://search.google.com/search-console/) | Account with property permission; top-left property selector |
| Bing property | [Bing Webmaster Tools](https://www.bing.com/webmasters/) | Actual site in the site selector |
| Alert project | [Apps Script dashboard](https://script.google.com/home) | Intended script owner and selected script project |

For Google console deep links, append `?project=YOUR_PROJECT_ID` to pin the known project, for example `https://console.developers.google.com/auth/branding?project=YOUR_PROJECT_ID`. Replace the placeholder; an `authuser` number is browser-session-specific and is not proof of the correct account. If a link redirects to an introduction, sign in and reselect the account/project. Public help is not evidence that configuration has been saved.

## Stage 12A: customer Google sign-in and branding

1. Open the project dashboard above; select the production project. Read the actual auth framework's callback first. Copy its complete callback into the project record with no client secret. Do not substitute an operator Desktop client for a Web login.
2. Open **Branding**. If this is a new Auth Platform setup, choose **Get Started**, enter app name and monitored support email, choose the intended audience, provide developer contact and complete the policy acknowledgement. Save. Return to Branding for the remaining public identity fields.
3. Fill **App name**, eligible **User support email**, logo if used, homepage, privacy URL, applicable terms URL, authorized domains and developer contacts. Use the actual app name everywhere. Authorized domains are registrable domains such as `example.com`, not `https://example.com/path`. The logo chooser supplies current constraints. The support-email selector may require the signed-in Google account or a managed Google Group rather than arbitrary free text.
4. Publish signed-out homepage and same-domain privacy pages. The homepage describes the product and links to privacy. The privacy page must describe actual Google data use; use the following filled structure only after replacing the bracketed facts: “When you choose Google sign-in, we receive [name, email, profile image actually returned] to [create/sign in to your account]. [Processor] processes authentication. We store [actual fields] for [actual retention]. We share data with [actual service/purpose] and support deletion at [real process].” Remove a field the implementation does not receive; do not promise retention/deletion behavior the app lacks.
5. Verify each authorized domain using the Search Console recipe below. A Search Console domain owner must also be associated with the Google project as required by Google's review. Read **IAM & Admin → IAM** in the [IAM console](https://console.cloud.google.com/iam-admin/iam) to confirm the responsible project account; grant only the needed role when authorized.
6. Open **Clients → Create client → Web application** for a web product. Set an identifying name. **Authorized JavaScript origins** contain scheme and host, with port where used, and no path; add only origins actually needed. **Authorized redirect URIs** contain the precise callback, including path and trailing slash. Server frameworks may not need a browser origin entry; follow their integration. Save, then place credentials in the server/auth provider's secret configuration and redeploy normally. Native clients use their actual platform identity and release requirements.
7. Open **Data Access → Add or remove scopes**. Compare configuration to the real authorization request. Basic Google sign-in uses `openid`, `email`, `profile`; add extra API scopes only for a real feature. Save. Customer sign-in does not require Search Console permission. Inspect each additional scope's classification; sensitive/restricted review is a separate process.
8. Open **Audience**. For a public product select **External**; while **Testing**, use **Test users → Add users**, add designated testers and Save. Complete a real authorized test sign-in. When release-ready, use **Publish app** for production and read the confirmation. Internal is only for the eligible organization; Personal is not a public-app alternative.
9. Back in **Branding**, save final information and choose **Verify Branding**. Read the actual detected issues; fix them and rerun, or use the offered manual-review route when appropriate. Record the review as pending until it passes. On **Ready to publish**, choose **Publish branding**. Google's current documentation gives seven days to publish a compliant verification result before re-verification is needed; inspect current status rather than assuming it remains valid.
10. If requesting sensitive/restricted access, open **Verification Center** after published branding, review **Data access**, declare the actual scopes and provide the requested justification, related feature links and demonstration. Read each submission requirement; an authorized review submission is not approval. Check support/developer contact mail and both console pages for questions and status.
11. In a clean signed-out session, test Google sign-in and its destination, logout and any relevant account-linking/deletion journey. For a Web callback mismatch compare the complete sent URI byte-for-byte against the saved redirect. Record project/client type, public URLs, published audience, branding state, scope-review state, tested build and result. Do not put credentials in this record.

Sources: [consent setup](https://developers.google.com/workspace/guides/configure-oauth-consent), [Web client setup](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid), [branding field rules](https://support.google.com/cloud/answer/15549049), [brand-review sequence](https://developers.google.com/identity/protocols/oauth2/production-readiness/brand-verification). Read each linked section for current requirements when its branch applies.

## Deploy the optional Apps Script alert adapter

Use the existing monitoring service first. This is a small optional fixed-recipient email adapter for a backend, not a public contact form. It has no configurable-recipient request field. It accepts only bounded operational fields and uses best-effort cache deduplication/rate control; Apps Script quotas and cache eviction still apply. It is not a durable queue or exactly-once delivery system.

### Configure and deploy

1. Open [Apps Script](https://script.google.com/home) → **New project** (or select the existing alert project). Rename it for the app/environment. Replace the editor's sample code with the complete [apps-script-alerts.gs](../assets/apps-script-alerts.gs) asset and Save.
2. Generate the shared secret in a password manager or `openssl rand -hex 32`; store it privately in the app's secret manager. Open **Project Settings → Script properties → Add script property** and add these exact names, then Save:

   | Property | Value |
   | --- | --- |
   | `ALERT_SHARED_SECRET` | Random secret, at least 32 characters; identical backend value |
   | `ALERT_RECIPIENT` | One fixed monitored recipient email, no comma-separated list |
   | `ALERT_MAX_PER_MINUTE` | Optional integer 1–30; default `5` |

3. In the editor's function selector choose **authorizeAlertEmail** → **Run**. Review the requested email-sending permission using the intended owner and allow only when appropriate. This function checks configuration/quota; it sends no email. If Google/Workspace policy blocks the required deployment or permission, record the blockage and use the existing authenticated monitoring service; do not widen unrelated organization settings.
4. Choose **Deploy → New deployment → Select type (gear) → Web app**. Set a descriptive version. Choose **Execute as: Me** (the authorized script owner). For an ordinary backend without Google browser cookies, **Who has access: Anyone** must be available for this shared-secret adapter. This intentionally makes the endpoint reachable while the handler enforces its secret; it is not suitable when organizational policy requires Google-authenticated access. Read the selection, then Deploy and copy the Web app URL ending in **`/exec`**.
5. **Deploy → Test deployments** yields **`/dev`**, which only script editors can access and uses latest saved code. Do not put `/dev` into the backend. To release later edits choose **Deploy → Manage deployments → Edit (pencil) → Version → New version → Deploy** for the selected deployment; retain the new deployment state and the actual `/exec` URL.
6. Put `SEO_ALERT_ENDPOINT` (the actual `/exec` URL) and `SEO_ALERT_SECRET` (the matching secret) in the backend's server-side secrets. Redeploy that service. Neither value belongs in client bundles, page content, Git, logs or screenshots. The recipient remains in Script properties, never in request JSON.

For the optional monitoring runner, store the shared secret as raw text in a private file with mode `0600`, outside the repository. Create the parent directory with mode `0700`. A hidden-input creation recipe is below; choose your actual private path, then reference it as `secretFile` in the runner configuration. The file contains only the secret, not a JSON wrapper.

```bash
python3 - <<'PY'
import getpass, os
from pathlib import Path
folder = Path.home() / ".config" / "seo-monitor"
folder.mkdir(mode=0o700, parents=True, exist_ok=True)
if folder.is_symlink():
    raise SystemExit("Select a private directory, not a symlink")
os.chmod(folder, 0o700)
secret = getpass.getpass("Alert shared secret (hidden): ")
if len(secret) < 32:
    raise SystemExit("Secret must have at least 32 characters")
path = folder / "alert-secret"
fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
with os.fdopen(fd, "w") as handle:
    handle.write(secret)
print("Created private alert-secret file; keep it outside Git")
PY
```

If the file already exists, inspect its owner/permissions and reuse or rotate it deliberately rather than overwrite it blindly. Never paste its contents into a report.

### Payload and response contract

Request JSON has exactly these allowed keys. `app`, `environment`, `category`, `correlationId` are 1–80 characters using letters, digits, dot, underscore, colon or hyphen, starting with a letter/digit. `severity` is `info`, `warning`, `critical` or `resolved`. `timestamp` is an ISO-style datetime. Optional `message` is at most 240 single-line characters containing a safe operational summary only. Exclude user identifiers, raw errors, provider payloads, passwords, tokens and customer content. Generate these fields from an allowlist, not by forwarding an exception object. Body limit is 4,096 characters.

```json
{"secret":"<server-held secret>","app":"magnify","environment":"production","category":"seo-report-test","severity":"info","timestamp":"2026-12-06T00:00:00Z","correlationId":"operator-test-unique-id","message":"Harmless operator delivery test"}
```

The handler returns JSON: `{"ok":true,"status":"sent"}` after MailApp accepts the request, or `{"ok":true,"status":"duplicate"}` for a recently repeated same event. Neither proves inbox receipt. Rejections are `{"ok":false,"error":"unauthorized"}`, `invalid_payload`, `configuration`, `rate_limited`, `busy` or `delivery_failed`. Apps Script **TextOutput has no HTTP-status setter**: a handled rejection can still return HTTP 200. Check the JSON `ok`/status and actual email, not HTTP status alone. Google may return a redirect or HTML authentication/platform error before the handler; that is not a valid adapter response.

### Positive and negative delivery test

Run the following only when sending the test email is authorized. It prompts privately for the secret, sends an invalid-secret request first and one valid request second, and checks the returned JSON without printing the request/secret. It uses `curl --location` for ContentService's redirected response; it deliberately omits `-X POST` so a 302 response can be retrieved by GET without re-posting the secret to the response host.

```bash
python3 - <<'PY'
import datetime, getpass, json, subprocess, uuid
from urllib.parse import urlparse
endpoint = input('Apps Script /exec URL: ').strip()
parsed = urlparse(endpoint)
if parsed.scheme != 'https' or parsed.hostname != 'script.google.com' or not parsed.path.endswith('/exec') or parsed.query or parsed.fragment:
    raise SystemExit('Use the exact https://script.google.com/.../exec deployment URL')
secret = getpass.getpass('Shared secret (hidden): ')
if len(secret) < 32:
    raise SystemExit('Secret must have at least 32 characters')
event = {'app':'seo-test','environment':'test','category':'delivery-test','severity':'info',
         'timestamp':datetime.datetime.now(datetime.timezone.utc).isoformat(),
         'correlationId':'test-'+uuid.uuid4().hex,'message':'Harmless operator delivery test'}
for supplied, expected in [('deliberately-invalid', False), (secret, True)]:
    payload = dict(event, secret=supplied)
    result = subprocess.run(['curl','--silent','--show-error','--location','--max-time','30',
                             '--header','Content-Type: application/json','--data-binary','@-',endpoint],
                            input=json.dumps(payload),text=True,capture_output=True,check=False)
    if result.returncode:
        raise SystemExit('Transport failed; inspect network/deployment privately')
    try: reply = json.loads(result.stdout)
    except ValueError: raise SystemExit('Expected JSON; inspect access/deployment and redirects privately')
    if not isinstance(reply, dict) or reply.get('ok') is not expected:
        raise SystemExit('Unexpected adapter result; inspect deployment privately')
    if expected and reply.get('status') != 'sent':
        raise SystemExit('Expected a fresh sent test, not duplicate or another status')
    if not expected and reply.get('error') != 'unauthorized':
        raise SystemExit('Invalid secret was not rejected as unauthorized')
    print('Positive send accepted' if expected else 'Invalid secret rejected')
PY
```

Open the fixed recipient inbox and confirm **exactly one** harmless message with the test correlation ID, and no message for the invalid-secret request. Repeat the valid payload only when specifically testing deduplication; within the cache window expect `duplicate` and no extra message. Record actual response/receipt time, owner, deployment version and how to disable the integration (remove/disable backend sender or archive the deployment). A failed send returns a generic error without echoing its payload. Cache eviction or retry after an uncertain delivery can still produce a duplicate; durable operational systems need their own outbox/idempotency design.

Sources: [web-app deployment and `/dev`](https://developers.google.com/apps-script/guides/web), [script properties](https://developers.google.com/apps-script/guides/properties), [MailApp and authorization](https://developers.google.com/apps-script/reference/mail/mail-app), [ContentService redirects](https://developers.google.com/apps-script/guides/content), [TextOutput methods](https://developers.google.com/apps-script/reference/content/text-output), [quotas](https://developers.google.com/apps-script/guides/services/quotas), [cache behavior](https://developers.google.com/apps-script/reference/cache/cache), [script locks](https://developers.google.com/apps-script/reference/lock/lock-service).

## Stage 13A: Google ownership, sitemap, inspection and notices

1. Open [Search Console](https://search.google.com/search-console/) with the owning account. In the top-left property selector choose **Add property**. Choose **Domain**, enter `example.com` without scheme/path, then **Continue**. For a genuinely narrower scope select **URL prefix** and enter its exact HTTPS prefix instead.
2. For Domain verification, copy Google's actual DNS TXT value. At the authoritative DNS host add the record at the indicated root/name (`@` is common, not universal). Keep unrelated TXT records. Save; wait for DNS propagation and select **Verify** back in Search Console. Retain the successful verification method without putting unrelated DNS values in the report. Verify using the chosen prefix method if Domain scope is unsuitable.
3. Select the verified property. Open **Settings → Users and permissions** ([direct users page](https://search.google.com/search-console/users)); confirm the reporting account has the intended access. A Full user can read reporting/inspection data. An authorized Owner is required to add/remove users: use **Add user**, enter the operator's actual Google address, select the needed permission and save. A new OAuth client does not grant site ownership by itself.
4. Open **Sitemaps** under the indexing area ([direct sitemap report](https://search.google.com/search-console/sitemaps)) with the property selected. Use an existing Owner account, or verify that the actual Full-user account offers submission. Google's [permissions table](https://support.google.com/webmasters/answer/7687615) lists sitemap submission for Owner and Full user, while its [Sitemaps report guide](https://support.google.com/webmasters/answer/7451001) says Owner is required; those official pages disagreed on the check date. Record the actual available control. If submission is unavailable, have the existing authorized Owner submit instead of silently broadening permissions. Enter the actual sitemap URL, for example `https://www.example.com/sitemap.xml`, then **Submit** once. Check the table for processing status, read errors and open the actual served XML if needed. Domain properties can require the complete URL; use the precise host you deployed.
5. Paste one priority canonical URL into the top URL-inspection bar and press Enter. Read the stored result, last crawl, indexing state and chosen canonical. Choose **Test live URL** to test the current release. For a suitable new/changed page, choose **Request indexing** when authorized, then retain the acknowledgement. Acceptance is not indexing.
6. Open **User settings → Email preferences** ([direct preferences page](https://search.google.com/search-console/user-settings/email-preferences)) and keep intended problem notices enabled. These settings belong to the signed-in user and apply across their properties; they are not a per-property recipient selector. Confirm the correct recipient account and actual receipt when a harmless test exists; do not manufacture a search incident to send email. Use **Messages**/notifications to review existing relevant issues. Interface labels vary by account; record the observed route.
7. For reporting use [GumCLI](gumcli.md), copy its exact returned `siteUrl`, and preserve empty successful reports. Use the relevant **Performance** report and Export when an installed API operation does not support a specific report. Do not infer clicks from a successful inspection.

Sources: [ownership](https://support.google.com/webmasters/answer/9008080), [permissions](https://support.google.com/webmasters/answer/7687615), [sitemap report](https://support.google.com/webmasters/answer/7451001), [inspection](https://support.google.com/webmasters/answer/9012289), [email preferences](https://support.google.com/webmasters/answer/140528).

## Stage 13B: Bing ownership and sitemap

1. Open [Bing Webmaster Tools](https://www.bing.com/webmasters/) and sign in using a supported account. Select the actual site if present; otherwise choose **Add a site**.
2. Choose either **Import from Google Search Console** and review Google's requested grant, select only the intended verified property and finish Import; or enter the exact site URL under the manual-add route, then use one offered verification method. For DNS/file/meta verification, copy Bing's actual value/file and verify at the specified host/location. Keep the proof in place afterward.
3. In the site's **Sitemaps** section choose **Submit sitemap**, enter the actual canonical sitemap URL and save. Read processing/errors. Under **URL Inspection**, enter a bounded priority URL and inspect live/crawl/index observations separately. Use a submission action only when requested and available; listing a site alone proves no indexing.
4. Review **Search Performance**, **Site Explorer** and available **AI Performance** reports. Export the relevant date window. Record the exact report, site, dates and dimensions; available AI reports do not expose every user prompt or every AI product.

Source: [Microsoft's setup guide](https://blogs.bing.com/webmaster/2025/6/Start-Using-Bing-Webmaster-Tools-to-Improve-Your-Site-Visibility/). If current controls differ, use the live site's current menu and save the observed path.

## Stage 13C: optional IndexNow request recipe

Use this only if the site lacks an existing CMS/CDN IndexNow integration and the selected deployment supports a public text key file. Reuse an existing working key; do not duplicate notifications through two integrations. The key is proof bound to this public host, not an account password.

1. Read [Bing's IndexNow start page](https://www.bing.com/indexnow/getstarted) and [protocol documentation](https://www.indexnow.org/documentation). Generate a 32-character hexadecimal key locally with `openssl rand -hex 16`, or use the site's Generate control. Keep the real value in deployment configuration; the example below is illustrative.
2. Create UTF-8 `<KEY>.txt` at the site's public root containing just `<KEY>`. In a Next.js project this is normally `public/<KEY>.txt`; use the actual framework's public-static route. Deploy through the normal release process.
3. Open `https://www.example.com/<KEY>.txt` while signed out and confirm HTTP 200 and exact plain-text key, not HTML, a login page or a redirect to a different host. Use the canonical host from your submission. Keep the key file live while the integration uses it.
4. Prepare one changed public URL from that same host. The example request is executable after replacing the example host, key, keyLocation and URLs. Do not submit example.com or unchanged historical inventories.

```bash
curl --silent --show-error --include \
  --header 'Content-Type: application/json; charset=utf-8' \
  --data '{"host":"www.example.com","key":"0123456789abcdef0123456789abcdef","keyLocation":"https://www.example.com/0123456789abcdef0123456789abcdef.txt","urlList":["https://www.example.com/updated-page"]}' \
  https://api.indexnow.org/indexnow
```

5. Record the real response: **200** = received, **202** = key validation pending, **400** = invalid format, **403** = key missing/mismatched, **422** = host/key/URL mismatch, **429** = rate limit. Correct the relevant failure; respect retry instructions/backoff instead of repeatedly resending. For batches, send at most 10,000 URLs per request and only actual additions, meaningful updates or deletions. One participating endpoint shares submissions with other participants; sending the same set to each is unnecessary.
6. In Bing Webmaster Tools select the site and its **IndexNow** report where offered; compare received URLs/errors. Check actual crawl/index status later. Neither 200 nor 202 proves indexing. This is not Google's ordinary-page indexing API.

## Stage 14: operator Desktop client entry steps

1. Open the [Cloud dashboard](https://console.cloud.google.com/home/dashboard); select the operator project. Open the [Search Console API library](https://console.cloud.google.com/apis/library/searchconsole.googleapis.com), verify the project again and choose **Enable** if disabled. If **Manage** is shown, inspect that project's enabled API instead of enabling another project.
2. Open [Branding](https://console.developers.google.com/auth/branding), [Audience](https://console.developers.google.com/auth/audience) and [Data Access](https://console.developers.google.com/auth/scopes) in that same project. For the existing External Testing path, add the actual property-access account under **Audience → Test users → Add users**. Add `https://www.googleapis.com/auth/webmasters.readonly` under **Data Access → Add or remove scopes**, save and inspect its category. Keep the customer's Web sign-in grant separate.
3. Open [Clients](https://console.developers.google.com/auth/clients) → **Create client → Desktop app**, give it an operator-specific name and create it. Use the hidden-input registration and login commands in [GumCLI](gumcli.md#reuse-access-or-set-up-an-operator-profile). A Desktop client uses the installed-app flow; do not paste a website callback into it or register a Web client to imitate it.
4. Run `gum --profile seo read searchconsole.sites.list --output json`. Success requires the intended property in the returned list. Copy the exact string (`sc-domain:example.com` or the returned URL prefix) into later requests. A 403/missing property is an access problem; an empty successful analytics response is not.

For a **new single-account operator project only**, Google's [Audience help](https://support.google.com/cloud/answer/15549945) documents [Personal-mode onboarding](https://console.cloud.google.com/auth/overview/personal). It is permanently bound to the creating Google account, has no seven-day Testing expiry, and cannot be switched to External/Internal; existing External/Internal applications cannot be converted. If selecting it, read onboarding, choose a Desktop client only if offered, register it through GumCLI, request the same read-only scope and prove `sites.list` works. This route has not been tested with GumCLI in this skill update. If unavailable or incompatible, retain the documented External flow rather than claiming it is connected. Personal mode is inappropriate for a public app or multiple operators.


## Optional Keyword Planner and current Google Ads access

Use this during stage 4 research only when estimates are needed and access exists; it is independent of stage 14 Search Console reporting. Keep advertising expenditure at $0. Google Ads account/API eligibility is not evidence that a campaign must be launched. If a signup page requires an unapproved paid action, stop that path and continue with public search/customer evidence.

1. Open [Google Ads](https://ads.google.com/home/) and select the actual authorized client account. Copy its ten-digit customer ID without hyphens. An account with no keyword data/access is a dependency, not proof of zero demand. Reuse an existing account; do not create a campaign, enable advertising or change billing to complete this recipe.
2. Open [Keyword Planner](https://ads.google.com/aw/keywordplanner/home) in that selected account, or **Tools → Planning → Keyword Planner**. Choose **Discover new keywords**, enter a small set of customer-language seeds, set the buyer's location/language and select Google Search network. Choose **Get results**. For existing candidates choose **Get search volume and forecasts**, enter the terms and inspect historical metrics. Download/export the observed table and retain the market/date/estimation caveats. If the UI withholds this feature, record that instead of assuming access. [Official Planner guide](https://support.google.com/google-ads/answer/7337243).
3. For API research open the [Google Ads API library](https://console.cloud.google.com/apis/library/googleads.googleapis.com), select the operator OAuth project and enable the API if needed. Then open the [Google Ads API Overview](https://console.cloud.google.com/google/ads-apis/overview) in the same project. Read the actual access level. **Test** access permits test accounts, not production Keyword Planner evidence. If needed expand **Upgrade access level** and apply for **Explorer** using the actual requested details; wait for the real status. Other levels and review requirements follow Google's current policy. [Current quickstart](https://developers.google.com/google-ads/api/docs/get-started/make-first-call), [access levels](https://developers.google.com/google-ads/api/docs/api-policy/access-levels).
4. New API access is tied to the Cloud project that issues OAuth credentials, not a newly requested manager-account developer token. The [migration documentation](https://developers.google.com/google-ads/api/docs/api-policy/developer-token) states the legacy token header is currently ignored/optional and new API Center token/access applications are no longer processed. Existing token instructions remain in this skill for installed-client compatibility. Manager accounts are still relevant when operating through a manager, but are not required just to obtain new Cloud access. Read current page bodies rather than their stale auto-generated summaries.
5. Create/reuse the separate operator Desktop OAuth client/profile as described in [GumCLI](gumcli.md#research-keywords-with-optional-keyword-planner-access). Add the exact `https://www.googleapis.com/auth/adwords` scope under Data Access, then use `gum --profile seo-keywords auth login --service googleads`. Before research run `gum --version` and the two `gum describe` commands in that reference to inspect installed support. If the installed version demands an unavailable legacy token, do not fabricate credentials or claim success: use the UI export above or a verified updated provider/client. Keep the Search Console profile read-only.
6. Execute only the bounded keyword-idea/historical-metric reads already documented in GumCLI, replacing customer ID, market and language. Use the client account ID; add actual `loginCustomerId` only when access routes through an authorized manager. Preserve raw successful responses or the exact access error. Keep account setup, Cloud API approval, OAuth and successful keyword data as four distinct checks.

If Google documents an access bug, read its current issue/workaround text. A workaround that changes billing or interrupts other services requires its own authorized infrastructure decision; it is not part of $0 SEO research setup.
