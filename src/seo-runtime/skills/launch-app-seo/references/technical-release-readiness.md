# Conditional technical release readiness

Read this when a requested release/hardening task or an observed defect needs engineering beyond public SEO checks. Select the **real repository**, deployed commit, installed framework/auth/SDK versions, trust boundaries and permitted local/staging/production scope first. A source prompt is not authorization to delete routes, send mail, replay provider events, deploy, scan outsiders or probe production. A routine content review need not run this branch.

Keep the six reviewed sections below in order. They support a usable product and protected private data, not a guaranteed rank, security certification or store approval. Reuse project checks and supported libraries, and adapt each control to the actual Next.js/Hono/native/other architecture rather than copying Next-specific examples into every app.

For local inventory, run from the selected authorized repository; these commands read state, not application secrets or executable dependency code:

```bash
git rev-parse --show-toplevel
git rev-parse HEAD
rg --files -g package.json -g '*lock*' -g 'next.config.*' -g 'wrangler.*' -g '*auth*' -g '*webhook*' -g '*cron*' -g '*upload*'
python3 - <<'PY'
import json
from pathlib import Path
p = Path('package.json')
if not p.is_file():
    raise SystemExit('No root package.json: inspect the actual workspace/package manifests.')
d = json.loads(p.read_text())
deps = {**d.get('dependencies', {}), **d.get('devDependencies', {})}
print({'package_manager': d.get('packageManager'),
       'declared_versions': {k: deps[k] for k in ('next', 'better-auth', 'hono') if k in deps},
       'script_names': sorted(d.get('scripts', {}))})
PY
```

Use the actual lockfile/installed package evidence to resolve declared ranges; a manifest range is not a deployed version. For a monorepo inspect the selected app and shared auth/data/job packages too. Choose existing check commands after reading their scripts. Keep environment values, cookies, keys and real customer records out of the report.

Record the boundary before changes:

```text
Repository/commit, deployed version, relevant installed dependency versions:
Permitted environment, routes/data/jobs and explicit request/resource limits:
Caller identities/roles, tenant/object ownership and sensitive outputs:
Existing legitimate journey and protected invariant:
Observed defect and smallest shared repair; dependencies/rollback:
Local/staging evidence; production verification pending or authorized scope:
```

## 1. Remove genuinely unused exposure

Inventory registered routes, auth plugins, debug/admin/test endpoints, dynamic callers, feature flags, jobs and integrations. Confirm whether each apparently unused capability has a legitimate consumer before removing it. Remove the obsolete backend registration and callers through the normal reviewed change; hiding navigation leaves the route reachable. Preserve used account/recovery/reviewer/admin flows.

**Verify:** the removed entry is unavailable in the permitted environment and affected supported journeys still work. Save the actual route/config change and evidence. No-match text search alone is not proof that a dynamically registered endpoint is unused.

## 2. Authorize data, rendering and actions

For Next App Router/RSC/Server Actions, layout or middleware redirects are not the protected data boundary. Centralize session, role and tenant/object checks in the data-access layer, then use that path from protected pages, metadata, loaders, APIs and Actions. Return the minimum authorized DTO; use an intentional public projection for public metadata. Check partial/streamed output, navigation/prefetch and cache keys so another user's data cannot escape before a redirect or through a warm cache. Render-pass memoization is not a universal cross-request cache.

On a protected action, authenticate before detailed business validation or expensive side effects. First allow the bounded transport parsing, method/content-type/size checks and credential/signature extraction needed to establish that boundary. Login, OAuth callbacks and webhooks establish authentication differently and cannot require an existing user session by default. Use the surface's intentional 401/403/404/redirect behavior, safe failure logging and appropriate genuine server-error response.

**Verify:** anonymous, allowed user, different tenant/object owner and insufficient-role cases against actual entry points; include warm/cold caches and relevant metadata/RSC paths. Inspect status, headers, body/stream and supported success path, not status alone. [Next authentication and DAL guidance](https://nextjs.org/docs/app/guides/authentication).

## 3. Bound signup, tokens, origins and cookies

- **Mail-domain screening is conditional.** When appropriate for email signup, bound DNS work/cache and distinguish a nonexistent/no-service domain from transient timeout/SERVFAIL. SMTP permits address fallback when MX is absent; null MX explicitly declines mail. Domain checks do not prove mailbox ownership or deliverability, and should not blindly reject an already verified SSO identity or non-email login. Verify the intended email journey where authorized. [SMTP routing](https://www.rfc-editor.org/rfc/rfc5321#section-5.1) · [Null MX](https://www.rfc-editor.org/rfc/rfc7505).
- **Use supported secret-token storage.** Inspect the installed auth provider/version rather than replace its protocol with a copied HMAC recipe. Better Auth Email OTP documents `storeOTP: 'hashed'` and other options, with plain storage as its documented default; verify actual configuration. A custom keyed digest needs purpose/account binding, key protection/rotation and validated fixed-length comparisons. Node's `timingSafeEqual` throws for unequal lengths and cannot make surrounding code timing-safe. [Email OTP options](https://better-auth.com/docs/plugins/email-otp) · [Node comparison contract](https://nodejs.org/api/crypto.html#cryptotimingsafeequala-b).
- **Prove single use and abuse bounds.** Inspect actual adapter/storage transactions for verification, consumption and state change under concurrency, retries and rollback. A check followed by an unrelated delete is not atomic. Use the provider's supported attempt/expiry limits without weakening stricter defaults to fit five attempts or a 10–15-minute slogan. Test replay, expiry, resend and simultaneous redemption; observe one successful effect.
- **Match browser protections to the flow.** Use exact trusted origins and supported CSRF/state/PKCE controls. CORS and SameSite alone are not authorization. Cookie browser mutations, signed webhooks, native/token clients and registered OAuth callbacks differ; legitimate non-browser requests may lack Origin/Referer. Custom browser routes using Better Auth `auth.api` do not inherit every HTTP-handler protection. [Better Auth security](https://better-auth.com/docs/reference/security) · [OWASP CSRF guidance](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html).
- **Validate destinations and private responses.** Use provider-supported normalized redirect validation, safe relative defaults and explicit legitimate absolute/native/extension callbacks. Reject protocol-relative/backslash/control-character bypasses without breaking registered flows. Apply appropriate HttpOnly/Secure/SameSite cookie settings and private no-store/cache separation. Account for real cross-site response modes; public assets and mandatory discovery documents are not private session responses.

**Verify:** wrong/expired/replayed token, concurrent redemption, untrusted origin, real frontend/API callback, cookie/session rotation and private-cache isolation using permitted fixtures. Keep missing mail/provider/device evidence pending. Endpoint/account/IP controls must hold across instances; inspect trusted-proxy addressing. Direct Better Auth `auth.api` calls bypass its client limiter, so custom routes need appropriate controls. [Rate-limit scope](https://better-auth.com/docs/concepts/rate-limit).

## 4. Constrain fetches, uploads, objects and injection

- **Fetch boundary:** prefer explicit allowed destinations where the feature supports them. HTTPS does not prevent SSRF. Parse/normalize host, port and address forms; reject inappropriate loopback, private/unique-local, link-local, unspecified, metadata and IPv4-mapped IPv6 destinations. Constrain actual connections/egress against DNS rebinding. Prefer no redirects; otherwise revalidate every hop while preserving TLS hostname checks. Bound request time, redirect count, streamed/decompressed bytes, format and image decoding resources; a Content-Type header is not proof. [OWASP SSRF](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html).
- **File/upload boundary:** use actual tenant/object ownership, allowed formats, bounded encoded/decoded sizes and server-controlled destinations. File containment needs resolved path boundaries, symlink/realpath handling and race-aware operations, not a string prefix that accepts `/uploads-evil`. S3 keys are object names: use authorized opaque IDs/mappings and least-privilege signing/storage policy rather than pretend they are filesystem paths. A signed URL is a bearer capability issued only after authorization. [File upload guidance](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html) · [Node realpath](https://nodejs.org/api/fs.html#fsrealpathpath-options-callback) · [Object authorization](https://cheatsheetseries.owasp.org/cheatsheets/Insecure_Direct_Object_Reference_Prevention_Cheat_Sheet.html) · [S3 signed URLs](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html).
- **Database boundary:** bind values through the ORM/parameterized query path. Dynamic identifiers, order clauses and raw fragments need controlled mappings; a value placeholder is not a safe arbitrary table name. SQL safety and object ownership are separate checks. [SQL injection guidance](https://cheatsheetseries.owasp.org/cheatsheets/SQL_Injection_Prevention_Cheat_Sheet.html).
- **HTML script boundary:** serialize JSON-LD, then escape **every `<`** as `\u003c` before HTML embedding. Replacing one lowercase `</script>` is insufficient. Validate the generated HTML and keep markup facts truthful/public. [Next's JSON-LD example](https://nextjs.org/docs/app/guides/json-ld).

This local serialization example executes no page or network request; it verifies round-trip JSON and absence of HTML-opening characters, not the real application's rendering:

```bash
node - <<'JS'
const assert = require('node:assert/strict');
const data = {name: '</ScRiPt><b>example</b>'};
const serialized = JSON.stringify(data).replace(/</g, '\\u003c');
assert.equal(serialized.includes('<'), false);
assert.deepEqual(JSON.parse(serialized), data);
console.log('JSON round trip preserved; literal < characters escaped.');
JS
```

**Verify:** allowed public fetch/upload works; permitted local/staging fixtures cover private-address/redirect/rebinding, oversize/wrong-format/decoded expansion, traversal/symlink/prefix collision, cross-tenant read/delete/sign and injection-shaped values. Do not probe a third-party metadata endpoint or arbitrary host to satisfy this checklist. Real rendered-page inertness needs the project's browser/response evidence beyond the serializer example.

## 5. Authenticate webhooks, jobs and edge/origin paths

Use the actual provider SDK and endpoint secret to verify **unmodified request bytes** plus required headers. Signed messages may include IDs/timestamps; do not invent a body-only HMAC or reserialize first. Follow provider freshness/replay rules and transactionally deduplicate authenticated effects. Handle duplicate/reordered delivery through the actual event/state model; a signature passing, an HTTP acknowledgement and a durable completed effect are separate outcomes. [Dodo webhook contract](https://docs.dodopayments.com/developer-resources/webhooks) · [Stripe raw-body verification](https://docs.stripe.com/webhooks).

Authenticate internal workflow/cron routes with the scheduler's supported strong credential/signature or actual network isolation; reject missing/empty secrets. A reverse proxy can make external callers appear as loopback, and arbitrary forwarded headers are not trusted identity. Establish deployment, job and health-check routes before edge blocking. Protect the origin from direct bypass while preserving the legitimate runner. Edge restrictions supplement, not replace, application authorization. [Cloudflare origin protection](https://developers.cloudflare.com/fundamentals/security/protect-your-origin-server/).

Choose API-compatible rate limiting for browser `fetch()` auth routes; an HTML Managed Challenge can break the real signup flow. Match available Cloudflare action/plan and intended failure contract rather than assume every block is a 429. Keep app-level distributed limits and trusted-proxy configuration; permit legitimate NAT/mobile behavior and recovery. [Cloudflare rate-limit rules](https://developers.cloudflare.com/waf/rate-limiting-rules/) · [HTTP 429](https://www.rfc-editor.org/rfc/rfc6585#section-4).

**Verify:** provider-signed fixture accepted; modified body/wrong secret/stale or replayed delivery has the correct result; duplicate/reordered retries yield intended idempotent effects. Check direct-origin/proxy/scheduler paths and structured rate-limit failures using authorized fixtures, with legitimate jobs/signup working. Follow the provider's intended retry semantics rather than silently discarding an unprocessed event.

## 6. Prove the change and retain a rollback path

Select regression evidence from each actual protected invariant. Pure validators may use unit tests; authorization, transactions, streaming, cache isolation and job delivery need representative integration or user-journey checks. Preserve a failing-before/passing-after case where feasible, the smallest shared repair and unaffected legitimate journeys. Do not mirror helper logic and call that boundary verification.

Use the existing authorized deployment/release process when a real implementation is requested. Only then perform bounded owned-route verification in its permitted environment. Inspect bodies/headers, RSC streams, metadata, cross-user requests, warm caches and navigation where relevant; a 401/404 alone does not prove there was no leak. Keep production verification pending until actually observed, with version, route set, request limits and rollback recorded.

For independent review, provide a fresh agent the changed artifact, architecture, target invariant and permitted local/staging fixtures without the intended answer. Read-only review is not permission to attack production, invoke destructive routes, create accounts or test third-party services. Resolve and rerun reproducible findings; report remaining blind spots rather than certify the app as “bulletproof.”

**Done:** each scoped defect has a concrete disposition and observed verification; supported public/private journeys still work, rollback is available and unavailable evidence remains pending. Preserve public SEO access, required synchronized `llms.txt`/Markdown and intended index controls while protecting private data. Return to the launch workflow's live-experience and monitoring stages. Static store/audit results remain separate under [technical and store preflight](../../seo-tooling-setup/references/technical-and-store-preflight.md); no result here promises Apple approval or search growth.
