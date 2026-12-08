import Link from "next/link";
import type {
  getMonitoringRun,
  getMonitoringWorkspace,
} from "@/lib/monitoring/service";

export type RunDetail = NonNullable<
  Awaited<ReturnType<typeof getMonitoringRun>>
>;
type Runs = Awaited<ReturnType<typeof getMonitoringWorkspace>>["runs"];
export const percentage = (value: number | null) =>
  value === null ? "No data" : `${Math.round(value * 100)}%`;
export const dateTime = (value: Date) =>
  new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(value) + " UTC";
const intervalLabel = (interval: RunDetail["metrics"]["visibilityInterval"]) =>
  interval
    ? `95% interval ${percentage(interval.low)} to ${percentage(interval.high)}`
    : "No eligible answers";

export function RunStatus({ status }: { status: Runs[number]["status"] }) {
  const labels = {
    queued: "Queued",
    running: "In progress",
    completed: "Completed",
    partial: "Partial results",
    failed: "Failed",
  };
  return (
    <span className={`monitor-tag monitor-status-${status}`}>
      {labels[status]}
    </span>
  );
}

export function RunList({ runs }: { runs: Runs }) {
  if (!runs.length)
    return (
      <div className="monitor-empty">
        <h2>No answer checks yet</h2>
        <p>
          Review your brand, add questions and choose model access to capture
          your first answers.
        </p>
        <Link href="/dashboard/visibility">Set up your first check</Link>
      </div>
    );
  return (
    <div className="monitor-run-list">
      {runs.map((run) => (
        <Link
          className="monitor-run-link"
          href={`/dashboard/visibility/runs/${run.id}`}
          key={run.id}
        >
          <div>
            <strong>{dateTime(run.createdAt)}</strong>
            <p>
              {run.snapshot.questions.length} questions ×{" "}
              {run.snapshot.engines.length} models × {run.snapshot.replicates}{" "}
              {run.snapshot.replicates === 1 ? "answer" : "answers"}
            </p>
            <p>
              {run.snapshot.engines
                .map(
                  (engine) =>
                    `${engine.model} · ${engine.webSearch ? "search requested" : "search off"}`,
                )
                .join("; ")}
            </p>
          </div>
          <RunStatus status={run.status} />
        </Link>
      ))}
    </div>
  );
}

export function MetricSummary({ metrics }: { metrics: RunDetail["metrics"] }) {
  return (
    <>
      <div className="monitor-stats">
        <div className="monitor-stat">
          <span>Brand mention rate</span>
          <strong>{percentage(metrics.visibility)}</strong>
          <small>
            {metrics.brandAnswers} of {metrics.eligible} eligible answers.{" "}
            {intervalLabel(metrics.visibilityInterval)}.
          </small>
        </div>
        <div className="monitor-stat">
          <span>Owned citation rate</span>
          <strong>{percentage(metrics.ownedCitationRate)}</strong>
          <small>
            {metrics.ownedCitations} of {metrics.eligible} eligible answers.{" "}
            {intervalLabel(metrics.ownedCitationInterval)}.
          </small>
        </div>
        <div className="monitor-stat">
          <span>Answer capture</span>
          <strong>
            {metrics.succeeded}/{metrics.total}
          </strong>
          <small>
            {metrics.failed} failed. {metrics.pending} pending.
          </small>
        </div>
      </div>
      <p className="monitor-help" style={{ marginTop: 15 }}>
        Primary results include successful neutral answers. Search checks must
        have confirmed grounding. {metrics.branded} branded answers and{" "}
        {metrics.excludedUngrounded} unconfirmed search answers are excluded. A
        citation is a link to your website, while a mention names your brand in
        the answer.
      </p>
      <p className="monitor-help" style={{ marginTop: 8 }}>
        {metrics.guidance} The 95% Wilson interval describes this bounded answer
        sample. Repeated API answers do not measure consumer traffic or market
        share.
      </p>
    </>
  );
}

export function ResultBreakdowns({
  metrics,
  brandName,
}: {
  metrics: RunDetail["metrics"];
  brandName: string;
}) {
  const entities = [
    {
      key: "brand",
      name: brandName,
      visibility: metrics.visibility,
      answers: metrics.brandAnswers,
      occurrences: metrics.brandOccurrences,
      shareOfVoice: metrics.shareOfVoice,
    },
    ...metrics.competitors,
  ];
  return (
    <>
      <section className="monitor-panel">
        <h2>Who appeared in the answers?</h2>
        <p className="monitor-help" style={{ marginTop: 8 }}>
          Mention rate uses {metrics.eligible} eligible answers. Share of voice
          counts name occurrences among the tracked brands.
        </p>
        <div className="monitor-breakdown">
          {entities.map((entity) => (
            <div className="monitor-bar-row" key={entity.key}>
              <span>{entity.name}</span>
              <div className="monitor-bar-track">
                <div
                  className="monitor-bar-value"
                  style={{ width: `${(entity.visibility ?? 0) * 100}%` }}
                />
              </div>
              <div>
                {percentage(entity.visibility)}
                <br />
                <small>
                  {entity.answers}/{metrics.eligible} answers
                </small>
              </div>
            </div>
          ))}
        </div>
        <div className="monitor-table-wrap">
          <table className="monitor-table">
            <thead>
              <tr>
                <th>Tracked brand</th>
                <th>Occurrences</th>
                <th>Share of voice</th>
              </tr>
            </thead>
            <tbody>
              {entities.map((entity) => (
                <tr key={entity.key}>
                  <td>{entity.name}</td>
                  <td>{entity.occurrences}</td>
                  <td>{percentage(entity.shareOfVoice)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section className="monitor-panel">
        <h2>How your brand appeared</h2>
        <div className="monitor-stats">
          <div className="monitor-stat">
            <span>Average prominence</span>
            <strong>{percentage(metrics.averageProminence)}</strong>
            <small>
              Earlier first mentions score higher. Only answers naming your
              brand count.
            </small>
          </div>
          <div className="monitor-stat">
            <span>Recommendation rate</span>
            <strong>{percentage(metrics.recommendations.rate)}</strong>
            <small>
              {metrics.recommendations.yes} yes in{" "}
              {metrics.recommendations.known} analyzed mentions.{" "}
              {metrics.recommendations.unknown} unknown.
            </small>
          </div>
          <div className="monitor-stat">
            <span>Sentiment analyzed</span>
            <strong>{metrics.sentiment.known}</strong>
            <small>
              {metrics.sentiment.positive} positive, {metrics.sentiment.neutral}{" "}
              neutral, {metrics.sentiment.negative} negative.{" "}
              {metrics.sentiment.unknown} unknown.
            </small>
          </div>
        </div>
        <p className="monitor-help" style={{ marginTop: 12 }}>
          Sentiment and recommendations appear only when analysis is available.
          Unknown results are not counted as neutral or negative.
        </p>
      </section>
      <section className="monitor-panel">
        <h2>Models and search modes</h2>
        <p className="monitor-help" style={{ marginTop: 8 }}>
          Compare API model checks with the same requested model, returned
          model, route and search mode.
        </p>
        <div className="monitor-table-wrap">
          <table className="monitor-table">
            <thead>
              <tr>
                <th>Model</th>
                <th>Route and mode</th>
                <th>Mention rate</th>
                <th>Owned citation rate</th>
                <th>Captured</th>
              </tr>
            </thead>
            <tbody>
              {metrics.engines.map((engine, index) => (
                <tr key={`${engine.engineKey}-${engine.actualModel}-${index}`}>
                  <td>
                    <strong>
                      {engine.actualModel ?? "Awaiting model response"}
                    </strong>
                    <br />
                    <span>Requested {engine.requestedModel}</span>
                  </td>
                  <td>
                    {engine.route}
                    <br />
                    {engine.webSearch ? "Search requested" : "Search off"}
                  </td>
                  <td>
                    {percentage(engine.visibility)}
                    <br />
                    {engine.brandAnswers}/{engine.eligible}
                  </td>
                  <td>
                    {percentage(engine.ownedCitationRate)}
                    <br />
                    {engine.ownedCitations}/{engine.eligible}
                  </td>
                  <td>
                    {engine.succeeded}/{engine.total}
                    <br />
                    {engine.failed} failed
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section className="monitor-panel">
        <h2>Topics</h2>
        <div className="monitor-breakdown">
          {metrics.topics.map((topic) => (
            <div className="monitor-bar-row" key={topic.id}>
              <span>{topic.name}</span>
              <div className="monitor-bar-track">
                <div
                  className="monitor-bar-value"
                  style={{ width: `${(topic.visibility ?? 0) * 100}%` }}
                />
              </div>
              <div>
                {percentage(topic.visibility)}
                <br />
                <small>
                  {topic.brandAnswers}/{topic.eligible} answers
                </small>
              </div>
            </div>
          ))}
        </div>
      </section>
      <section className="monitor-panel">
        <h2>Questions</h2>
        <div className="monitor-table-wrap">
          <table className="monitor-table">
            <thead>
              <tr>
                <th>Question</th>
                <th>Mention rate</th>
                <th>Owned citation rate</th>
                <th>Captured</th>
              </tr>
            </thead>
            <tbody>
              {[...metrics.questions]
                .sort(
                  (a, b) =>
                    Number(a.kind === "branded") - Number(b.kind === "branded"),
                )
                .map((question) => (
                  <tr key={question.id}>
                    <td>
                      {question.text}
                      <div className="monitor-question-tags">
                        <span
                          className={`monitor-tag monitor-tag-${question.kind}`}
                        >
                          {question.kind === "branded"
                            ? "Branded check"
                            : "Neutral discovery"}
                        </span>
                      </div>
                    </td>
                    <td>
                      {question.kind === "branded" ? (
                        "Separate branded check"
                      ) : (
                        <>
                          {percentage(question.visibility)}
                          <br />
                          {question.brandAnswers}/{question.eligible}
                        </>
                      )}
                    </td>
                    <td>
                      {question.kind === "branded" ? (
                        "See saved answers"
                      ) : (
                        <>
                          {percentage(question.ownedCitationRate)}
                          <br />
                          {question.ownedCitations}/{question.eligible}
                        </>
                      )}
                    </td>
                    <td>
                      {question.succeeded}/{question.total}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </section>
      <section className="monitor-panel">
        <h2>Cited sources</h2>
        <p className="monitor-help" style={{ marginTop: 8 }}>
          Source comparisons use eligible neutral answers. A source link does
          not imply a brand mention.
        </p>
        {metrics.sources.length ? (
          <div className="monitor-table-wrap">
            <table className="monitor-table">
              <thead>
                <tr>
                  <th>Domain</th>
                  <th>Answers citing it</th>
                  <th>Source links</th>
                </tr>
              </thead>
              <tbody>
                {metrics.sources.map((source) => (
                  <tr key={source.domain}>
                    <td>
                      {source.domain}{" "}
                      {source.owned && (
                        <span className="monitor-tag monitor-tag-good">
                          Your website
                        </span>
                      )}
                    </td>
                    <td>
                      {source.answers}/{metrics.eligible}
                    </td>
                    <td>{source.citations}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="monitor-help" style={{ marginTop: 16 }}>
            No source links were returned in eligible answers.
          </p>
        )}
      </section>
    </>
  );
}
