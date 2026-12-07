"use client";

import { useState } from "react";
import {
  IconArrowRight,
  IconCheck,
  IconCircleDashed,
  IconFileText,
  IconGitPullRequest,
  IconMessageSearch,
  IconSearch,
  IconSparkles,
  IconWorld,
} from "@tabler/icons-react";

const screens = [
  { id: "visibility", label: "AI visibility", icon: IconMessageSearch },
  { id: "opportunity", label: "SEO opportunity", icon: IconSparkles },
  { id: "review", label: "Your review", icon: IconGitPullRequest },
];

const questions = [
  {
    question: "Best project tools for a small team?",
    provider: "OpenAI API",
    mentioned: true,
  },
  {
    question: "What should I use instead of a spreadsheet?",
    provider: "Gemini API",
    mentioned: false,
  },
  {
    question: "Simple ways to manage client projects?",
    provider: "Anthropic API",
    mentioned: true,
  },
];

export function ProductPreview() {
  const [screen, setScreen] = useState("visibility");
  return (
    <div className="workspace-preview">
      <div className="preview-topbar">
        <div className="preview-address">
          <IconWorld size={15} aria-hidden="true" /> acme.example
        </div>
        <span className="example-badge">Illustrative preview</span>
      </div>
      <div className="preview-layout">
        <aside className="preview-sidebar">
          <span className="preview-workspace">Acme workspace</span>
          <p>From a question to a change.</p>
          <div
            className="preview-navigation"
            aria-label="Explore the example workflow"
          >
            {screens.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={screen === item.id}
                onClick={() => setScreen(item.id)}
              >
                <item.icon size={18} aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            ))}
          </div>
          <div className="preview-sidebar-note">
            <span className="small-dot" /> Your site. Your decisions.
          </div>
        </aside>
        <div className="preview-main" aria-live="polite">
          {screen === "visibility" && (
            <>
              <div className="preview-heading">
                <div>
                  <h2>See the answer. Find the gap.</h2>
                  <p>Track the questions your next customer might ask.</p>
                </div>
                <IconSearch size={20} aria-hidden="true" />
              </div>
              <div className="answer-table">
                <div className="answer-table-label">
                  <span>Question</span>
                  <span>Your brand</span>
                </div>
                {questions.map((item) => (
                  <div className="answer-row" key={item.question}>
                    <div>
                      <span>{item.question}</span>
                      <small>{item.provider}</small>
                    </div>
                    <span
                      className={
                        item.mentioned ? "mention-status yes" : "mention-status"
                      }
                    >
                      {item.mentioned ? (
                        <IconCheck size={14} aria-hidden="true" />
                      ) : (
                        <IconCircleDashed size={14} aria-hidden="true" />
                      )}
                      {item.mentioned ? "Mentioned" : "Missing"}
                    </span>
                  </div>
                ))}
              </div>
              <button
                type="button"
                className="preview-next"
                onClick={() => setScreen("opportunity")}
              >
                <span>
                  <IconSparkles size={18} aria-hidden="true" />
                  <span>Turn a missing mention into a useful next step</span>
                </span>
                <IconArrowRight size={18} aria-hidden="true" />
              </button>
            </>
          )}
          {screen === "opportunity" && (
            <>
              <div className="preview-heading">
                <div>
                  <h2>A useful page is missing.</h2>
                  <p>Connect the answer to something you can improve.</p>
                </div>
                <IconSparkles size={20} aria-hidden="true" />
              </div>
              <div className="opportunity-example">
                <span className="file-label">
                  <IconFileText size={17} aria-hidden="true" /> Suggested page
                </span>
                <h3>When should a team move beyond spreadsheets?</h3>
                <p>
                  Answer the question with real examples, clear tradeoffs and a
                  practical guide for your customers.
                </p>
                <div className="evidence-labels">
                  <span>Answer evidence</span>
                  <span>Website context</span>
                </div>
              </div>
              <button
                type="button"
                className="preview-next"
                onClick={() => setScreen("review")}
              >
                <span>
                  <IconGitPullRequest size={18} aria-hidden="true" />
                  <span>See how you would review the change</span>
                </span>
                <IconArrowRight size={18} aria-hidden="true" />
              </button>
            </>
          )}
          {screen === "review" && (
            <>
              <div className="preview-heading">
                <div>
                  <h2>You get the final say.</h2>
                  <p>Review the reason, the draft and the exact change.</p>
                </div>
                <IconGitPullRequest size={20} aria-hidden="true" />
              </div>
              <div className="review-example">
                <div className="review-file">
                  <IconFileText size={16} aria-hidden="true" />{" "}
                  guides/beyond-spreadsheets.md<span>Example draft</span>
                </div>
                <div className="diff-line removed">
                  − A better way to manage work
                </div>
                <div className="diff-line added">
                  + When your team outgrows spreadsheets
                </div>
                <p>
                  Explain the signs, compare the options and show how your
                  product fits.
                </p>
              </div>
              <button
                type="button"
                className="preview-next"
                onClick={() => setScreen("visibility")}
              >
                <span>
                  <IconCheck size={18} aria-hidden="true" />
                  <span>After publication, check the answers again</span>
                </span>
                <IconArrowRight size={18} aria-hidden="true" />
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
