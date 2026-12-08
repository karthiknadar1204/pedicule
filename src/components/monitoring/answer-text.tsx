import type { EntitySnapshot } from "@/lib/monitoring/types";
import type { ReactNode } from "react";
import { maskAnswerUrls } from "@/lib/monitoring/detection";

export function AnswerText({
  text,
  entities,
}: {
  text: string;
  entities: EntitySnapshot[];
}) {
  const terms = entities
    .flatMap((entity) =>
      [entity.name, ...entity.aliases]
        .filter(Boolean)
        .map((term) => ({ term, kind: entity.kind })),
    )
    .sort((a, b) => b.term.length - a.term.length);
  if (!terms.length) return <div className="monitor-answer-text">{text}</div>;
  const pattern = new RegExp(
    `(?<![\\p{L}\\p{N}_])(?:${terms.map(({ term }) => term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})(?![\\p{L}\\p{N}_])`,
    "giu",
  );
  const pieces: ReactNode[] = [];
  let offset = 0;
  for (const match of maskAnswerUrls(text).matchAll(pattern)) {
    const entity = terms.find(
      ({ term }) =>
        term.toLocaleLowerCase("en") === match[0].toLocaleLowerCase("en"),
    );
    pieces.push(text.slice(offset, match.index));
    pieces.push(
      <mark
        className={`monitor-highlight-${entity?.kind ?? "brand"}`}
        key={match.index}
      >
        {text.slice(match.index, match.index + match[0].length)}
      </mark>,
    );
    offset = match.index + match[0].length;
  }
  pieces.push(text.slice(offset));
  return <div className="monitor-answer-text">{pieces}</div>;
}
