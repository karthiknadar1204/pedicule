import {
  IconBrandGithub,
  IconChartBar,
  IconCheck,
  IconClock,
  IconSearch,
} from "@tabler/icons-react";
import { connections } from "@/db/schema";
import type { UserId } from "@/lib/domain/ids";
import {
  isComposioConfigured,
  type Provider,
  type Resource,
} from "@/lib/composio";
import {
  listGoogleAccountsForOwner,
  listResourcesForConnection,
} from "@/lib/connections";
import {
  connectProvider,
  cancelProvider,
  chooseGoogleAccount,
  refreshProvider,
  selectResource,
} from "@/app/dashboard/actions";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { SubmitButton } from "./submit-button";

const providers = {
  google_search_console: {
    name: "Google Search Console",
    description: "See the searches that bring people to your website.",
    resource: "Search Console property",
    icon: IconSearch,
  },
  google_analytics: {
    name: "Google Analytics",
    description: "Understand your website's visits and conversions.",
    resource: "Analytics property",
    icon: IconChartBar,
  },
  github: {
    name: "GitHub",
    description: "Prepare website changes for you to review and approve.",
    resource: "Website repository",
    icon: IconBrandGithub,
  },
} satisfies Record<
  Provider,
  {
    name: string;
    description: string;
    resource: string;
    icon: typeof IconSearch;
  }
>;
const statusLabels = {
  pending: "Authorization pending",
  needs_selection: "Choose a resource",
  ready: "Access verified",
  needs_attention: "Needs attention",
  disconnected: "Not connected",
} satisfies Record<typeof connections.$inferSelect.status, string>;

export async function loadProviderState({
  provider,
  connection,
  ownerId,
  returnPath = "/dashboard/connections",
}: {
  provider: Provider;
  connection?: typeof connections.$inferSelect;
  ownerId: UserId;
  returnPath?: string;
}) {
  const candidateReady = Boolean(
    connection?.pendingAccountId &&
    connection.authorizationConsumedAt &&
    (provider === "github" || connection.pendingIdentity),
  );
  const status = candidateReady
    ? "needs_selection"
    : (connection?.status ?? "disconnected");
  const configured = isComposioConfigured(provider);
  let resources: Resource[] = [];
  let resourceError = "";
  let accounts: Awaited<ReturnType<typeof listGoogleAccountsForOwner>> = [];
  if (configured && provider !== "github") {
    try {
      accounts = await listGoogleAccountsForOwner(ownerId, provider);
    } catch {}
  }
  if (
    configured &&
    connection &&
    (status === "needs_selection" || status === "ready")
  ) {
    try {
      resources = await listResourcesForConnection(connection, ownerId);
    } catch (error) {
      resourceError =
        error instanceof Error ? error.message : "temporary_failure";
    }
  }
  const selectedResource = resources.find(
    (resource) => resource.id === connection?.resourceId,
  );
  const verified =
    configured && status === "ready" && !resourceError && !!selectedResource;
  return {
    provider,
    status,
    configured,
    resources,
    resourceError,
    selectedResource,
    verified,
    accounts,
    identity: candidateReady
      ? connection?.pendingIdentity
      : (connection?.accountIdentity ??
        accounts.find((account) => account.id === connection?.externalAccountId)
          ?.identity),
    pending: Boolean(connection?.pendingAccountId),
    preservedResource:
      connection?.status === "ready" ? connection.resourceId : null,
    returnPath,
    managementAvailable:
      provider === "google_search_console" &&
      Boolean(process.env.COMPOSIO_SEARCH_CONSOLE_MANAGEMENT_AUTH_CONFIG_ID),
    managementReady:
      connection?.authMode === "management" && connection.status === "ready",
  };
}

export function ProviderCard({
  state,
}: {
  state: Awaited<ReturnType<typeof loadProviderState>>;
}) {
  const {
    provider,
    status,
    configured,
    resources,
    resourceError,
    selectedResource,
    verified,
    accounts,
    identity,
    pending,
    preservedResource,
    returnPath,
    managementAvailable,
    managementReady,
  } = state;
  const item = providers[provider];
  const accessNeedsChecking = status === "ready" && !verified;
  const selectId = `resource-${provider}`;
  return (
    <article className="provider-card">
      <div className="provider-card-heading">
        <span className="provider-icon">
          <item.icon size={23} aria-hidden="true" />
        </span>
        <div>
          <h3>
            {item.name}
            {provider === "google_analytics" && " · Optional"}
          </h3>
          <p>{item.description}</p>
        </div>
        <span
          className={`provider-status provider-status-${accessNeedsChecking ? "needs_attention" : status}`}
        >
          {status === "ready" && !accessNeedsChecking && (
            <IconCheck size={13} aria-hidden="true" />
          )}
          {status === "pending" && <IconClock size={13} aria-hidden="true" />}
          {accessNeedsChecking ? "Access needs checking" : statusLabels[status]}
        </span>
      </div>
      {identity && (
        <p className="provider-note">
          Google account verified. {identity.name ? `${identity.name} · ` : ""}
          {identity.email}
        </p>
      )}
      {pending && preservedResource && (
        <p className="provider-note">
          Your saved selection remains {preservedResource} until the replacement
          is verified.
        </p>
      )}
      {pending && (
        <form action={cancelProvider}>
          <input type="hidden" name="provider" value={provider} />
          <SubmitButton variant="ghost">Cancel replacement</SubmitButton>
        </form>
      )}
      {provider !== "github" && accounts.length > 0 && (
        <details className="resource-picker">
          <summary>Use a previously connected Google account</summary>
          <form action={chooseGoogleAccount}>
            <input type="hidden" name="provider" value={provider} />
            <label htmlFor={`account-${provider}`}>Google account</label>
            <NativeSelect id={`account-${provider}`} name="accountId" required>
              {accounts.map((account) => (
                <NativeSelectOption key={account.id} value={account.id}>
                  {account.identity.email}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <SubmitButton pendingLabel="Checking account…">
              Use this account
            </SubmitButton>
          </form>
        </details>
      )}
      {managementAvailable && (
        <div className="provider-action-area">
          <p className="provider-note">
            {managementReady
              ? "Sitemap management is authorized for this selected property."
              : "Sitemap submission needs a separate Google management grant. Authorize it only when you want to submit an approved sitemap."}
          </p>
          {!managementReady && (
            <form action={connectProvider}>
              <input type="hidden" name="returnPath" value={returnPath} />
              <input type="hidden" name="provider" value={provider} />
              <input type="hidden" name="mode" value="management" />
              <SubmitButton variant="outline">
                Authorize sitemap management
              </SubmitButton>
            </form>
          )}
        </div>
      )}
      {provider === "google_analytics" && !verified && (
        <p className="provider-note">
          You can finish now and add Analytics later.
        </p>
      )}
      {!configured ? (
        <div className="provider-action-area">
          <p className="provider-note">
            This connection is not available yet. Your website is saved. Return
            here when setup is available.
          </p>
          <SubmitButton disabled variant="outline">
            Connection setup required
          </SubmitButton>
        </div>
      ) : status === "pending" ? (
        <div className="provider-action-area">
          <p className="provider-note">
            Finish authorization in the provider window, then check its status.
            If that window was closed, start again.
          </p>
          <div className="provider-actions">
            <form action={refreshProvider}>
              <input type="hidden" name="provider" value={provider} />
              <SubmitButton variant="outline" pendingLabel="Checking…">
                Check authorization
              </SubmitButton>
            </form>
            <form action={connectProvider}>
              <input type="hidden" name="returnPath" value={returnPath} />
              <input type="hidden" name="provider" value={provider} />
              <SubmitButton variant="ghost" pendingLabel="Opening…">
                Start again
              </SubmitButton>
            </form>
          </div>
        </div>
      ) : status === "needs_selection" || status === "ready" ? (
        <div className="provider-action-area">
          {status === "ready" && !accessNeedsChecking && (
            <p className="verified-resource">
              <IconCheck size={15} aria-hidden="true" />
              {selectedResource?.label}
            </p>
          )}
          {accessNeedsChecking && (
            <p className="provider-note">
              Previously verified access needs checking. Choose an accessible
              resource and verify it again.
            </p>
          )}
          {resourceError ? (
            <p role="alert" className="provider-note provider-error">
              {resourceError === "insufficient_grant"
                ? "Google has not granted reporting access. Reconnect and allow Search Console read access."
                : resourceError === "connection_revoked"
                  ? "Google access was revoked. Reconnect this account."
                  : "The provider could not load resources right now. Your saved selection is unchanged. Try again."}
            </p>
          ) : resources.length === 0 ? (
            <p className="provider-note">
              No matching accessible{" "}
              {provider === "github" ? "repositories" : "properties"} were found
              for this website. Check that this account has access to the exact
              property covering your website, then reconnect.
            </p>
          ) : (
            <details
              open={status === "needs_selection" || accessNeedsChecking}
              className="resource-picker"
            >
              <summary>
                {status === "ready"
                  ? "Change selected resource"
                  : `Select your ${item.resource.toLowerCase()}`}
              </summary>
              <form action={selectResource}>
                <input type="hidden" name="provider" value={provider} />
                <label htmlFor={selectId}>{item.resource}</label>
                <NativeSelect
                  id={selectId}
                  name="resourceId"
                  defaultValue={selectedResource?.id ?? ""}
                  required
                >
                  <NativeSelectOption value="" disabled>
                    Choose a resource
                  </NativeSelectOption>
                  {resources.map((resource) => (
                    <NativeSelectOption key={resource.id} value={resource.id}>
                      {resource.label}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
                <SubmitButton pendingLabel="Verifying access…">
                  Save and verify access
                </SubmitButton>
              </form>
            </details>
          )}
          <div className="provider-actions">
            <form action={refreshProvider}>
              <input type="hidden" name="provider" value={provider} />
              <SubmitButton variant="ghost" pendingLabel="Checking…">
                Refresh connection
              </SubmitButton>
            </form>
            <form action={connectProvider}>
              <input type="hidden" name="returnPath" value={returnPath} />
              <input type="hidden" name="provider" value={provider} />
              <SubmitButton variant="ghost" pendingLabel="Opening…">
                {provider === "github"
                  ? "Reconnect"
                  : "Choose another Google account"}
              </SubmitButton>
            </form>
          </div>
        </div>
      ) : (
        <div className="provider-action-area">
          {status === "needs_attention" && (
            <p role="alert" className="provider-note provider-error">
              Access could not be verified. Reconnect, then choose the property
              or repository for this website.
            </p>
          )}
          <form action={connectProvider}>
            <input type="hidden" name="returnPath" value={returnPath} />
            <input type="hidden" name="provider" value={provider} />
            <SubmitButton
              variant="outline"
              pendingLabel="Opening authorization…"
            >
              {status === "needs_attention" ? "Reconnect" : "Connect"}{" "}
              {item.name}
            </SubmitButton>
          </form>
        </div>
      )}
    </article>
  );
}
