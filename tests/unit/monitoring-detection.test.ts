import { expect, test } from "bun:test";
import {
  detectMentions,
  isBrandedQuestion,
  isOwnedDomain,
  maskAnswerUrls,
} from "../../src/lib/monitoring/detection";
import type { EntitySnapshot } from "../../src/lib/monitoring/types";

const brand: EntitySnapshot = {
  key: "brand",
  kind: "brand",
  name: "Acme",
  aliases: ["Acme Pro"],
  domain: "acme.example",
};
test("mentions count explicit names and aliases once with Unicode boundaries", () => {
  const [result] = detectMentions(
    "Acme Pro, ACME. Macme Acmé Acme名 _Acme Acme2",
    [brand],
  );
  expect(result?.count).toBe(2);
  expect(result?.firstIndex).toBe(0);
  expect(result?.prominence).toBe(1);
});
test("long aliases do not hide a different tracked entity", () => {
  const competitor: EntitySnapshot = {
    key: "rival",
    kind: "competitor",
    name: "Acme Pro",
    aliases: [],
    domain: null,
  };
  expect(
    detectMentions("Use Acme Pro.", [brand, competitor]).map((m) => [
      m.entityKey,
      m.count,
    ]),
  ).toEqual([
    ["brand", 1],
    ["rival", 1],
  ]);
});
test("citation URLs and URL-like labels do not become lexical mentions", () => {
  const answer =
    "[acme.com](https://acme.com) https://acme.example/about [Acme](https://acme.example) and Acme.";
  const [result] = detectMentions(answer, [brand]);
  expect(result?.count).toBe(2);
  expect(result?.firstIndex).toBe(answer.indexOf("Acme]"));
  expect(maskAnswerUrls(answer).length).toBe(answer.length);
  expect(
    detectMentions("https://acme.example", [
      { ...brand, name: "Example", aliases: [] },
    ]),
  ).toEqual([]);
});
test("regex punctuation is literal and domains never supply hidden aliases", () => {
  expect(
    detectMentions("C++ and C+ and acme.example", [
      { ...brand, name: "C++", aliases: [] },
    ])[0]?.count,
  ).toBe(1);
  expect(
    detectMentions("acme.example", [
      { ...brand, name: "Different", aliases: [] },
    ]),
  ).toEqual([]);
});
test("owned citation domains include subdomains and exclude lookalikes", () => {
  expect(isOwnedDomain("docs.acme.example", "www.acme.example")).toBe(true);
  expect(isOwnedDomain("acme.example.evil.test", "acme.example")).toBe(false);
  expect(isOwnedDomain("notacme.example", "acme.example")).toBe(false);
});
test("branded questions include explicit names, link labels and owned domains", () => {
  for (const text of [
    "Is Acme worth buying?",
    "Is Acme Pro worth buying?",
    "Is [Acme Pro](https://reviews.example) worth buying?",
    "Is https://acme.example worth buying?",
    "Is https://docs.acme.example/plans worth buying?",
    "Is acme.example worth buying?",
    "Is www.acme.example worth buying?",
    "Is [our site](https://acme.example) worth buying?",
    "Is ACME.EXAMPLE. worth buying?",
  ])
    expect(isBrandedQuestion(text, brand)).toBe(true);
  expect(
    detectMentions("Is https://acme.example worth buying?", [brand]),
  ).toEqual([]);
});
test("question domains do not match lookalikes or names embedded in unrelated URLs", () => {
  for (const text of [
    "Which team tools are useful?",
    "Is notacme.example worth buying?",
    "Is acme.example.evil.test worth buying?",
    "Is acme.example-test worth buying?",
    "Is https://reviews.example/acme.example worth buying?",
    "Is https://acme.example@evil.test worth buying?",
    "Is [acme.example.evil.test](https://reviews.example) worth buying?",
  ])
    expect(isBrandedQuestion(text, brand)).toBe(false);
});
