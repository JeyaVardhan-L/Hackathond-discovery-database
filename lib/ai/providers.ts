/**
 * Free-tier AI providers. Each one is enabled just by setting its key in the
 * environment (several keys may be comma-separated; each key gets its own
 * quota). Model names and limits can be overridden with env vars, because
 * free plans change often.
 */
export type ProviderId =
  | "gemini"
  | "groq"
  | "cerebras"
  | "mistral"
  | "openrouter"
  | "github"
  | "cloudflare"
  | "nvidia";

export interface ProviderDef {
  id: ProviderId;
  label: string;
  /** "gemini" uses Google's SDK; "openai" means an OpenAI-compatible API. */
  kind: "gemini" | "openai";
  baseUrl?: string;
  keys: string[];
  textModel?: string;
  /** Unset = this provider is not used for screenshots. */
  visionModel?: string;
  /** Requests per day per key (conservative defaults; override with <ID>_DAILY_LIMIT). */
  dailyLimit: number;
  signupUrl: string;
  /** Some APIs reject response_format; we then retry without it. */
  supportsJsonMode: boolean;
}

const env = (name: string) => process.env[name]?.trim() || undefined;

const PLACEHOLDER = /^(your_|<|xxx|changeme)/i;
const keysFrom = (...names: string[]): string[] => {
  for (const n of names) {
    const raw = env(n);
    if (raw) {
      return raw
        .split(",")
        .map((k) => k.trim())
        .filter((k) => k && !PLACEHOLDER.test(k));
    }
  }
  return [];
};

/** Base URL, overridable with <ID>_BASE_URL (useful for proxies and tests). */
const base = (id: string, fallback: string | undefined) => env(`${id.toUpperCase()}_BASE_URL`) ?? fallback;

const limit = (id: string, fallback: number) => {
  const v = Number(env(`${id.toUpperCase()}_DAILY_LIMIT`));
  return Number.isFinite(v) && v > 0 ? v : fallback;
};

export function getProviders(): ProviderDef[] {
  const cfAccount = env("CLOUDFLARE_ACCOUNT_ID");
  return [
    {
      id: "gemini",
      label: "Google Gemini (AI Studio)",
      kind: "gemini",
      keys: keysFrom("GEMINI_API_KEYS", "GEMINI_API_KEY"),
      textModel: env("GEMINI_TEXT_MODEL") ?? env("GEMINI_MODEL") ?? "gemini-flash-lite-latest",
      visionModel: env("GEMINI_MODEL") ?? "gemini-flash-latest",
      dailyLimit: limit("gemini", 200),
      signupUrl: "https://aistudio.google.com/apikey",
      supportsJsonMode: true,
    },
    {
      id: "groq",
      label: "Groq",
      kind: "openai",
      baseUrl: base("groq", "https://api.groq.com/openai/v1"),
      keys: keysFrom("GROQ_API_KEYS", "GROQ_API_KEY"),
      textModel: env("GROQ_MODEL") ?? "openai/gpt-oss-120b",
      visionModel: env("GROQ_VISION_MODEL"),
      dailyLimit: limit("groq", 900),
      signupUrl: "https://console.groq.com/keys",
      supportsJsonMode: true,
    },
    {
      id: "cerebras",
      label: "Cerebras",
      kind: "openai",
      baseUrl: base("cerebras", "https://api.cerebras.ai/v1"),
      keys: keysFrom("CEREBRAS_API_KEYS", "CEREBRAS_API_KEY"),
      textModel: env("CEREBRAS_MODEL") ?? "gpt-oss-120b",
      dailyLimit: limit("cerebras", 900),
      signupUrl: "https://cloud.cerebras.ai",
      supportsJsonMode: true,
    },
    {
      id: "mistral",
      label: "Mistral (free Experiment plan)",
      kind: "openai",
      baseUrl: base("mistral", "https://api.mistral.ai/v1"),
      keys: keysFrom("MISTRAL_API_KEYS", "MISTRAL_API_KEY"),
      textModel: env("MISTRAL_MODEL") ?? "mistral-small-latest",
      visionModel: env("MISTRAL_VISION_MODEL") ?? "mistral-small-latest",
      dailyLimit: limit("mistral", 500),
      signupUrl: "https://console.mistral.ai/api-keys",
      supportsJsonMode: true,
    },
    {
      id: "openrouter",
      label: "OpenRouter (:free models)",
      kind: "openai",
      baseUrl: base("openrouter", "https://openrouter.ai/api/v1"),
      keys: keysFrom("OPENROUTER_API_KEYS", "OPENROUTER_API_KEY"),
      textModel: env("OPENROUTER_MODEL") ?? "openrouter/free",
      visionModel: env("OPENROUTER_VISION_MODEL") ?? "openrouter/free",
      dailyLimit: limit("openrouter", 45),
      signupUrl: "https://openrouter.ai/keys",
      supportsJsonMode: false,
    },
    {
      id: "github",
      label: "GitHub Models",
      kind: "openai",
      baseUrl: base("github", "https://models.github.ai/inference"),
      keys: keysFrom("GITHUB_MODELS_TOKENS", "GITHUB_MODELS_TOKEN"),
      textModel: env("GITHUB_MODELS_MODEL") ?? "openai/gpt-4.1-mini",
      visionModel: env("GITHUB_MODELS_MODEL") ?? "openai/gpt-4.1-mini",
      dailyLimit: limit("github", 50),
      signupUrl: "https://github.com/settings/tokens (fine-grained token with models:read)",
      supportsJsonMode: true,
    },
    {
      id: "cloudflare",
      label: "Cloudflare Workers AI",
      kind: "openai",
      baseUrl: cfAccount ? `https://api.cloudflare.com/client/v4/accounts/${cfAccount}/ai/v1` : undefined,
      keys: cfAccount ? keysFrom("CLOUDFLARE_API_TOKENS", "CLOUDFLARE_API_TOKEN") : [],
      textModel: env("CLOUDFLARE_MODEL") ?? "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
      dailyLimit: limit("cloudflare", 100),
      signupUrl: "https://dash.cloudflare.com/profile/api-tokens",
      supportsJsonMode: false,
    },
    {
      id: "nvidia",
      label: "NVIDIA NIM",
      kind: "openai",
      baseUrl: base("nvidia", "https://integrate.api.nvidia.com/v1"),
      keys: keysFrom("NVIDIA_API_KEYS", "NVIDIA_API_KEY"),
      textModel: env("NVIDIA_TEXT_MODEL") ?? env("NVIDIA_MODEL") ?? "nvidia/nemotron-3.5-super-vl-120b-a12b",
      visionModel: env("NVIDIA_MODEL") ?? "nvidia/nemotron-3.5-super-vl-120b-a12b",
      dailyLimit: limit("nvidia", 500),
      signupUrl: "https://build.nvidia.com",
      supportsJsonMode: false,
    },
  ];
}

const DEFAULT_TEXT_ORDER: ProviderId[] = [
  "groq",
  "cerebras",
  "gemini",
  "mistral",
  "openrouter",
  "github",
  "cloudflare",
  "nvidia",
];
const DEFAULT_VISION_ORDER: ProviderId[] = ["gemini", "nvidia", "mistral", "openrouter", "github", "groq"];

function parseOrder(raw: string | undefined, fallback: ProviderId[]): ProviderId[] {
  if (!raw) return fallback;
  const ids = raw.split(",").map((s) => s.trim().toLowerCase()) as ProviderId[];
  // Anything not listed still runs afterwards, in default order.
  return [...ids, ...fallback.filter((id) => !ids.includes(id))];
}

/** Configured providers able to do `task`, in waterfall order. */
export function providersFor(task: "text" | "vision"): ProviderDef[] {
  const all = getProviders().filter((p) => p.keys.length > 0 && (p.kind === "gemini" || p.baseUrl));
  let order = parseOrder(
    task === "text" ? env("AI_TEXT_ORDER") : env("AI_VISION_ORDER"),
    task === "text" ? DEFAULT_TEXT_ORDER : DEFAULT_VISION_ORDER
  );
  // Legacy AI_PROVIDER=gemini|nvidia still means "try this one first".
  const legacy = env("AI_PROVIDER")?.toLowerCase() as ProviderId | undefined;
  if (legacy && order.includes(legacy)) order = [legacy, ...order.filter((id) => id !== legacy)];

  return order
    .map((id) => all.find((p) => p.id === id))
    .filter((p): p is ProviderDef => Boolean(p))
    .filter((p) => (task === "vision" ? Boolean(p.visionModel) : Boolean(p.textModel)));
}
