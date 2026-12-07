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
import { listResourcesForConnection } from "@/lib/connections";
import {
  connectProvider,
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
}: {
  provider: Provider;
  connection?: typeof connections.$inferSelect;
  ownerId: UserId;
}) {
  const status = connection?.status ?? "disconnected";
  const configured = isComposioConfigured(provider);
  let resources: Resource[] = [];
  let resourceError = false;
  if (
    configured &&
    connection &&
    (status === "needs_selection" || status === "ready")
  ) {
    try {
      resources = await listResourcesForConnection(connection, ownerId);
    } catch {
      resourceError = true;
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
          <h3>{item.name}{provider === "google_analytics" && " · Optional"}</h3>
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
              We could not load your resources. Check the connection or
              reconnect to grant access again.
            </p>
          ) : resources.length === 0 ? (
            <p className="provider-note">
              No accessible{" "}
              {provider === "github" ? "repositories" : "properties"} were
              found. Check that this account has access to your website, then
              reconnect.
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
              <input type="hidden" name="provider" value={provider} />
              <SubmitButton variant="ghost" pendingLabel="Opening…">
                Reconnect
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
