import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/auth/session";
import { getOnboardingData } from "@/lib/connections";
import { getMonitoringWorkspace } from "@/lib/monitoring/service";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { SubmitButton } from "@/components/onboarding/submit-button";
import { DashboardLoading } from "@/components/dashboard/loading";
import { ProfileForm } from "@/components/monitoring/profile-form";
import { AddQuestion, QuestionEditor } from "@/components/monitoring/questions";
import { Credentials } from "@/components/monitoring/credentials";
import { CompetitorSuggestions } from "@/components/monitoring/competitor-suggestions";
import { RunProgress } from "@/components/monitoring/run-progress";
import {
  addCompetitor,
  addTopic,
  generateTopicQuestions,
  removeCompetitor,
  removeTopic,
  startRun,
} from "./actions";

export const metadata: Metadata = { title: "AI visibility" };
type SearchParams = Promise<{ error?: string; notice?: string }>;
const notices: Record<string, string> = {
  profile_saved: "Brand and model settings saved.",
  topic_added: "Topic added. Add questions or generate a draft to review.",
  topic_removed: "Topic removed.",
  questions_generated:
    "Question drafts added. Review the wording and question types before running.",
  question_added: "Question added.",
  question_updated: "Question saved.",
  question_toggled: "Question status updated.",
  question_removed: "Question removed.",
  competitor_added: "Competitor added.",
  competitor_removed: "Competitor removed.",
  credential_saved: "Provider key verified and encrypted.",
  credential_removed: "Provider key removed.",
};

async function Visibility({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireUser();
  if (!(await getOnboardingData(user.id)).project)
    redirect("/dashboard/connections");
  const [data, params] = await Promise.all([
    getMonitoringWorkspace(user.id),
    searchParams,
  ]);
  const questions = data.topics.flatMap((topic) => topic.questions);
  const activeQuestions = questions.filter((question) => question.active);
  const activeNeutral = activeQuestions.filter(
    (question) => question.kind === "neutral",
  ).length;
  const answerCount =
    activeQuestions.length *
    data.profile.engines.length *
    data.profile.replicates;
  const activeRun = data.runs.find(
    (run) => run.status === "queued" || run.status === "running",
  );
  const accessReady = data.profile.engines.every((engine) =>
    data.availableEngines.some(
      (available) =>
        available.provider === engine.provider &&
        available.model === engine.model &&
        (engine.webSearch ? available.searchEnabled : available.plainEnabled),
    ),
  );
  const trialAvailable = data.availableEngines.some(
    (engine) => engine.funding === "trial",
  );
  const trialRemaining = Math.max(
    0,
    data.usage.trialLimit - data.usage.trialUsed,
  );
  const trialRequired =
    activeQuestions.length *
    data.profile.replicates *
    data.profile.engines.filter((engine) =>
      data.availableEngines.some(
        (available) =>
          available.provider === engine.provider &&
          available.model === engine.model &&
          (engine.webSearch
            ? available.searchFunding
            : available.plainFunding) === "trial",
      ),
    ).length;
  return (
    <>
      {params.error && (
        <div className="monitor-notice monitor-notice-error" role="alert">
          {params.error}
        </div>
      )}
      {params.notice && (
        <div className="monitor-notice" role="status">
          {notices[params.notice] ?? "Your changes are saved."}
        </div>
      )}
      <div className="monitor-heading">
        <div>
          <h1>AI visibility</h1>
          <p className="dashboard-intro">
            Review the questions your customers ask. Then check how your brand
            appears in model answers.
          </p>
        </div>
        <Button
          variant="outline"
          nativeButton={false}
          render={<Link href="/dashboard/visibility/runs" />}
        >
          View run history
        </Button>
      </div>
      <section
        className="monitor-panel monitor-run-cta"
        aria-labelledby="start-heading"
      >
        <h2 id="start-heading">Ready for your next answer check?</h2>
        <p className="monitor-help">
          {activeQuestions.length} active questions ×{" "}
          {data.profile.engines.length} models × {data.profile.replicates}{" "}
          {data.profile.replicates === 1 ? "answer" : "answers"} ={" "}
          <strong>{answerCount} requested answers</strong>. Each answer uses one
          trial answer or your provider account.
        </p>
        <p className="monitor-help">
          {activeNeutral} neutral discovery questions contribute to the primary
          visibility result. {activeQuestions.length - activeNeutral} branded
          checks are reported separately.
        </p>
        {!accessReady && (
          <p className="monitor-error">
            One or more selected models need a provider key. Add access below,
            or select an available model and save your settings.
          </p>
        )}
        {answerCount > 200 && (
          <p className="monitor-error">
            Reduce your run to 200 answers or fewer.
          </p>
        )}
        {trialRequired > trialRemaining && (
          <p className="monitor-error">
            This check needs {trialRequired} included answers and you have{" "}
            {trialRemaining} remaining. Reduce the question count or add your
            provider key.
          </p>
        )}
        <div className="monitor-actions">
          {activeRun ? (
            <Button
              nativeButton={false}
              render={
                <Link href={`/dashboard/visibility/runs/${activeRun.id}`} />
              }
            >
              View active check
            </Button>
          ) : (
            <form action={startRun}>
              <input
                type="hidden"
                name="requestId"
                value={crypto.randomUUID()}
              />
              <SubmitButton
                disabled={
                  !activeQuestions.length ||
                  !accessReady ||
                  answerCount > 200 ||
                  trialRequired > trialRemaining
                }
                pendingLabel="Starting answer check..."
              >
                Start answer check
              </SubmitButton>
            </form>
          )}
          <span className="monitor-help">
            Your saved questions and settings are preserved with the run.
          </span>
        </div>
      </section>
      <RunProgress active={Boolean(activeRun)} />
      <details className="monitor-panel" open={!data.profile.description}>
        <summary>Brand and model settings</summary>
        <p className="monitor-help">
          Keep these facts specific. They guide question drafts and identify
          mentions in saved answers.
        </p>
        <ProfileForm {...data.profile} questionCount={activeQuestions.length} />
      </details>
      <section className="monitor-panel" aria-labelledby="questions-heading">
        <div className="monitor-panel-header">
          <div>
            <h2 id="questions-heading">Topics and questions</h2>
            <p className="monitor-help">
              Review neutral questions first. Questions naming your brand are
              always treated as branded checks.
            </p>
          </div>
          <span className="monitor-tag">
            {activeQuestions.length} of 50 active
          </span>
        </div>
        <form action={addTopic} className="monitor-inline-form">
          <div className="monitor-field">
            <label htmlFor="topic-name">Add a topic</label>
            <Input
              id="topic-name"
              name="name"
              placeholder="For example, customer support software"
              maxLength={160}
              required
            />
          </div>
          <SubmitButton
            variant="outline"
            pendingLabel="Adding topic..."
            disabled={data.topics.length >= 10}
          >
            Add topic
          </SubmitButton>
        </form>
        {data.topics.length === 0 && (
          <p className="monitor-help" style={{ marginTop: 18 }}>
            Start with a product category or customer problem. You can write
            questions yourself or generate eight drafts to review.
          </p>
        )}
        {data.topics.map((topic) => (
          <article className="monitor-topic" key={topic.id}>
            <div className="monitor-topic-header">
              <h3>{topic.name}</h3>
              <div className="monitor-topic-actions">
                <form action={generateTopicQuestions}>
                  <input type="hidden" name="topicId" value={topic.id} />
                  <input type="hidden" name="count" value="8" />
                  <SubmitButton
                    size="sm"
                    variant="outline"
                    pendingLabel="Drafting questions..."
                    disabled={activeQuestions.length + 8 > 50}
                  >
                    Generate 8 questions
                  </SubmitButton>
                </form>
                <form action={removeTopic}>
                  <input type="hidden" name="topicId" value={topic.id} />
                  <SubmitButton
                    size="sm"
                    variant="ghost"
                    pendingLabel="Removing topic..."
                  >
                    Remove topic
                  </SubmitButton>
                </form>
              </div>
            </div>
            <div>
              {[...topic.questions]
                .sort(
                  (a, b) =>
                    Number(a.kind === "branded") - Number(b.kind === "branded"),
                )
                .map((question) => (
                  <QuestionEditor key={question.id} question={question} />
                ))}
            </div>
            <AddQuestion topicId={topic.id} />
          </article>
        ))}
      </section>
      <details className="monitor-panel" open={data.competitors.length === 0}>
        <summary>Competitors</summary>
        <p className="monitor-help">
          Track names and aliases that should be compared with your brand. AI
          suggestions stay as drafts until you add them.
        </p>
        <CompetitorSuggestions />
        <div className="monitor-list">
          {data.competitors.map((competitor) => (
            <div className="monitor-list-item" key={competitor.id}>
              <div>
                <strong>{competitor.name}</strong>
                <p>
                  {[competitor.domain, ...competitor.aliases]
                    .filter(Boolean)
                    .join(", ") || "No aliases or domain added"}
                </p>
              </div>
              <form action={removeCompetitor}>
                <input
                  type="hidden"
                  name="competitorId"
                  value={competitor.id}
                />
                <SubmitButton
                  size="sm"
                  variant="ghost"
                  pendingLabel="Removing..."
                >
                  Remove
                </SubmitButton>
              </form>
            </div>
          ))}
        </div>
        <form action={addCompetitor} className="monitor-form">
          <div className="monitor-form-grid">
            <div className="monitor-field">
              <label htmlFor="competitor-name">Competitor name</label>
              <Input
                id="competitor-name"
                name="name"
                required
                maxLength={120}
              />
            </div>
            <div className="monitor-field">
              <label htmlFor="competitor-domain">Domain, optional</label>
              <Input
                id="competitor-domain"
                name="domain"
                placeholder="example.com"
                maxLength={253}
              />
            </div>
          </div>
          <div className="monitor-field">
            <label htmlFor="competitor-aliases">Other names, optional</label>
            <Input
              id="competitor-aliases"
              name="aliases"
              placeholder="Separate names with commas"
              maxLength={2000}
            />
          </div>
          <SubmitButton
            variant="outline"
            pendingLabel="Adding competitor..."
            disabled={data.competitors.length >= 10}
          >
            Add competitor
          </SubmitButton>
        </form>
      </details>
      <details className="monitor-panel" id="provider-keys" open={!accessReady}>
        <summary>Provider keys and included usage</summary>
        <p className="monitor-help">
          {trialAvailable
            ? `${trialRemaining} of ${data.usage.trialLimit} included answers remain. They apply to OpenAI checks without your own key.`
            : "Included model access is not configured. Add your provider key to run answer checks."}{" "}
          Your provider may charge your account for API calls.
        </p>
        <p className="monitor-help" style={{ marginTop: 8 }}>
          {data.usage.analysisUsed} of {data.usage.analysisLimit} included
          analysis operations used today. Question drafts, competitor
          suggestions and answer analysis share this allowance.
        </p>
        <Credentials credentials={data.credentials} />
      </details>
    </>
  );
}

export default function VisibilityPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  return (
    <Suspense fallback={<DashboardLoading />}>
      <Visibility searchParams={searchParams} />
    </Suspense>
  );
}
