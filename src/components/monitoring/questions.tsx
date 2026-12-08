import type { monitoringQuestions } from "@/db/schema";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { SubmitButton } from "@/components/onboarding/submit-button";
import {
  addQuestion,
  removeQuestion,
  toggleQuestion,
  updateQuestion,
} from "@/app/dashboard/visibility/actions";

type Question = typeof monitoringQuestions.$inferSelect;

function QuestionFields({
  question,
  prefix,
}: {
  question?: Question;
  prefix: string;
}) {
  return (
    <>
      <div className="monitor-field">
        <label htmlFor={`${prefix}-text`}>Question</label>
        <Textarea
          id={`${prefix}-text`}
          name="text"
          defaultValue={question?.text ?? ""}
          maxLength={2000}
          rows={2}
          placeholder="What would someone ask before choosing a product like yours?"
          required
        />
      </div>
      <div className="monitor-form-grid">
        <div className="monitor-field">
          <label htmlFor={`${prefix}-specificity`}>Specificity</label>
          <NativeSelect
            id={`${prefix}-specificity`}
            name="specificity"
            defaultValue={question?.specificity ?? "general"}
          >
            <NativeSelectOption value="general">General</NativeSelectOption>
            <NativeSelectOption value="mid">Mid</NativeSelectOption>
            <NativeSelectOption value="niche">Niche</NativeSelectOption>
          </NativeSelect>
        </div>
        <div className="monitor-field">
          <label htmlFor={`${prefix}-kind`}>Question type</label>
          <NativeSelect
            id={`${prefix}-kind`}
            name="kind"
            defaultValue={question?.kind ?? "neutral"}
          >
            <NativeSelectOption value="neutral">
              Neutral discovery
            </NativeSelectOption>
            <NativeSelectOption value="branded">
              Branded check
            </NativeSelectOption>
          </NativeSelect>
        </div>
      </div>
      <div className="monitor-field">
        <label htmlFor={`${prefix}-target`}>Related page URL, optional</label>
        <Input
          id={`${prefix}-target`}
          name="targetUrl"
          type="url"
          defaultValue={question?.targetUrl ?? ""}
          placeholder="https://example.com/your-page"
          maxLength={2000}
        />
      </div>
    </>
  );
}

export function QuestionEditor({ question }: { question: Question }) {
  return (
    <div className="monitor-question">
      <details>
        <summary>
          <strong>{question.text}</strong>
          <span className="monitor-question-tags">
            <span className={`monitor-tag monitor-tag-${question.kind}`}>
              {question.kind === "neutral"
                ? "Neutral discovery"
                : "Branded check"}
            </span>
            <span className="monitor-tag">{question.specificity}</span>
            <span className="monitor-tag">
              {question.active ? "Active" : "Paused"}
            </span>
            <span className="monitor-tag">
              {question.source === "ai" ? "AI draft" : "Added manually"}
            </span>
          </span>
        </summary>
        <form action={updateQuestion} className="monitor-form">
          <input type="hidden" name="questionId" value={question.id} />
          <QuestionFields question={question} prefix={question.id} />
          <SubmitButton pendingLabel="Saving question...">
            Save question
          </SubmitButton>
        </form>
      </details>
      <div className="monitor-actions" style={{ marginTop: 12 }}>
        <form action={toggleQuestion}>
          <input type="hidden" name="questionId" value={question.id} />
          <input type="hidden" name="active" value={String(!question.active)} />
          <SubmitButton variant="outline" size="sm" pendingLabel="Updating...">
            {question.active ? "Pause question" : "Activate question"}
          </SubmitButton>
        </form>
        <form action={removeQuestion}>
          <input type="hidden" name="questionId" value={question.id} />
          <SubmitButton variant="ghost" size="sm" pendingLabel="Removing...">
            Remove question
          </SubmitButton>
        </form>
      </div>
    </div>
  );
}

export function AddQuestion({ topicId }: { topicId: string }) {
  return (
    <details className="monitor-add-question">
      <summary>Add a question</summary>
      <form action={addQuestion} className="monitor-form">
        <input type="hidden" name="topicId" value={topicId} />
        <QuestionFields prefix={`new-${topicId}`} />
        <SubmitButton pendingLabel="Adding question...">
          Add question
        </SubmitButton>
      </form>
    </details>
  );
}
