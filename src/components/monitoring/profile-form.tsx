"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { SubmitButton } from "@/components/onboarding/submit-button";
import { PROVIDER_CATALOG } from "@/lib/monitoring/catalog";
import type { EngineSelection } from "@/lib/monitoring/types";
import { saveProfile } from "@/app/dashboard/visibility/actions";

export function ProfileForm({
  brandName,
  aliases,
  description,
  engines: savedEngines,
  replicates: savedReplicates,
  questionCount,
}: {
  brandName: string;
  aliases: string[];
  description: string;
  engines: EngineSelection[];
  replicates: number;
  questionCount: number;
}) {
  const [engines, setEngines] = useState(savedEngines);
  const [replicates, setReplicates] = useState(savedReplicates);
  function updateEngine(
    provider: EngineSelection["provider"],
    patch: Partial<Pick<EngineSelection, "model" | "webSearch">>,
  ) {
    setEngines((current) =>
      current.map((engine) =>
        engine.provider === provider ? { ...engine, ...patch } : engine,
      ),
    );
  }
  const answerCount = questionCount * engines.length * replicates;
  return (
    <form action={saveProfile} className="monitor-form">
      <div className="monitor-form-grid">
        <div className="monitor-field">
          <label htmlFor="brand-name">Brand name</label>
          <Input
            id="brand-name"
            name="brandName"
            defaultValue={brandName}
            maxLength={120}
            required
            autoComplete="organization"
          />
        </div>
        <div className="monitor-field">
          <label htmlFor="brand-aliases">Other names</label>
          <Input
            id="brand-aliases"
            name="aliases"
            defaultValue={aliases.join(", ")}
            placeholder="Separate names with commas"
            maxLength={1000}
          />
          <p>
            Names people use for your brand. Do not add generic product terms.
          </p>
        </div>
      </div>
      <div className="monitor-field">
        <label htmlFor="brand-description">What does your business do?</label>
        <Textarea
          id="brand-description"
          name="description"
          defaultValue={description}
          rows={3}
          maxLength={4000}
          placeholder="Describe your product, audience and market."
          required
        />
      </div>
      <div id="model-access" className="monitor-subsection">
        <h3>Choose model checks</h3>
        <p className="monitor-help">
          These are API answer checks. Each saved run records the requested
          model and the model returned by the provider.
        </p>
        <input type="hidden" name="engines" value={JSON.stringify(engines)} />
        <div className="monitor-engine-list">
          {PROVIDER_CATALOG.map((provider) => {
            const selected = engines.find(
              (engine) => engine.provider === provider.id,
            );
            return (
              <div className="monitor-engine" key={provider.id}>
                <label className="monitor-check">
                  <input
                    type="checkbox"
                    checked={Boolean(selected)}
                    onChange={(event) =>
                      setEngines((current) =>
                        event.target.checked
                          ? [
                              ...current,
                              {
                                provider: provider.id,
                                model: provider.defaultModel,
                                webSearch: true,
                              },
                            ]
                          : current.filter(
                              (engine) => engine.provider !== provider.id,
                            ),
                      )
                    }
                  />
                  <span>
                    <strong>{provider.name}</strong>
                    <small>{provider.surface}</small>
                  </span>
                </label>
                <div className="monitor-engine-options">
                  <label className="sr-only" htmlFor={`model-${provider.id}`}>
                    {provider.name} model
                  </label>
                  <NativeSelect
                    id={`model-${provider.id}`}
                    value={selected?.model ?? provider.defaultModel}
                    disabled={!selected}
                    onChange={(event) =>
                      updateEngine(provider.id, { model: event.target.value })
                    }
                  >
                    {provider.models.map((model) => (
                      <NativeSelectOption key={model.id} value={model.id}>
                        {model.name}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                  <label className="monitor-check">
                    <input
                      type="checkbox"
                      checked={selected?.webSearch ?? true}
                      disabled={!selected || provider.id === "perplexity"}
                      onChange={(event) =>
                        updateEngine(provider.id, {
                          webSearch: event.target.checked,
                        })
                      }
                    />
                    <span>Request web search</span>
                  </label>
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <div className="monitor-form-grid">
        <div className="monitor-field">
          <label htmlFor="replicates">Answers per question and model</label>
          <Input
            id="replicates"
            name="replicates"
            type="number"
            min={1}
            max={10}
            value={replicates}
            onChange={(event) =>
              setReplicates(
                Math.max(1, Math.min(10, Number(event.target.value) || 1)),
              )
            }
            required
          />
          <p>Repeat checks to observe variation. Maximum 10.</p>
        </div>
        <div className="monitor-estimate">
          <strong>{answerCount} requested answers</strong>
          <p>
            {questionCount} active questions × {engines.length} models ×{" "}
            {replicates} {replicates === 1 ? "answer" : "answers"}. Maximum 200
            per run.
          </p>
        </div>
      </div>
      {answerCount > 200 && (
        <p role="alert" className="monitor-error">
          Reduce your active questions, models or repeats to stay within 200
          answers.
        </p>
      )}
      <SubmitButton
        disabled={!engines.length || answerCount > 200}
        pendingLabel="Saving setup..."
      >
        Save brand and model settings
      </SubmitButton>
    </form>
  );
}
