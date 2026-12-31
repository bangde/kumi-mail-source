// The AI providers Kumi Mail knows. Plain data, read by the server and by the
// admin page, so no keys and no Node modules here.

export const PROVIDER_IDS = ['claude', 'openai', 'gemini', 'gemini-cloud', 'grok', 'deepseek', 'local'] as const;
export type ProviderId = (typeof PROVIDER_IDS)[number];

export const isProviderId = (value: unknown): value is ProviderId => (PROVIDER_IDS as readonly unknown[]).includes(value);

export interface ModelInfo {
  id: string;
  /** US dollars per million tokens, list price. */
  input: number;
  output: number;
  /** A price change the provider has announced; it counts from the start of that day, UTC. */
  change?: { on: string; input: number; output: number };
}

export interface ProviderInfo {
  id: ProviderId;
  name: string;
  /** Who gets the email, for the small print. */
  company: string;
  /** The same for the person who turns Janet on, in one word; empty when nothing leaves the own network. */
  sentTo: string;
  /** Suggestions; the first is the default. The page can load the provider's own list. */
  models: readonly ModelInfo[];
  /** The provider has no list to load with a key. */
  noList?: true;
  /** Where a key is made. */
  keyUrl: string;
  /** What the provider's own pages say about where it may be used. */
  rules: string;
  rulesUrl: string;
  /** Where the provider may be used, as ISO codes; '*' for anywhere. A country missing here counts as not allowed. The admin can change it. */
  countries: readonly string[];
}

/** When the prices and the country lists below were read. */
export const CATALOG_CHECKED = '2026-12-23';

// On Anthropic's, OpenAI's and Google's lists alike. Not the whole lists: the
// ones this product's clients are likely to need. Hong Kong, Macau and
// mainland China are on none of the three.
const COMMON = [
  'AE', 'AU', 'CA', 'CH', 'DE', 'ES', 'FR', 'GB', 'ID', 'IN', 'IT', 'JP', 'KH', 'KR', 'LA', 'MY', 'NL', 'NZ', 'PH', 'SG', 'TH', 'TW', 'US', 'VN',
] as const;

/**
 * Not for clients to begin with; the admin can change the list. Hong Kong: no
 * page of Google's says that Gemini on Google Cloud may be offered there, so not
 * before Google says it in writing. The EU: its AI Act (Article 50) asks for
 * marks on AI text that Janet doesn't make.
 */
export const CLOSED_TO_CLIENTS = [
  'HK',
  'AT', 'BE', 'BG', 'CY', 'CZ', 'DE', 'DK', 'EE', 'ES', 'FI', 'FR', 'GR', 'HR', 'HU', 'IE', 'IT', 'LT', 'LU', 'LV', 'MT', 'NL', 'PL', 'PT', 'RO', 'SE', 'SI', 'SK',
] as const;

export const PROVIDERS: Record<ProviderId, ProviderInfo> = {
  claude: {
    id: 'claude',
    name: 'Claude',
    company: 'Anthropic',
    sentTo: 'Anthropic',
    models: [
      { id: 'claude-opus-5-5', input: 4, output: 20 },
      { id: 'claude-opus-5-6', input: 4, output: 20 },
      { id: 'claude-sonnet-5-6', input: 2, output: 10 },
      { id: 'claude-haiku-5-5', input: 0.1, output: 0.5 },
    ],
    keyUrl: 'https://platform.claude.com/settings/keys',
    rules: 'Not offered in Hong Kong, Macau or mainland China. The rule also covers companies registered there, run from there, or majority-owned from there, wherever their staff are.',
    rulesUrl: 'https://www.anthropic.com/legal/supported-regions',
    countries: COMMON,
  },
  openai: {
    id: 'openai',
    name: 'OpenAI',
    company: 'OpenAI',
    sentTo: 'OpenAI',
    models: [
      { id: 'gpt-6.2-sol', input: 2, output: 10 },
      { id: 'gpt-6.3-astra', input: 8, output: 40 },
      { id: 'gpt-6.1-terra', input: 1, output: 5 },
      { id: 'gpt-6-luna', input: 0.1, output: 0.5 },
    ],
    keyUrl: 'https://platform.openai.com/api-keys',
    rules: 'Not offered in Hong Kong, Macau or mainland China. OpenAI can block an account that is used from there.',
    rulesUrl: 'https://developers.openai.com/api/docs/supported-countries',
    countries: [...COMMON, 'MM'],
  },
  gemini: {
    id: 'gemini',
    name: 'Gemini',
    company: 'Google',
    sentTo: 'Google',
    models: [
      { id: 'gemini-3.8-flash', input: 0.75, output: 3.75, change: { on: '2027-01-01', input: 1.5, output: 7.5 } },
      { id: 'gemini-4-hydrogen', input: 1.5, output: 7.5 },
    ],
    keyUrl: 'https://aistudio.google.com/apikey',
    rules: 'Not offered in Hong Kong, Macau or mainland China; Google points to Gemini on Google Cloud there. Use a paid key: Google uses what is sent with a free key to improve its products.',
    rulesUrl: 'https://ai.google.dev/gemini-api/docs/available-regions',
    countries: COMMON,
  },
  'gemini-cloud': {
    id: 'gemini-cloud',
    name: 'Gemini on Google Cloud',
    company: 'Google Cloud',
    sentTo: 'Google',
    noList: true,
    models: [
      { id: 'gemini-3.8-flash', input: 0.75, output: 3.75, change: { on: '2027-01-01', input: 1.5, output: 7.5 } },
      { id: 'gemini-4-hydrogen', input: 1.5, output: 7.5 },
    ],
    keyUrl: 'https://console.cloud.google.com/iam-admin/serviceaccounts',
    rules: 'Google points places without the Gemini API, such as Hong Kong, to this service, but no page of Google\'s says yes or no for Hong Kong: ask Google in writing before a client there gets it. Clients need Google\'s server sign-in; an API key is for testing. Not for people under 18.',
    rulesUrl: 'https://docs.cloud.google.com/vertex-ai/docs/general/locations',
    countries: [...COMMON, 'HK'],
  },
  grok: {
    id: 'grok',
    name: 'Grok',
    company: 'xAI',
    sentTo: 'xAI',
    models: [{ id: 'grok-4.7', input: 2, output: 6 }],
    keyUrl: 'https://console.x.ai',
    rules: 'xAI publishes no list of countries for its API. Ask xAI before you add Hong Kong.',
    rulesUrl: 'https://x.ai/legal',
    countries: COMMON,
  },
  deepseek: {
    id: 'deepseek',
    name: 'DeepSeek',
    company: 'DeepSeek (China)',
    sentTo: 'DeepSeek (China)',
    models: [
      { id: 'deepseek-flash', input: 0.3, output: 1.2 },
      { id: 'deepseek-v4-pro', input: 1.32, output: 3.96 },
    ],
    keyUrl: 'https://platform.deepseek.com/api_keys',
    rules: 'Email sent to it is handled in mainland China, under Chinese law. Ask a client before you use it for their email.',
    rulesUrl: 'https://cdn.deepseek.com/policies/en-US/deepseek-open-platform-terms-of-service.html',
    countries: [...COMMON, 'HK'],
  },
  local: {
    id: 'local',
    name: 'Local model',
    company: 'your own computer',
    sentTo: '',
    models: [],
    keyUrl: '',
    rules: 'Email stays on your own network. Works with Ollama, LM Studio, vLLM and anything else that offers the OpenAI chat API.',
    rulesUrl: '',
    countries: ['*'],
  },
};

/** A model's list price on a day: the announced one once its day has come. */
export function priceOf(model: ModelInfo, now = new Date()): { input: number; output: number } {
  const { change } = model;
  return change && now.toISOString().slice(0, 10) >= change.on ? change : model;
}

/** The list price of a request in US dollars, or null for a model without a known price. */
export function listPrice(id: ProviderId, model: string, inputTokens: number, outputTokens: number, now = new Date()): number | null {
  if (id === 'local') return 0;
  const known = PROVIDERS[id].models.find((m) => m.id === model);
  if (!known) return null;
  const price = priceOf(known, now);
  return (inputTokens * price.input + outputTokens * price.output) / 1_000_000;
}
