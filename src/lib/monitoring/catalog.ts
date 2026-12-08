import type { CredentialProvider, EngineSelection, Provider } from "./types";

export const PROVIDERS: Provider[] = [
  "openai",
  "anthropic",
  "google",
  "perplexity",
];
export const CREDENTIAL_PROVIDERS: CredentialProvider[] = [
  ...PROVIDERS,
  "concentrate",
];

export const PROVIDER_CATALOG = [
  {
    id: "openai",
    name: "OpenAI",
    surface: "OpenAI model API",
    defaultModel: "gpt-4o",
    models: [
      { id: "gpt-4o", name: "GPT-4o" },
      { id: "gpt-4o-mini", name: "GPT-4o mini" },
      { id: "gpt-6.2-sol", name: "GPT-6.2 Sol" },
    ],
  },
  {
    id: "anthropic",
    name: "Anthropic",
    surface: "Claude model API",
    defaultModel: "claude-sonnet-4-6",
    models: [
      { id: "claude-sonnet-4-6", name: "Claude Sonnet 4.6" },
      { id: "claude-haiku-4-5-20251001", name: "Claude Haiku 4.5" },
    ],
  },
  {
    id: "google",
    name: "Google",
    surface: "Gemini Search model API",
    defaultModel: "gemini-3.8-flash",
    models: [{ id: "gemini-3.8-flash", name: "Gemini 3.8 Flash" }],
  },
  {
    id: "perplexity",
    name: "Perplexity",
    surface: "Perplexity Agent API with web search",
    defaultModel: "openai/gpt-6-luna",
    models: [
      { id: "openai/gpt-6-luna", name: "GPT-6 Luna via Perplexity Search" },
    ],
  },
] satisfies {
  id: Provider;
  name: string;
  surface: string;
  defaultModel: string;
  models: { id: string; name: string }[];
}[];

export const DEFAULT_ENGINES: EngineSelection[] = [
  { provider: "openai", model: "gpt-4o", webSearch: true },
];

export function isProvider(value: string): value is Provider {
  return PROVIDERS.some((provider) => provider === value);
}

export function isCredentialProvider(
  value: string,
): value is CredentialProvider {
  return CREDENTIAL_PROVIDERS.some((provider) => provider === value);
}

export function isSupportedEngine(engine: EngineSelection) {
  return (
    PROVIDER_CATALOG.some(
      (provider) =>
        provider.id === engine.provider &&
        provider.models.some((model) => model.id === engine.model),
    ) &&
    (engine.provider !== "perplexity" || engine.webSearch)
  );
}
