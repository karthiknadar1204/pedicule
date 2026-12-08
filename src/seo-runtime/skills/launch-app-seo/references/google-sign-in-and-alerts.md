# Verify production sign-in, product measurement, and alerts

Use this procedure after public production URLs exist. Authentication code, event design, and test-mode alert wiring can be prepared earlier. Reuse working integrations. Skip Google login for a product that does not use it.

## Keep three different setups separate

| Setup | Purpose | Typical client or access |
| --- | --- | --- |
| Customer sign-in | Let a customer use the product | The actual provider's web or native OAuth client |
| Operator Search Console reports | Read an owned site's search evidence | GumCLI Desktop client with `webmasters.readonly` |
| Optional keyword research | Retrieve eligible Keyword Planner estimates | Separate Google Ads authorization and developer token |

Current-policy clarification, checked 2026-12-06: the retained developer-token wording above describes legacy installed-client compatibility. New Google Ads API access uses the issuing Cloud project. Follow [the current Cloud access and Keyword Planner recipe](google-console-recipes.md#optional-keyword-planner-and-current-google-ads-access) and the GumCLI current override; do not apply for a new manager-account token based on the historical table.

A search property, published OAuth app, approved brand, granted API scope, and working visitor login are different states. Record each state instead of calling all of them Google verification. Follow [GumCLI](gumcli.md) for operator access.

## Inspect the actual production identity flow

For direct console links, exact field navigation and the current review sequence, follow [stage 12 customer Google setup](google-console-recipes.md#stage-12a-customer-google-sign-in-and-branding) in the same step order below.

1. Identify the authentication framework and deployment. Find its real production callback, public origins, provider configuration, account-linking behaviour, and secret store. Do not impose Clerk settings on Better Auth, another backend, or a native client.
2. Publish the app's actual purpose and a visible same-domain privacy page. Describe the Google data received, purpose, actual authentication processor, storage, sharing, retention, and deletion where relevant. Keep applicable support and terms URLs working while signed out.
3. Prepare the provider's production domain and required DNS. Verify the production domain configuration before copying callbacks.
4. In the app's Google Cloud project, open **Google Auth Platform** and configure **Branding** with the real name, support email, developer contact, homepage, privacy policy, applicable terms, logo, and authorized registrable domains. Check current image requirements rather than treating the historical 120-by-120 recommendation as an immutable specification.
5. Ensure the account responsible for domain verification has the needed project role. Record the verified domain and relevant ownership relationship.
6. In **Clients**, use **Web application** for a web login. Native apps use their actual platform client type, bundle identity, and release requirements. Enter only required production origins and the exact callback supplied by the implementation.
7. Store the client credentials in the actual authentication provider or server-side secret configuration. Verify that credentials do not enter public bundles, content notes, URLs, screenshots, or reports.
8. In **Data Access**, review the scopes the application actually requests. Basic sign-in commonly uses `openid`, `email`, and `profile`. Additional sensitive or restricted data can require separate verification. Keep operator search access outside the customer-login grant.
9. Set **Audience** to the correct internal or external audience. During testing, add designated test accounts when required and complete the real flow. Publish the intended public app to production when ready.
10. Complete applicable branding and scope review in the current Google interface. Resolve reported issues, publish approved branding when required, and record the actual Verification Center result. Do not claim approval from a submitted review or a published audience alone.
11. Test a clean-session production sign-in, including its actual destination and account linking. When authorized, verify the intended outside-test-list visitor flow. Handle logout, retry, and known account states relevant to the product.
12. For `redirect_uri_mismatch`, compare the complete redirect actually sent with the configured URI: scheme, host, port if relevant, path, and trailing slash. Diagnose the real provider response before changing unrelated OAuth settings.

Complete when the authorized production visitor flow works and required Google review is approved, or when a specific pending review or untested state is recorded. Continue independent SEO preparation when external review is pending. Promotion must accurately represent the usable product state.

[Google brand verification](https://developers.google.com/identity/protocols/oauth2/production-readiness/brand-verification) · [Branding fields](https://support.google.com/cloud/answer/15549049) · [Native login-service requirements](https://developer.apple.com/app-store/review/guidelines/#login-services)

For an App Store app using Google or another third-party login, assess the current Apple login-services rule and its exemptions before submission. Record why an exemption applies, or which equivalent login option satisfies the current requirements. Test the applicable login choices on the intended build, including account linking and the supported account-deletion path. Google branding approval alone does not complete this store check. If the assessment or required flow is unfinished, retain it as a release dependency.

### Clerk-specific adapter

When the product actually uses Clerk:

1. Open the **Production** instance, then **SSO connections**, **Add connection**, **For all users**, and **Google**. Verify current labels if the UI changes.
2. Enable the intended sign-up and sign-in behaviour with custom credentials.
3. Copy Clerk's **Authorized Redirect URI**. Use it as the Google Web client's exact redirect.
4. Add the Google client ID and secret in Clerk, save, and verify the Clerk production domain and required DNS.
5. Complete the general scopes, publishing, brand review, and visitor tests above.

For another framework, use its maintained production OAuth instructions and record the callback returned by that implementation. An adapter succeeds only after the actual customer flow works.

[Clerk Google connection](https://clerk.com/docs/guides/configure/auth-strategies/social-connections/google)

## Verify the product action and outcome events

1. Follow the signed-out path from the real landing page. Complete the first intended result with permitted test data: a successful edit, download, installation, export, booking, or other product-specific action.
2. Verify supported failures and limitations. A fake button or a page promising an unavailable feature is not a completed acquisition journey.
3. For paid products, verify a test checkout or the appropriate store test flow and the intended entitlement. Confirm relevant webhook or purchase retries grant the entitlement once. Record untested live payment behaviour accurately; a test-mode transaction does not establish live revenue.
4. Record landing source, campaign where present, signup/install, first success, confirmed purchase, refund, and retention events as distinct events. Count actual completion rather than button clicks as success.
5. Use external campaign tags where suitable. Keep canonical URLs clean and avoid tagging ordinary internal links as new acquisition campaigns.
6. Preserve unknown attribution. Browser-to-store transitions, missing referrers, later brand searches, and privacy controls can prevent a complete person-level chain. Use available aggregate reports without inventing joins.
7. Keep one-time and lifetime purchases separate from recurring revenue. When assessing a paid channel later, compare compatible acquisition cohorts, net receipts, refunds, operating costs, and retention.

Complete when the event definitions and real observed completions agree. Use [native and specialist branches](native-and-specialist-branches.md) for store-specific measurement.

## Verify useful alerts

Reuse the app's existing monitoring and delivery service. Define the owner, severity, trigger, repeat grouping, resolution condition, and safe fields before adding another endpoint.

Operational triggers include broken production login, repeated core-action failures, provider authentication rejection, depleted quota, checkout or webhook failure, and failed credit refunds where relevant. Search-data monitoring adds repeated reporting-access failure, failed scheduled runs, and observed serious indexing or availability defects. A quiet new property is not automatically an incident.

Use safe fields such as app, environment, error category, severity, timestamp, and a non-sensitive correlation ID. Exclude raw provider payloads, secrets, uploads, private media, and personal data. Deduplicate repeated incidents and provide a resolution update where supported.

Verify a harmless test event reaches the intended destination. Check the sender's response and actual receipt. A successful HTTP request alone is not evidence that a person received the alert. Record how to disable a broken test without weakening production monitoring.

### Existing Apps Script email option

Use the copyable handler, exact properties, deployment choices and private-input positive/negative test in [Deploy the optional Apps Script alert adapter](google-console-recipes.md#deploy-the-optional-apps-script-alert-adapter).

When this is the selected delivery path:

1. Create or reuse a Google Apps Script project with a `doPost` handler.
2. Store the fixed recipient and shared secret in **Project Settings**, **Script properties**. Validate the secret before calling `MailApp.sendEmail`.
3. Use **Deploy**, **New deployment**, **Web app**. Select the intended execution identity and endpoint access that lets the backend call it. Keep recipient selection fixed by configuration.
4. Put the endpoint URL and matching secret in the application's server-side environment, then redeploy the relevant service.
5. Send one harmless authorized test. Verify the app response and received message. Test that an invalid secret sends no message. Keep the test route internal or use a one-off operator command.
6. Save configuration ownership and delivery evidence without saving credentials in the SEO record.

[Apps Script web apps](https://developers.google.com/apps-script/guides/web) · [MailApp](https://developers.google.com/apps-script/reference/mail/mail-app)

## Handoff to recurring checks

Use [monitoring and decisions](monitoring-and-decisions.md) after the manual journey, events, and alert test work. Define the future runner and permitted actions separately. Editing or loading this skill creates no recurring task, message, account connection, or paid campaign.
