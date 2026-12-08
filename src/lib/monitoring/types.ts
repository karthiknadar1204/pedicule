export type Provider = "openai" | "anthropic" | "google" | "perplexity";
export type CredentialProvider = Provider | "concentrate";
export type Route = "direct" | "concentrate";

export type EngineSelection = {
  provider: Provider;
  model: string;
  webSearch: boolean;
};

export type EntitySnapshot = {
  key: string;
  kind: "brand" | "competitor";
  name: string;
  aliases: string[];
  domain: string | null;
};

export type QuestionSnapshot = {
  id: string;
  topicId: string;
  topicName: string;
  text: string;
  specificity: "general" | "mid" | "niche" | null;
  kind: "neutral" | "branded";
  targetUrl: string | null;
};

export type Source = {
  url: string;
  title: string | null;
  domain: string;
};

export type Mention = {
  entityKey: string;
  name: string;
  kind: "brand" | "competitor";
  count: number;
  firstIndex: number;
  prominence: number;
  sentiment: "positive" | "neutral" | "negative" | null;
  recommended: boolean | null;
};

export type AnswerResult = {
  text: string;
  sources: Source[];
  actualModel: string;
  grounding: "confirmed" | "unconfirmed" | "disabled";
  inputTokens: number;
  outputTokens: number;
};

export type RunEngine = EngineSelection & {
  key: string;
  route: Route;
  funding: "byok" | "trial";
  credentialId: string | null;
  instructions: string;
};

export type RunSnapshot = {
  version: 1;
  brandName: string;
  description: string;
  websiteUrl: string;
  countryCode: string;
  languageCode: string;
  replicates: number;
  questions: QuestionSnapshot[];
  entities: EntitySnapshot[];
  engines: RunEngine[];
};
