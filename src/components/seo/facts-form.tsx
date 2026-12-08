"use client";

import { useState } from "react";
import type { SeoFact } from "@/lib/seo/types";
import { SubmitButton } from "@/components/onboarding/submit-button";
import { saveSeoFacts } from "@/app/dashboard/seo/actions";

export function SeoFactsForm({
  reviewId,
  version,
  facts,
  disabled,
}: {
  reviewId: string;
  version: number;
  facts: SeoFact[];
  disabled: boolean;
}) {
  const [values, setValues] = useState(facts);
  return (
    <form action={saveSeoFacts} className="seo-form">
      <input type="hidden" name="reviewId" value={reviewId} />
      <input type="hidden" name="version" value={version} />
      <input type="hidden" name="facts" value={JSON.stringify(values)} />
      {values.map((fact, index) => (
        <label className="seo-fact" key={fact.id}>
          <span>Public fact {index + 1}</span>
          <textarea
            required
            maxLength={2000}
            rows={2}
            value={fact.text}
            disabled={disabled}
            onChange={(event) =>
              setValues((current) =>
                current.map((item) =>
                  item.id === fact.id
                    ? { ...item, text: event.target.value }
                    : item,
                ),
              )
            }
          />
          <small>
            {fact.evidenceIds.length
              ? `Evidence: ${fact.evidenceIds.join(", ")}`
              : "Owner-supplied fact"}
          </small>
        </label>
      ))}
      <label className="seo-confirm">
        <input type="checkbox" required disabled={disabled} />I confirm these
        facts are accurate and may appear in public content.
      </label>
      <div>
        <SubmitButton
          className="seo-primary"
          pendingLabel="Confirming facts..."
          disabled={disabled || !values.length}
        >
          Confirm public facts
        </SubmitButton>
      </div>
      <p className="seo-help">
        Changing confirmed facts makes earlier drafts outdated and requires a
        new approval.
      </p>
    </form>
  );
}
