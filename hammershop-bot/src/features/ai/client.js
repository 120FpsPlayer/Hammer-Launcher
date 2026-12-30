'use strict';

/**
 * Which AI the assistant in tickets talks to (src/features/aiassistant.js) – chosen in .env:
 *
 *   AI_PROVIDER = auto (default) | groq | claude | openai
 *     auto    Claude when ANTHROPIC_API_KEY is set, else Groq when GROQ_API_KEY is set, else none (the no-AI mode:
 *             prizes are claimed with buttons, „człowiek” still calls the team)
 *     groq    free – GROQ_API_KEY from console.groq.com; a chain of free models (DEFAULT_CHAINS.groq) unless AI_MODEL
 *     claude  paid – ANTHROPIC_API_KEY, the official Anthropic SDK; model claude-opus-5-6 unless AI_MODEL (one model)
 *     openai  any OpenAI-compatible API (e.g. Gemini) – AI_BASE_URL + AI_API_KEY + AI_MODEL
 *
 *   AI_MODEL may be a comma-separated list: the free plans limit every model separately, so when one model's limit
 *   runs out the next one answers (src/features/ai/models.js, ./openai.js). Claude uses its first claude-… entry only,
 *   Groq everything else on the list.
 *
 * Both keys set: Claude answers and free Groq stands in for it (giveWay) – when the credit runs out (the monthly API
 * credit of a Claude plan is gone until the next one comes), when the key is refused, or for a minute when Claude is
 * overloaded. Claude is asked again by itself once the break is over.
 *
 * Every provider is used with the same Anthropic-shaped request and response: Claude through its SDK, Groq and the
 * OpenAI-compatible ones through the adapter in ./openai.js (plain fetch). Tests put a fake client here with setClient().
 */

require('../../env'); // .env is read before the keys are looked at
const openai = require('./openai');

const PROVIDERS = ['groq', 'claude', 'openai'];
/** Groq's free chat models, best first (names change on Groq – a model it no longer knows is skipped by itself). */
const DEFAULT_CHAINS = {
  groq: ['openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'llama-3.3-70b-versatile', 'meta-llama/llama-4-scout-17b-16e-instruct', 'qwen/qwen3-32b'],
  claude: ['claude-opus-5-6'],
};
const DEFAULT_MODELS = { groq: DEFAULT_CHAINS.groq[0], claude: DEFAULT_CHAINS.claude[0] };
const GROQ_URL = 'https://api.groq.com/openai/v1';
/** The .env key of each provider – for messages about a rejected key. */
const KEY_VARS = { groq: 'GROQ_API_KEY', claude: 'ANTHROPIC_API_KEY', openai: 'AI_API_KEY' };

const str = (name) => (process.env[name] || '').trim();

let injected = null;
let injectedProvider = 'claude';
let real = null;
let realKey = null;
let sdkModule; // undefined: not tried yet · null: the package is missing

/** The @anthropic-ai/sdk package – null when it isn't installed (npm install not run after the update). */
function sdk() {
  if (sdkModule !== undefined) return sdkModule;
  try {
    sdkModule = require('@anthropic-ai/sdk');
  } catch {
    sdkModule = null;
  }
  return sdkModule;
}

/** The Anthropic class – its static error classes (RateLimitError, …) are what the assistant catches for Claude. */
const Anthropic = () => {
  const mod = sdk();
  return mod ? mod.Anthropic ?? mod.default ?? mod : null;
};

/** Tests: a fake client (null = back to the real ones); provider: what the fake stands for. */
function setClient(fake, { provider = 'claude' } = {}) {
  injected = fake ?? null;
  injectedProvider = provider;
  rest = null;
}

const wanted = () => str('AI_PROVIDER').toLowerCase() || 'auto';

/** The provider .env asks for, before anybody stands in for it. */
function chosen() {
  if (injected) return injectedProvider;
  const want = wanted();
  if (PROVIDERS.includes(want)) return want;
  if (want !== 'auto') return null;
  if (str('ANTHROPIC_API_KEY') && (Anthropic() || !str('GROQ_API_KEY'))) return 'claude';
  if (str('GROQ_API_KEY')) return 'groq';
  return null;
}

/** Claude's break while Groq stands in: how long, by what went wrong. A failed question costs nothing, so an hour is enough. */
const REST_MS = { billing: 3_600_000, auth: 3_600_000, model: 1_800_000, busy: 60_000 };
const REST_WHY = {
  billing: 'skończył się kredyt albo limit wydatków Claude API',
  auth: 'Claude API odrzuciło klucz ANTHROPIC_API_KEY',
  model: 'Claude API nie zna modelu z AI_MODEL',
  busy: 'Claude jest chwilowo przeciążony',
};
let rest = null; // { reason, since, until, key }

/** Who stands in for Claude right now → { reason, why, since, until } | null. */
function standIn(now = Date.now()) {
  if (!rest || chosen() !== 'claude' || !str('GROQ_API_KEY')) return null;
  if (now >= rest.until || rest.key !== str('ANTHROPIC_API_KEY')) return null; // over, or a new key was saved in .env
  const { reason, since, until } = rest;
  return { reason, why: REST_WHY[reason], since, until };
}

/**
 * What is wrong with Claude itself: 'billing' (no credit left, or a spend limit reached) | 'auth' (the key) | 'model' |
 * 'busy' (overloaded, too many questions, no connection) | null (the request – another provider would not help).
 * No credit comes as a plain 400 or a 402, a spend limit as a 400 or a 429 – only the text or the code tells them.
 */
function claudeTrouble(err) {
  const A = Anthropic();
  if (!err || !A || !(err instanceof A.APIError)) return null;
  const code = err.error?.error?.details?.error_code ?? null;
  if (err.type === 'billing_error' || err.status === 402 || code === 'enforced_spend_limit_reached' || /credit balance is too low|reached your (specified )?(workspace )?API usage limits/i.test(err.message ?? '')) return 'billing';
  if (err instanceof A.AuthenticationError || err instanceof A.PermissionDeniedError) return 'auth';
  if (err instanceof A.NotFoundError) return 'model';
  if (err instanceof A.RateLimitError || err instanceof A.InternalServerError || err instanceof A.APIConnectionError) return 'busy';
  return null;
}

/** A question to Claude failed: when it is Claude's own trouble and Groq has a key, Groq takes over → true (ask again). */
function giveWay(err, now = Date.now()) {
  if (chosen() !== 'claude' || standIn(now) || !str('GROQ_API_KEY')) return false;
  const reason = claudeTrouble(err);
  if (!reason) return false;
  const again = rest?.reason === reason && now - rest.until < REST_MS[reason]; // still the same trouble – said already
  rest = { reason, since: again ? rest.since : now, until: now + REST_MS[reason], key: str('ANTHROPIC_API_KEY') };
  if (!again) console.warn(`🤖 AI: ${REST_WHY[reason]} – odpowiada darmowy Groq, a bot sam wraca do Claude, gdy ten znów działa.${reason === 'billing' ? ' Stan kredytu: platform.claude.com → Billing.' : ''}`);
  return true;
}

/** 'groq' | 'claude' | 'openai' | null (no AI). */
const provider = () => (standIn() ? 'groq' : chosen());

/**
 * Models that cannot hold a conversation – safety classifiers (Prompt Guard, Llama Guard), speech-to-text, text-to-speech,
 * embeddings. Set in AI_MODEL by mistake, they would only fail; the default chat model is used instead (said once).
 */
const NOT_CHAT = /(prompt-guard|llama-guard|safeguard|whisper|distil-whisper|\btts\b|-tts|playai|orpheus|embed|moderation|rerank)/i;
let warnedModel = null;

/** AI_MODEL's entries for this provider: Claude's own names are not Groq's, and the other way round. */
const listedFor = (p) =>
  [...new Set(str('AI_MODEL').split(',').map((m) => m.trim()).filter(Boolean))].filter((m) => (p === 'claude' ? /^claude-/i.test(m) : p === 'groq' ? !/^claude-/i.test(m) : true));

/**
 * The models to use, in order – AI_MODEL (a comma-separated list) or the provider's default chain. Models that can't
 * chat are dropped from the list (said once); when nothing is left, the default chain is used.
 */
function models() {
  const p = provider();
  const raw = str('AI_MODEL');
  const listed = listedFor(p);
  const dropped = listed.filter((m) => NOT_CHAT.test(m));
  const chat = listed.filter((m) => !NOT_CHAT.test(m));
  const fallback = DEFAULT_CHAINS[p] ?? [];
  const chain = chat.length ? chat : fallback;
  if (dropped.length && warnedModel !== raw) {
    warnedModel = raw;
    const names = dropped.map((m) => `„${m}”`).join(', ');
    console.warn(
      `🤖 Asystent AI: ${names} (AI_MODEL w .env) to ${dropped.length > 1 ? 'modele, które nie prowadzą' : 'model, który nie prowadzi'} rozmów (np. filtr bezpieczeństwa albo mowa) – ` +
        `${chat.length ? 'pomijam' : `używam domyślnego „${fallback[0] ?? '—'}”${fallback.length > 1 ? ` (i kolejnych: ${fallback.slice(1).join(', ')})` : ''}`}. ` +
        'Usuń je z AI_MODEL albo wpisz modele czatu z https://console.groq.com/docs/models.',
    );
  }
  return p === 'claude' ? chain.slice(0, 1) : chain;
}

/** Chat models of a provider's own list worth trying as a last resort (no safety filters, speech or agent systems). */
const SPARE = /(gpt-oss|llama|qwen|kimi|deepseek|mistral|gemma|glm)/i;
const MAX_SPARE = 3;

/**
 * Groq: the chain as this account really has it – Groq retires models and a project can block some. Asks Groq's model
 * list once (6 h), leaves out what the account doesn't have, and – when AI_MODEL is not set – adds up to 3 other chat
 * models the account has as spares at the end. → { models, missing, spare, checked }
 */
async function available() {
  const chain = models();
  const same = { models: chain, missing: [], spare: [], checked: false };
  if (provider() !== 'groq' || injected) return same;
  const list = await openai.catalog(GROQ_URL, str('GROQ_API_KEY'));
  if (!list) return same;
  const have = new Set(list.map((m) => m.id));
  const kept = chain.filter((m) => have.has(m));
  const missing = chain.filter((m) => !have.has(m));
  const spare = listedFor('groq').length
    ? []
    : list
        .filter((m) => SPARE.test(m.id) && !NOT_CHAT.test(m.id) && !/compound|vision|audio/i.test(m.id) && !chain.includes(m.id))
        .sort((a, b) => b.context - a.context)
        .slice(0, MAX_SPARE)
        .map((m) => m.id);
  const all = [...kept, ...spare];
  return all.length ? { models: all, missing, spare, checked: true } : same;
}

/** The first model of the chain – the one normally answering. */
const model = () => models()[0] ?? '';

/** Groq and the other OpenAI-compatible providers: small free limits – a compact prompt, fewer tools, a short history. */
const compact = () => {
  const p = provider();
  return Boolean(p) && p !== 'claude';
};

/** Why there is no AI – null when it is configured. */
function problem() {
  if (injected || standIn()) return null;
  const want = wanted();
  if (want !== 'auto' && !PROVIDERS.includes(want)) return 'bad-provider';
  const p = provider();
  if (!p) return 'no-key';
  if (p === 'groq' && !str('GROQ_API_KEY')) return 'no-groq-key';
  if (p === 'claude' && !str('ANTHROPIC_API_KEY')) return 'no-claude-key';
  if (p === 'claude' && !Anthropic()) return 'no-sdk';
  if (p === 'openai' && !(str('AI_BASE_URL') && str('AI_API_KEY') && models().length)) return 'openai-incomplete';
  return null;
}

const configured = () => !problem();

/** The client – null when not configured. Claude: one SDK client (it retries 429/5xx itself); the others: the adapter. */
function client() {
  if (injected && !standIn()) return injected;
  if (problem()) return null;
  const p = provider();
  if (p === 'claude') {
    if (!real || realKey !== str('ANTHROPIC_API_KEY')) {
      const A = Anthropic();
      realKey = str('ANTHROPIC_API_KEY');
      real = new A({ apiKey: realKey, maxRetries: 2, timeout: 120_000 }); // timeout in milliseconds
    }
    return real;
  }
  if (p === 'groq') return openai.createClient({ provider: 'groq', baseURL: GROQ_URL, apiKey: str('GROQ_API_KEY'), models: models(), resolve: () => available().then((a) => a.models) });
  return openai.createClient({ provider: 'openai', baseURL: str('AI_BASE_URL'), apiKey: str('AI_API_KEY'), models: models() });
}

/** "Groq", "Claude (Anthropic)", "zgodne z OpenAI (generativelanguage.googleapis.com)" – for /asystent status and logs. */
function label(p = provider()) {
  if (p === 'groq') return standIn() ? 'Groq (darmowy, zastępuje Claude)' : 'Groq (darmowy)';
  if (p === 'claude') return 'Claude (Anthropic)';
  if (p === 'openai') {
    let host = str('AI_BASE_URL');
    try {
      host = new URL(host).host;
    } catch {
      /* not a URL – shown as written */
    }
    return `zgodne z OpenAI${host ? ` (${host})` : ''}`;
  }
  return 'brak';
}

/**
 * How much of the ticket goes into one request (messages kept, characters per message, the form, the knowledge file's
 * matches, output tokens). The free providers count tokens per minute and per day, so they get the short version;
 * Claude reads its long prefix from the cache.
 *
 * maxTokens is a ceiling, not a target – the prompt keeps answers short. It must leave room for the hidden reasoning:
 * gpt-oss (the first free model) and Gemini 2.5 think before they answer and pay for it out of the same max_tokens, and
 * Polish costs about one token per 2–3 characters. 500 was often used up halfway through a sentence (finish_reason
 * "length"); 1500 fits low-effort reasoning plus a long answer. formChars fits a whole ticket form – it is the first
 * question now (the longest, „Zgłoś błąd”, is up to ~1,500 characters).
 */
const budget = () =>
  compact()
    ? { history: 6, messageChars: 400, formChars: 1600, knowledgeChars: 2000, maxTokens: 1500 }
    : { history: 30, messageChars: 1500, formChars: 3000, knowledgeChars: 6000, maxTokens: 8000 };

module.exports = { DEFAULT_MODELS, DEFAULT_CHAINS, KEY_VARS, GROQ_URL, NOT_CHAT, provider, model, models, available, compact, client, configured, problem, label, budget, setClient, standIn, giveWay, claudeTrouble, Anthropic };
