import type { ReactNode } from "react";
import {
  IconCheck,
  IconCircle,
  IconTool,
  IconAlertCircle,
} from "@tabler/icons-react";
import type { SeoActivityEntry, SeoAgentEvent } from "@/lib/seo/activity-types";
import { seoTime } from "./format";

function title(value: string) {
  const text = value.replaceAll("_", " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function eventContent(event: SeoAgentEvent): {
  title: string;
  detail: string | null;
  receipt: ReactNode;
  evidenceIds: string[];
  tone: "normal" | "success" | "error";
} {
  const normal = { receipt: null, evidenceIds: [], tone: "normal" } satisfies {
    receipt: ReactNode;
    evidenceIds: string[];
    tone: "normal" | "success" | "error";
  };
  switch (event.kind) {
    case "agent_started":
      return {
        ...normal,
        title:
          event.mode === "review"
            ? "Review started"
            : "Draft preparation started",
        detail: `Workflow ${event.runtimeVersion}`,
      };
    case "model_started":
      return {
        ...normal,
        title: `Evaluating evidence, round ${event.round}`,
        detail: "The model request was recorded before it was sent.",
      };
    case "model_completed":
      return {
        ...normal,
        title: "Model response received",
        detail: `${event.model}. ${event.inputTokens === null ? "Input usage unavailable" : `${event.inputTokens.toLocaleString("en-IN")} input tokens`}. ${event.outputTokens === null ? "Output usage unavailable" : `${event.outputTokens.toLocaleString("en-IN")} output tokens`}.`,
      };
    case "model_failed":
      return {
        ...normal,
        title:
          event.outcome === "unknown"
            ? "Model request outcome unknown"
            : "Model request rejected",
        detail: event.summary,
        tone: "error",
      };
    case "tool_started":
      return {
        ...normal,
        title: title(event.tool),
        detail: event.purpose,
        evidenceIds: event.evidenceIds,
        receipt: (
          <details>
            <summary>Requested inputs</summary>
            <pre>{JSON.stringify(event.arguments, null, 2)}</pre>
          </details>
        ),
      };
    case "tool_completed":
      return {
        ...normal,
        title: `${title(event.tool)} completed`,
        detail: null,
        evidenceIds: event.evidenceIds,
        tone: "success",
        receipt: (
          <details>
            <summary>Observed result</summary>
            <pre>{JSON.stringify(event.observation, null, 2)}</pre>
          </details>
        ),
      };
    case "tool_failed":
      return {
        ...normal,
        title: `${title(event.tool)} did not finish`,
        detail: event.message,
        tone: "error",
      };
    case "decision":
      return {
        ...normal,
        title: "Decision summary",
        detail: event.summary,
        evidenceIds: event.evidenceIds,
      };
    case "agent_finished":
      return {
        ...normal,
        title: "Work saved for review",
        detail: event.summary,
        tone: "success",
      };
    case "agent_stopped":
      return {
        ...normal,
        title: "Agent stopped",
        detail: event.summary,
        tone: "error",
      };
    default: {
      const exhaustive: never = event;
      return exhaustive;
    }
  }
}

export function SeoActivity({
  entries,
  active = false,
}: {
  entries: SeoActivityEntry[];
  active?: boolean;
}) {
  const calls = entries.filter(
    (entry) => entry.event.kind === "tool_started",
  ).length;
  return (
    <section
      className="seo-panel seo-activity"
      aria-labelledby="seo-activity-title"
    >
      <div className="seo-section-heading">
        <div>
          <h2 id="seo-activity-title">Activity</h2>
          <p>
            What the agent inspected, the results it received and its decision
            summaries.
          </p>
        </div>
        <span className="seo-muted">
          {calls} tool {calls === 1 ? "call" : "calls"}
        </span>
      </div>
      {entries.length === 0 ? (
        <p className="seo-help">
          {active
            ? "Waiting for the worker to record its first step. You can leave and return later."
            : "No agent activity has been recorded for this task."}
        </p>
      ) : (
        <ol className="seo-timeline">
          {entries.map((entry) => {
            const content = eventContent(entry.event);
            const Icon =
              content.tone === "error"
                ? IconAlertCircle
                : content.tone === "success"
                  ? IconCheck
                  : entry.event.kind === "tool_started"
                    ? IconTool
                    : IconCircle;
            return (
              <li
                key={entry.id}
                className={`seo-event seo-event-${content.tone}`}
              >
                <span className="seo-event-marker">
                  <Icon size={15} aria-hidden="true" />
                </span>
                <div className="seo-event-content">
                  <div className="seo-event-heading">
                    <h3>{content.title}</h3>
                    <time dateTime={entry.createdAt}>
                      {seoTime(entry.createdAt)}
                    </time>
                  </div>
                  {content.detail && <p>{content.detail}</p>}
                  {content.evidenceIds.length > 0 && (
                    <div
                      className="seo-evidence-tags"
                      aria-label="Evidence references"
                    >
                      {content.evidenceIds.map((id) => (
                        <span key={id}>{id}</span>
                      ))}
                    </div>
                  )}
                  {content.receipt}
                </div>
              </li>
            );
          })}
        </ol>
      )}
      <p className="seo-footnote">
        Explanations summarize actions and evidence. Tool records preserve the
        captured results; unavailable or truncated data remains identified in
        those results.
      </p>
    </section>
  );
}
