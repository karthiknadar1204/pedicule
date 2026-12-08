import type { Metadata } from "next";
import Link from "next/link";
import {
  IconArrowRight,
  IconBrandGithub,
  IconCheck,
  IconChartLine,
  IconGitPullRequest,
  IconMessageSearch,
  IconPlus,
  IconSearch,
  IconSparkles,
} from "@tabler/icons-react";
import { SiteHeader } from "@/components/site/header";
import { SiteFooter } from "@/components/site/footer";
import { ProductPreview } from "@/components/site/product-preview";

export const metadata: Metadata = {
  title: { absolute: "Pedicule | AI visibility, with a next step" },
};

const steps = [
  {
    icon: IconMessageSearch,
    title: "Ask the right questions",
    text: "Choose the questions that matter to your customers, then check how model APIs answer them.",
  },
  {
    icon: IconSearch,
    title: "Find a useful next step",
    text: "Review saved answers, brand mentions, competitors and cited sources across your runs.",
  },
  {
    icon: IconGitPullRequest,
    title: "Build toward the next step",
    text: "Inspect your website and code, review the evidence, and approve a checked draft before a GitHub pull request.",
  },
];

const faqs = [
  {
    question: "What is Pedicule?",
    answer:
      "Pedicule checks how model APIs answer your chosen questions and saves the answers, mentions and citations in a private workspace. Search Console reporting shows Google clicks, impressions, queries and pages. The SEO workflow collects website evidence and prepares changes for your review.",
  },
  {
    question: "What can I use in this preview?",
    answer:
      "Sign in with Google to create a private workspace, save questions, add provider keys or use the included allowance, run API visibility checks and review answer evidence and run history. Connect Search Console to sync search performance and compare reporting periods. Connect GitHub during setup to inspect code and prepare reviewable SEO changes. Google Analytics reporting can be added later. The landing page preview is illustrative.",
  },
  {
    question: "Does this read real users’ ChatGPT conversations?",
    answer:
      "No. Monitoring sends your chosen questions to model APIs and records the answers. Those checks describe what happened in those particular runs. They do not measure private chats or actual Google AI Overviews.",
  },
  {
    question: "Will signing in give access to my Analytics or GitHub?",
    answer:
      "Google sign-in uses your basic profile and email to create your account. Search Console, Analytics and GitHub each require a separate connection and resource selection.",
  },
  {
    question: "Will the agent publish changes automatically?",
    answer:
      "You confirm product facts and review the exact draft and checks. Your approval allows a draft GitHub pull request. You control merging and deployment; the app can then verify the live pages.",
  },
];

export default function Home() {
  return (
    <>
      <a href="#main-content" className="skip-link">
        Skip to content
      </a>
      <SiteHeader />
      <main id="main-content">
        <section className="hero page-width">
          <h1>
            Know where AI finds you.
            <br />
            Know what to do next.
          </h1>
          <p className="hero-description">
            See how model APIs answer your questions.
            <br className="desktop-break" /> Save the answers, citations and
            history in your private workspace.
          </p>
          <div className="hero-actions">
            <Link href="/login" className="site-button">
              Create your workspace{" "}
              <IconArrowRight size={18} aria-hidden="true" />
            </Link>
            <a href="#how-it-works" className="text-button">
              See how it works
            </a>
          </div>
          <p className="hero-note">
            <span className="small-dot" /> API visibility checks are ready.
            Start with Google sign-in.
          </p>
          <ProductPreview />
        </section>
        <section id="how-it-works" className="how-section page-width">
          <div className="section-intro">
            <h2>An answer is a starting point.</h2>
            <p>
              The useful part is knowing which question matters, what is missing
              and what to improve.
            </p>
          </div>
          <div className="steps-grid">
            {steps.map((step, index) => (
              <article key={step.title} className="workflow-step">
                <div className="step-top">
                  <step.icon size={24} stroke={1.6} aria-hidden="true" />
                  <span>0{index + 1}</span>
                </div>
                <h3>{step.title}</h3>
                <p>{step.text}</p>
              </article>
            ))}
          </div>
        </section>
        <section id="workflow" className="workflow-section">
          <div className="page-width workflow-split">
            <div className="workflow-copy">
              <h2>
                A shorter path
                <br />
                from insight to action.
              </h2>
              <p>
                Collect your website evidence, review connected search data, and
                choose a useful next step. Supported changes become checked
                drafts for your approval.
              </p>
              <ul>
                <li>
                  <IconCheck size={18} aria-hidden="true" /> Review saved
                  answers and cited sources today.
                </li>
                <li>
                  <IconCheck size={18} aria-hidden="true" /> Compare Google
                  Search performance over time.
                </li>
                <li>
                  <IconCheck size={18} aria-hidden="true" /> Then review a
                  proposal before any website change.
                </li>
              </ul>
              <Link href="/login" className="text-button">
                Start with your workspace{" "}
                <IconArrowRight size={18} aria-hidden="true" />
              </Link>
            </div>
            <div
              className="workflow-map"
              aria-label="Manual workflow: collected evidence and connected Google data inform a proposal, owner review, and live verification"
            >
              <div className="map-inputs">
                <div>
                  <IconMessageSearch size={21} aria-hidden="true" />
                  <span>AI answer checks</span>
                </div>
                <IconPlus size={16} aria-hidden="true" />
                <div>
                  <IconChartLine size={21} aria-hidden="true" />
                  <span>Search Console reporting</span>
                </div>
              </div>
              <div className="map-connector" />
              <div className="map-agent">
                <div className="agent-symbol">
                  <IconSparkles size={25} aria-hidden="true" />
                </div>
                <div>
                  <strong>An evidence-backed proposal</strong>
                  <span>Evidence, draft and a clear reason.</span>
                </div>
              </div>
              <div className="map-connector" />
              <div className="map-review">
                <IconBrandGithub size={23} aria-hidden="true" />
                <span>A reviewed GitHub draft</span>
                <span className="review-tag">Your approval</span>
              </div>
              <p className="map-followup">
                <IconChartLine size={16} aria-hidden="true" /> Check the
                results. Choose the next step.
              </p>
            </div>
          </div>
        </section>
        <section id="questions" className="faq-section page-width">
          <div>
            <h2>A few good questions.</h2>
            <p>
              Here is what this preview does, and where the product is headed.
            </p>
          </div>
          <div className="faq-list">
            {faqs.map((faq) => (
              <details key={faq.question}>
                <summary>
                  {faq.question}
                  <IconPlus size={19} aria-hidden="true" />
                </summary>
                <p>{faq.answer}</p>
              </details>
            ))}
          </div>
        </section>
        <section className="closing-section page-width">
          <div className="closing-content">
            <h2>
              Start with your workspace.
              <br />
              Build from there.
            </h2>
            <p>A clearer view of your brand in AI search starts here.</p>
            <Link href="/login" className="site-button">
              Get started with Google{" "}
              <IconArrowRight size={18} aria-hidden="true" />
            </Link>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
