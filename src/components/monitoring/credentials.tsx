import type { monitoringCredentials } from "@/db/schema";
import {
  CREDENTIAL_PROVIDERS,
  PROVIDER_CATALOG,
} from "@/lib/monitoring/catalog";
import { Input } from "@/components/ui/input";
import { SubmitButton } from "@/components/onboarding/submit-button";
import {
  saveCredential,
  removeCredential,
} from "@/app/dashboard/visibility/actions";

type CredentialHint = Pick<
  typeof monitoringCredentials.$inferSelect,
  "id" | "provider" | "hint" | "searchVerified"
>;

export function Credentials({
  credentials,
}: {
  credentials: CredentialHint[];
}) {
  return (
    <div className="monitor-credentials">
      {CREDENTIAL_PROVIDERS.map((provider) => {
        const saved = credentials.find(
          (credential) => credential.provider === provider,
        );
        const name =
          provider === "concentrate"
            ? "Concentrate gateway"
            : (PROVIDER_CATALOG.find((entry) => entry.id === provider)?.name ??
              provider);
        return (
          <article className="monitor-credential" key={provider}>
            <h3>
              {name}
              {saved && (
                <span className="monitor-tag monitor-tag-good">Key saved</span>
              )}
            </h3>
            <p>
              {provider === "concentrate"
                ? "Optional gateway for supported model calls. The saved run identifies the route used."
                : "Use your own provider account for checks beyond the included trial."}
            </p>
            {saved && (
              <p>
                Saved key {saved.hint}.{" "}
                {saved.searchVerified.length
                  ? `Search access verified for ${saved.searchVerified.join(", ")}.`
                  : "Search access has not been confirmed."}
              </p>
            )}
            <form action={saveCredential}>
              <input type="hidden" name="provider" value={provider} />
              <label className="sr-only" htmlFor={`key-${provider}`}>
                {saved ? `Replace ${name} API key` : `${name} API key`}
              </label>
              <Input
                id={`key-${provider}`}
                type="password"
                name="apiKey"
                placeholder={
                  saved ? "Enter replacement API key" : "Enter API key"
                }
                autoComplete="off"
                spellCheck={false}
                required
              />
              <SubmitButton
                variant="outline"
                pendingLabel="Verifying and saving..."
              >
                {saved ? "Replace API key" : "Verify and save key"}
              </SubmitButton>
            </form>
            {saved && (
              <form action={removeCredential}>
                <input type="hidden" name="credentialId" value={saved.id} />
                <SubmitButton variant="ghost" pendingLabel="Removing key...">
                  Remove saved key
                </SubmitButton>
              </form>
            )}
          </article>
        );
      })}
    </div>
  );
}
