import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/auth/session";
import { getMonitoringRun } from "@/lib/monitoring/service";
import { isOwnedDomain } from "@/lib/monitoring/detection";
import { DashboardLoading } from "@/components/dashboard/loading";
import { SubmitButton } from "@/components/onboarding/submit-button";
import { AnswerText } from "@/components/monitoring/answer-text";
import {
  MetricSummary,
  ResultBreakdowns,
  RunStatus,
  dateTime,
  type RunDetail,
} from "@/components/monitoring/results";
import { RunProgress } from "@/components/monitoring/run-progress";
import { retryRun } from "../../actions";

export const metadata: Metadata = { title: "Answer check" };
type Params = Promise<{ runId: string }>;
const analysisLabels = {
  pending: "Analysis pending",
  complete: "Analysis available",
  failed: "Analysis unavailable",
  not_needed: "No mentions to analyze",
};

function safeSourceUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:"
      ? url.href
      : null;
  } catch {
    return null;
  }
}

function AnswerEvidence({
  answer,
  detail,
  open,
}: {
  answer: RunDetail["answers"][number];
  detail: RunDetail;
  open: boolean;
}) {
  const question = detail.snapshot.questions.find(
    (item) => item.id === answer.questionId,
  );
  const engine = detail.snapshot.engines.find(
    (item) => item.key === answer.engineKey,
  );
  const ownedDomain = new URL(detail.snapshot.websiteUrl).hostname;
  return (
    <details className="monitor-evidence" open={open}>
      <summary>
        <strong>{question?.text ?? "Saved question unavailable"}</strong>
        <span className="monitor-question-tags">
          <span
            className={`monitor-tag monitor-tag-${question?.kind ?? "neutral"}`}
          >
            {question?.kind === "branded"
              ? "Branded check"
              : "Neutral discovery"}
          </span>
          <span className="monitor-tag">
            {answer.actualModel ?? engine?.model}
          </span>
          <span className="monitor-tag">Repeat {answer.replicate}</span>
          <span
            className={`monitor-tag ${answer.status === "failed" ? "monitor-tag-error" : answer.status === "succeeded" ? "monitor-tag-good" : ""}`}
          >
            {answer.status === "succeeded"
              ? "Answer captured"
              : answer.status === "failed"
                ? "Answer failed"
                : answer.status === "running"
                  ? "Capturing answer"
                  : "Waiting"}
          </span>
        </span>
      </summary>
      <div className="monitor-evidence-content">
        <div className="monitor-evidence-meta">
          <span className="monitor-tag">
            {engine?.provider} API answer check
          </span>
          <span className="monitor-tag">Requested {engine?.model}</span>
          <span className="monitor-tag">
            Returned {answer.actualModel ?? "Pending"}
          </span>
          <span className="monitor-tag">
            Route {engine?.route ?? "Unavailable"}
          </span>
          <span className="monitor-tag">
            {engine?.webSearch ? "Search requested" : "Search off"}
          </span>
          <span
            className={`monitor-tag ${answer.grounding === "confirmed" ? "monitor-tag-good" : ""}`}
          >
            {answer.grounding === "confirmed"
              ? "Search confirmed"
              : answer.grounding === "unconfirmed"
                ? "Search unconfirmed"
                : answer.grounding === "disabled"
                  ? "Search disabled"
                  : "Search status pending"}
          </span>
          <span className="monitor-tag">
            {analysisLabels[answer.analysisStatus]}
          </span>
          {answer.finishedAt && (
            <span className="monitor-tag">{dateTime(answer.finishedAt)}</span>
          )}
        </div>
        <h3>Saved model instructions</h3>
        <div className="monitor-prompt">
          {engine?.instructions ??
            "Instructions were not retained for this check."}
        </div>
        <h3>Exact question sent</h3>
        <div className="monitor-prompt">
          {question?.text ?? "The saved question is unavailable."}
        </div>
        <p className="monitor-help">
          Country {detail.snapshot.countryCode}. Language{" "}
          {detail.snapshot.languageCode}.{" "}
          {engine?.webSearch
            ? "Web search was requested. Only confirmed search answers enter primary metrics."
            : "The model was asked to answer using its existing knowledge."}
        </p>
        {answer.status === "failed" ? (
          <div
            className="monitor-notice monitor-notice-error"
            role="alert"
            style={{ marginTop: 20 }}
          >
            {answer.error ??
              "This answer could not be captured. Review access and retry the failed answers."}{" "}
            A failed answer is not a no-mention result.
          </div>
        ) : answer.text !== null ? (
          <>
            <h3>Full saved answer</h3>
            <div className="monitor-key">
              <span>
                <i className="monitor-highlight-brand" />
                Your brand
              </span>
              <span>
                <i className="monitor-highlight-competitor" />
                Tracked competitor
              </span>
            </div>
            <div style={{ marginTop: 15 }}>
              <AnswerText
                text={answer.text}
                entities={detail.snapshot.entities.filter((entity) =>
                  answer.mentions.some(
                    (mention) => mention.entityKey === entity.key,
                  ),
                )}
              />
            </div>
            {answer.analysisError && (
              <p className="monitor-error" style={{ marginTop: 16 }}>
                {answer.analysisError}
              </p>
            )}
            <h3>Detected mentions</h3>
            {answer.mentions.length ? (
              <div className="monitor-table-wrap">
                <table className="monitor-table">
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Occurrences</th>
                      <th>Sentiment</th>
                      <th>Recommended</th>
                    </tr>
                  </thead>
                  <tbody>
                    {answer.mentions.map((mention) => (
                      <tr key={mention.entityKey}>
                        <td>{mention.name}</td>
                        <td>{mention.count}</td>
                        <td>{mention.sentiment ?? "Unknown"}</td>
                        <td>
                          {mention.recommended === null
                            ? "Unknown"
                            : mention.recommended
                              ? "Yes"
                              : "No"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="monitor-help">
                No tracked brand names were detected in this captured answer.
              </p>
            )}
            <h3>Sources returned by the provider</h3>
            {answer.sources.length ? (
              <div className="monitor-source-list">
                {answer.sources.map((source, index) => {
                  const url = safeSourceUrl(source.url);
                  return (
                    <div
                      className="monitor-source"
                      key={`${source.url}-${index}`}
                    >
                      {url ? (
                        <a href={url} target="_blank" rel="noopener noreferrer">
                          {source.title || source.domain || url}
                        </a>
                      ) : (
                        <span>
                          {source.title ||
                            source.domain ||
                            "Source URL unavailable"}
                        </span>
                      )}
                      {isOwnedDomain(source.domain, ownedDomain) && (
                        <span className="monitor-tag monitor-tag-good">
                          Your website
                        </span>
                      )}
                      <p>{source.url}</p>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="monitor-help">
                The provider returned no source links for this answer.
              </p>
            )}
          </>
        ) : (
          <p className="monitor-help" style={{ marginTop: 20 }}>
            The answer has not been captured yet. Background updates will appear
            here.
          </p>
        )}
      </div>
    </details>
  );
}

async function Detail({ params }: { params: Params }) {
  const user = await requireUser();
  const parsed = z.uuid().safeParse((await params).runId);
  if (!parsed.success) notFound();
  const detail = await getMonitoringRun(user.id, parsed.data);
  if (!detail) notFound();
  const active =
    detail.run.status === "queued" || detail.run.status === "running";
  const failedAnalysisCount = detail.answers.filter(
    (answer) =>
      answer.status === "succeeded" && answer.analysisStatus === "failed",
  ).length;
  const retryLabel =
    detail.metrics.failed && failedAnalysisCount
      ? "Retry failed answers and analysis"
      : detail.metrics.failed
        ? `Retry ${detail.metrics.failed} failed ${detail.metrics.failed === 1 ? "answer" : "answers"}`
        : `Retry ${failedAnalysisCount} unavailable ${failedAnalysisCount === 1 ? "analysis" : "analyses"}`;
  const neutral = detail.answers.filter(
    (answer) =>
      detail.snapshot.questions.find(
        (question) => question.id === answer.questionId,
      )?.kind === "neutral",
  );
  const branded = detail.answers.filter(
    (answer) =>
      detail.snapshot.questions.find(
        (question) => question.id === answer.questionId,
      )?.kind === "branded",
  );
  return (
    <>
      <Link href="/dashboard/visibility/runs" className="monitor-help">
        Back to run history
      </Link>
      <div className="monitor-heading" style={{ marginTop: 19 }}>
        <div>
          <h1>Answer check</h1>
          <p className="dashboard-intro">
            {detail.snapshot.brandName} · {dateTime(detail.run.createdAt)}
          </p>
        </div>
        <RunStatus status={detail.run.status} />
      </div>
      {detail.run.dispatchError && (
        <div role="status" className="monitor-notice">
          {detail.run.dispatchError}
        </div>
      )}
      {detail.run.error && (
        <div role="alert" className="monitor-notice monitor-notice-error">
          {detail.run.error}
        </div>
      )}
      <RunProgress active={active} />
      <MetricSummary metrics={detail.metrics} />
      {!active && (detail.metrics.failed > 0 || failedAnalysisCount > 0) && (
        <form
          action={retryRun}
          className="monitor-actions"
          style={{ marginTop: 22 }}
        >
          <input type="hidden" name="runId" value={detail.run.id} />
          <input type="hidden" name="requestId" value={crypto.randomUUID()} />
          <SubmitButton pendingLabel="Queueing retry...">
            {retryLabel}
          </SubmitButton>
          <p className="monitor-help">
            Failed answer retries can use additional trial answers or provider
            usage. Saved answer analysis is retried without repeating model
            calls.
          </p>
        </form>
      )}
      <ResultBreakdowns
        metrics={detail.metrics}
        brandName={detail.snapshot.brandName}
      />
      <section
        style={{ marginTop: 34 }}
        aria-labelledby="neutral-answers-heading"
      >
        <h2 id="neutral-answers-heading">Saved neutral answers</h2>
        <p className="monitor-help" style={{ marginTop: 8 }}>
          Read the exact question, full response and sources for each model and
          repeat.
        </p>
        {neutral.length ? (
          neutral.map((answer, index) => (
            <AnswerEvidence
              key={answer.id}
              answer={answer}
              detail={detail}
              open={index === 0}
            />
          ))
        ) : (
          <p className="monitor-help" style={{ marginTop: 18 }}>
            This run has no neutral discovery questions.
          </p>
        )}
      </section>
      {branded.length > 0 && (
        <section
          style={{ marginTop: 34 }}
          aria-labelledby="branded-answers-heading"
        >
          <h2 id="branded-answers-heading">Branded checks</h2>
          <p className="monitor-help" style={{ marginTop: 8 }}>
            These questions name your brand and are excluded from primary
            discovery metrics.
          </p>
          {branded.map((answer) => (
            <AnswerEvidence
              key={answer.id}
              answer={answer}
              detail={detail}
              open={false}
            />
          ))}
        </section>
      )}
    </>
  );
}

export default function RunDetailPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<DashboardLoading />}>
      <Detail params={params} />
    </Suspense>
  );
}
