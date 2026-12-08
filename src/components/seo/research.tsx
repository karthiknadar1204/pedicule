import type { SeoResearchRecords } from "@/lib/seo/research";
import type { SeoEvidence } from "@/lib/seo/types";
import { publicLink, seoTime } from "./format";

const basisLabels = {
  candidate_from_owned_content: "Candidate inferred from site content",
  candidate_from_public_research: "Candidate informed by public research",
  candidate_from_search_console: "Candidate informed by Search Console",
};
const intentLabels = {
  learn: "Learn",
  compare: "Compare options",
  buy: "Buy",
  use: "Use the product",
  unknown: "Intent unknown",
};

function EvidenceLinks({
  ids,
  evidence,
}: {
  ids: string[];
  evidence: SeoEvidence[];
}) {
  return (
    <div className="seo-research-sources">
      <span>Sources</span>
      {ids.map((id) => (
        <a key={id} href={`#evidence-${encodeURIComponent(id)}`}>
          {evidence.find((item) => item.id === id)?.title ?? id}
        </a>
      ))}
    </div>
  );
}

function OwnedPage({ url }: { url: string | null }) {
  const href = publicLink(url);
  return href ? (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {url}
      <span className="sr-only">, opens in a new tab</span>
    </a>
  ) : (
    <span>No page mapped yet</span>
  );
}

export function SeoResearch({
  research,
  evidence,
}: {
  research: SeoResearchRecords;
  evidence: SeoEvidence[];
}) {
  return (
    <section className="seo-panel seo-research">
      <div className="seo-section-heading">
        <div>
          <h2>Research and opportunities</h2>
          <p>
            Saved questions and search themes linked to observed sources. Market
            search volume and traffic estimates remain unknown.
          </p>
        </div>
      </div>
      {research.keywords.length > 0 && (
        <div className="seo-subsection">
          <h3>Search themes</h3>
          <div className="seo-research-list">
            {research.keywords.map((keyword) => (
              <article key={keyword.id} id={`research-${keyword.id}`}>
                <h4>{keyword.term}</h4>
                {keyword.basis && (
                  <p className="seo-help">{basisLabels[keyword.basis]}</p>
                )}
                <p>
                  {intentLabels[keyword.buyerIntent]} • {keyword.countryCode} /{" "}
                  {keyword.languageCode}
                </p>
                <p>
                  <OwnedPage url={keyword.ownedPage} />
                </p>
                <EvidenceLinks
                  ids={keyword.sourceEvidenceIds}
                  evidence={evidence}
                />
                <small>
                  Observed {seoTime(keyword.observedAt)}. Search volume unknown.
                </small>
              </article>
            ))}
          </div>
        </div>
      )}
      {research.customerQuestions.length > 0 && (
        <div className="seo-subsection">
          <h3>Customer questions</h3>
          <div className="seo-research-list">
            {research.customerQuestions.map((question) => (
              <article key={question.id} id={`research-${question.id}`}>
                <h4>{question.question}</h4>
                {question.basis && (
                  <p className="seo-help">{basisLabels[question.basis]}</p>
                )}
                <p>
                  {intentLabels[question.buyerIntent]} • {question.countryCode}{" "}
                  / {question.languageCode}
                </p>
                <p>
                  <OwnedPage url={question.ownedPage} />
                </p>
                <EvidenceLinks
                  ids={question.sourceEvidenceIds}
                  evidence={evidence}
                />
                <small>Observed {seoTime(question.observedAt)}.</small>
              </article>
            ))}
          </div>
        </div>
      )}
      {research.opportunities.length > 0 && (
        <div className="seo-subsection">
          <h3>Opportunities</h3>
          <div className="seo-research-list">
            {research.opportunities.map((opportunity) => (
              <article key={opportunity.id}>
                <h4>{opportunity.contribution}</h4>
                {opportunity.basis && (
                  <p className="seo-help">{basisLabels[opportunity.basis]}</p>
                )}
                <p>
                  {opportunity.kind.replaceAll("_", " ")} •{" "}
                  {opportunity.countryCode} / {opportunity.languageCode}
                </p>
                <p>
                  <OwnedPage url={opportunity.ownedPage} />
                </p>
                {(opportunity.customerQuestionIds.length > 0 ||
                  opportunity.keywordIds.length > 0) && (
                  <ul className="seo-bullets">
                    {opportunity.customerQuestionIds.map((id) => (
                      <li key={id}>
                        <a href={`#research-${id}`}>
                          {research.customerQuestions.find(
                            (item) => item.id === id,
                          )?.question ?? id}
                        </a>
                      </li>
                    ))}
                    {opportunity.keywordIds.map((id) => (
                      <li key={id}>
                        <a href={`#research-${id}`}>
                          {research.keywords.find((item) => item.id === id)
                            ?.term ?? id}
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
                {opportunity.competitorUrls.length > 0 && (
                  <details>
                    <summary>Observed competing pages</summary>
                    <ul className="seo-bullets">
                      {opportunity.competitorUrls.map((url) => (
                        <li key={url}>
                          <OwnedPage url={url} />
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
                <EvidenceLinks
                  ids={opportunity.sourceEvidenceIds}
                  evidence={evidence}
                />
                <small>
                  Observed {seoTime(opportunity.observedAt)}. Traffic estimate
                  unknown.
                </small>
              </article>
            ))}
          </div>
        </div>
      )}
      {!research.keywords.length &&
        !research.customerQuestions.length &&
        !research.opportunities.length && (
          <p className="seo-help">
            This review has not saved structured research records. Check its
            recommendation and evidence for the next useful step.
          </p>
        )}
      <p className="seo-footnote">
        These are research findings. Saved model answer samples measure the
        configured API prompts and do not establish how often real people ask a
        question.
      </p>
    </section>
  );
}
