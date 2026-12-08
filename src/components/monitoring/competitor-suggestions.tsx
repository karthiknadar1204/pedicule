"use client";

import { useActionState } from "react";
import { Input } from "@/components/ui/input";
import { SubmitButton } from "@/components/onboarding/submit-button";
import {
  addCompetitor,
  suggestCompetitors,
} from "@/app/dashboard/visibility/actions";

export function CompetitorSuggestions() {
  const [state, action] = useActionState(suggestCompetitors, {
    suggestions: [],
    error: null,
  });
  return (
    <div className="monitor-subsection" style={{ borderTop: 0 }}>
      <form action={action}>
        <SubmitButton variant="outline" pendingLabel="Finding suggestions...">
          Suggest competitors
        </SubmitButton>
      </form>
      {state.error && (
        <p className="monitor-error" role="alert" style={{ marginTop: 12 }}>
          {state.error}
        </p>
      )}
      {state.suggestions.length > 0 && (
        <div className="monitor-add-question">
          <h3>Review suggested competitors</h3>
          <p className="monitor-help" style={{ marginTop: 8 }}>
            These are AI drafts. Check the name and domain before adding a
            competitor to your tracked list.
          </p>
          {state.suggestions.map((suggestion, index) => (
            <form
              action={addCompetitor}
              className="monitor-form monitor-topic"
              key={`${suggestion.name}-${index}`}
            >
              <div className="monitor-form-grid">
                <div className="monitor-field">
                  <label htmlFor={`suggestion-${index}-name`}>Name</label>
                  <Input
                    id={`suggestion-${index}-name`}
                    name="name"
                    defaultValue={suggestion.name}
                    maxLength={120}
                    required
                  />
                </div>
                <div className="monitor-field">
                  <label htmlFor={`suggestion-${index}-domain`}>Domain</label>
                  <Input
                    id={`suggestion-${index}-domain`}
                    name="domain"
                    defaultValue={suggestion.domain ?? ""}
                    maxLength={253}
                  />
                </div>
              </div>
              <div className="monitor-field">
                <label htmlFor={`suggestion-${index}-aliases`}>
                  Other names
                </label>
                <Input
                  id={`suggestion-${index}-aliases`}
                  name="aliases"
                  defaultValue={suggestion.aliases.join(", ")}
                  maxLength={2000}
                />
              </div>
              <SubmitButton pendingLabel="Adding competitor...">
                Add this competitor
              </SubmitButton>
            </form>
          ))}
        </div>
      )}
    </div>
  );
}
