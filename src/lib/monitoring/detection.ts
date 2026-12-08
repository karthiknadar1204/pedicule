import type { EntitySnapshot, Mention } from "./types";

function mask(value: string) {
  return " ".repeat(value.length);
}

export function maskAnswerUrls(text: string) {
  return text
    .replace(
      /\[([^\]]+)\]\((?:[^)\\]|\\.)*\)/g,
      (link: string, label: string) =>
        /^(?:https?:\/\/|www\.)?[^\s/]+\.[a-z]{2,}(?:[/?#].*)?$/i.test(label)
          ? mask(link)
          : link,
    )
    .replace(/\]\((?:[^)\\]|\\.)*\)/g, (target) => mask(target))
    .replace(/(?:https?:\/\/|www\.)[^\s<>\])]+/giu, (url) => mask(url));
}

function escapeRegex(term: string) {
  return term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function detectMentions(
  text: string,
  entities: EntitySnapshot[],
): Mention[] {
  const masked = maskAnswerUrls(text);
  return entities.flatMap((entity) => {
    const terms = [
      ...new Set(
        [entity.name, ...entity.aliases]
          .map((term) => term.trim())
          .filter(Boolean),
      ),
    ].sort((a, b) => b.length - a.length);
    if (!terms.length) return [];
    const pattern = new RegExp(
      `(?<![\\p{L}\\p{N}_])(?:${terms.map(escapeRegex).join("|")})(?![\\p{L}\\p{N}_])`,
      "giu",
    );
    const matches = [...masked.matchAll(pattern)];
    const first = matches[0];
    return first
      ? [
          {
            entityKey: entity.key,
            name: entity.name,
            kind: entity.kind,
            count: matches.length,
            firstIndex: first.index,
            prominence: text.length ? 1 - first.index / text.length : 0,
            sentiment: null,
            recommended: null,
          },
        ]
      : [];
  });
}

export function isBrandedQuestion(text: string, brand: EntitySnapshot) {
  let branded = false;
  const prose = text.replace(
    /(?:https?:\/\/|www\.)[^\s<>\])]+|(?<![\p{L}\p{N}_.-])(?:[\p{L}\p{N}_-]+\.)+[\p{L}\p{N}_-]+(?::\d+)?(?:[/?#][^\s<>\])]+)?/giu,
    (candidate) => {
      const value = candidate.replace(/[.,;:!?]+$/, "");
      if (
        [brand.name, ...brand.aliases].some(
          (term) => term.trim().toLowerCase() === value.toLowerCase(),
        )
      )
        branded = true;
      if (brand.domain) {
        const url = /^https?:\/\//i.test(value) ? value : `https://${value}`;
        if (
          URL.canParse(url) &&
          isOwnedDomain(new URL(url).hostname, brand.domain)
        )
          branded = true;
      }
      return mask(candidate);
    },
  );
  return branded || detectMentions(prose, [brand]).length > 0;
}

export function isOwnedDomain(sourceDomain: string, ownedDomain: string) {
  const source = sourceDomain.toLowerCase().replace(/\.$/, "");
  const owned = ownedDomain
    .toLowerCase()
    .replace(/^www\./, "")
    .replace(/\.$/, "");
  return source === owned || source.endsWith(`.${owned}`);
}
