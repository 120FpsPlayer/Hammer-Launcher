'use strict';

// Claude with the monthly API credit of a Claude plan (the owner, 30 December: „100$ na api mi przepada co miesiac”), and
// free Groq standing in for it: no credit left, a spend limit, a refused key, an overloaded Claude – the same question is
// answered by Groq, and Claude comes back by itself. The real Anthropic SDK talks to a small server here that keeps the
// API's rules this bot could break (how many strict tools, which fields a model refuses, words of a schema it does not take).
process.env.HS_TEST_PROFILE = 'launcher';
const realFetch = global.fetch; // (the tests' setup shuts the internet – the server here is on this computer)
const { ctx, useEnv, server, groq, say, open, write, botTexts, ticketLog, limited } = require('./helpers/aiFakes');

const shut = global.fetch;
global.fetch = (url, init) => (String(url?.url ?? url).startsWith('http://127.0.0.1:') ? realFetch(url, init) : shut(url, init));

const http = require('node:http');
const test = require('node:test');
const assert = require('node:assert/strict');
const ai = require('../src/features/ai/client');
const assistant = require('../src/features/aiassistant');
const agent = require('../src/web/agent');
const panel = require('../src/web/agentpanel');

const BOTH = { ANTHROPIC_API_KEY: 'sk-ant-test', GROQ_API_KEY: 'gsk_test_key' };
const NO_CREDIT = { status: 400, error: { type: 'invalid_request_error', message: 'Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits.' } };
const OWN_LIMIT = { status: 400, error: { type: 'invalid_request_error', message: 'You have reached your specified API usage limits. You will regain access on 2027-02-01 at 00:00 UTC.' } };
const TIER_LIMIT = { status: 429, error: { type: 'rate_limit_error', message: 'You have reached your API usage limits: your organization has crossed its monthly API usage threshold.', details: { error_code: 'enforced_spend_limit_reached' } } };
const BAD_KEY = { status: 401, error: { type: 'authentication_error', message: 'invalid x-api-key' } };

/** What the real API answers with a 400 – null when the request is fine. */
function broken(body, headers) {
  const old = !/^claude-(opus|sonnet)-5-6$/.test(body.model);
  if (!headers['anthropic-version'] || !/sk-ant-test/.test(headers['x-api-key'] ?? headers.authorization ?? '')) return 'headers';
  const strict = (body.tools ?? []).filter((t) => t.strict);
  if (strict.length > (old ? 20 : 256)) return `Too many strict tools: ${strict.length}`;
  if (body.fallbacks && !/server-side-fallback-2026-07-01/.test(headers['anthropic-beta'] ?? '')) return 'fallbacks: Extra inputs are not permitted';
  if (['temperature', 'top_p', 'top_k', 'thinking'].some((k) => k in body)) return 'not supported for this model';
  if (body.tool_choice && body.tool_choice.type !== 'auto') return 'tool_choice';
  const breakpoints = (JSON.stringify([body.system, body.tools, body.messages]).match(/"cache_control"/g) ?? []).length + (body.cache_control ? 1 : 0);
  if (breakpoints > 4) return 'A maximum of 4 blocks with cache_control may be provided';
  const words = new Set(['type', 'properties', 'required', 'additionalProperties', 'description', 'enum', 'items', 'title', 'default', 'const', 'anyOf', 'allOf', '$ref', '$defs', 'format', 'pattern', 'minLength', 'maxLength']);
  const look = (s) => {
    for (const k of Object.keys(s)) if (!words.has(k)) return `schema: ${k}`;
    if (s.type === 'object' && s.additionalProperties !== false) return 'additionalProperties';
    return [...Object.values(s.properties ?? {}), ...(s.items ? [s.items] : [])].map(look).find(Boolean) ?? null;
  };
  return strict.map((t) => look(t.input_schema)).find(Boolean) ?? null;
}

const calls = [];
let script = [];
const claude = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (d) => { raw += d; });
  req.on('end', () => {
    const body = JSON.parse(raw);
    calls.push(body);
    const bad = broken(body, req.headers);
    let next = bad ? { status: 400, error: { type: 'invalid_request_error', message: bad } } : script.shift();
    if (typeof next === 'function') next = next(body);
    const status = next?.status ?? 200;
    const answer = next?.error ? { type: 'error', error: next.error } : { id: 'msg_1', type: 'message', role: 'assistant', model: body.model, stop_details: null, usage: { input_tokens: 5, output_tokens: 5 }, ...next };
    res.writeHead(status, { 'content-type': 'application/json', 'x-should-retry': 'false' }).end(JSON.stringify(answer));
  });
});
const text = (words) => ({ stop_reason: 'end_turn', content: [{ type: 'thinking', thinking: '', signature: 's' }, { type: 'text', text: words }] });
const call = (name, input) => ({ stop_reason: 'tool_use', content: [{ type: 'thinking', thinking: '', signature: 's' }, { type: 'tool_use', id: 'toolu_1', name, input }] });

test.before(async () => {
  await new Promise((done) => claude.listen(0, '127.0.0.1', done));
  process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${claude.address().port}`;
});
test.beforeEach(async () => {
  await server(BOTH); // (also a clean assistant and no break of Claude's)
  calls.length = 0;
  script = [];
  agent._reset();
  panel._reset();
  panel.setFetch(async () => new Response('{}', { status: 500 }));
});
test.after(() => {
  delete process.env.ANTHROPIC_BASE_URL;
  useEnv({});
  claude.close();
});

test('both keys: Claude answers in tickets and in Hammer AI – with requests the API takes, rules and tools from the cache', async () => {
  assert.deepEqual([ai.provider(), ai.model(), ai.label(), ai.standIn()], ['claude', 'claude-opus-5-6', 'Claude (Anthropic)', null]);
  script = [text('Czarny ekran to zwykle mody – wyślij log.')];
  const { channel } = await open('support', [['Temat', 'Gra się nie uruchamia']]);
  assert.match(botTexts(channel).at(-1), /Czarny ekran to zwykle mody/);

  script = [call('wersja_bota', {}), text('Działa najnowsza wersja.')];
  const answer = await panel.respond('Jaka wersja bota działa?');
  assert.equal(answer.text, 'Działa najnowsza wersja.');
  const [first, second] = calls.slice(-2);
  assert.ok(first.tools.length > 20, 'every tool at once – more than an older model takes');
  assert.equal(first.output_config.effort, 'medium');
  assert.ok(first.max_tokens >= 16_000, 'its thinking counts too');
  assert.deepEqual(first.system.map((b) => Boolean(b.cache_control)), [true, false]);
  assert.doesNotMatch(first.system[0].text, /Teraz jest/, 'nothing that changes stands in the cached part');
  assert.match(first.system[1].text, /^Teraz jest /);
  assert.deepEqual([second.system, second.tools], [first.system, first.tools], 'the second step only adds to the first');
  assert.deepEqual(second.messages.slice(0, first.messages.length), first.messages);
  assert.equal(second.messages[1].content[0].type, 'thinking', 'its thinking goes back unchanged');
});

test('AI_MODEL: each provider takes its own names from the list', () => {
  useEnv({ ...BOTH, AI_MODEL: 'claude-opus-5-6' });
  assert.deepEqual(ai.models(), ['claude-opus-5-6']);
  useEnv({ AI_PROVIDER: 'groq', ...BOTH, AI_MODEL: 'claude-opus-5-6' });
  assert.deepEqual(ai.models(), ai.DEFAULT_CHAINS.groq, 'a Claude name says nothing to Groq');
  useEnv({ ...BOTH, AI_MODEL: 'model-a, claude-sonnet-5-6, model-b' });
  assert.deepEqual(ai.models(), ['claude-sonnet-5-6']);
  useEnv({ AI_PROVIDER: 'groq', ...BOTH, AI_MODEL: 'model-a, claude-sonnet-5-6, model-b' });
  assert.deepEqual(ai.models(), ['model-a', 'model-b']);
});

for (const [name, trouble] of [['no credit left', NO_CREDIT], ['the owner\'s own spend limit', OWN_LIMIT], ['the monthly limit of the account', TIER_LIMIT]]) {
  test(`${name}: Groq answers the very same message, nobody is told, and Claude is asked again an hour later`, async () => {
    script = [trouble];
    const groqCalls = groq(say('Cześć z Groqa!'), say('I znowu ja.'));
    const { channel, author } = await open('support', [['Temat', 'Gra się nie uruchamia']]);
    assert.match(botTexts(channel).at(-1), /Cześć z Groqa!/);
    assert.equal(botTexts(channel).some((t) => /przerwę|chwilowy problem/.test(t)), false);
    assert.equal(assistant.status(ctx.guild).pause, null, 'no break for the tickets');
    assert.deepEqual([ai.provider(), ai.label(), ai.standIn().reason], ['groq', 'Groq (darmowy, zastępuje Claude)', 'billing']);

    await write(channel, author, 'a jak zmienić RAM?');
    assert.match(botTexts(channel).at(-1), /I znowu ja/);
    assert.equal(calls.length, 1, 'Claude is left alone meanwhile');
    assert.equal(groqCalls.length, 2);
    assert.equal(ai.standIn(Date.now() + 3_600_001), null);
  });
}

test('the new credit came: Claude answers again by itself; a new key in .env – at once', async () => {
  const at = Date.now();
  const real = Date.now;
  try {
    script = [NO_CREDIT, text('Znowu Claude.')];
    groq(say('Groq.'));
    const { channel, author } = await open('support', [['Temat', 'Gra się nie uruchamia']]);
    Date.now = () => at + 3_700_000;
    await write(channel, author, 'halo?');
    assert.match(botTexts(channel).at(-1), /Znowu Claude/);
  } finally {
    Date.now = real;
  }
  script = [NO_CREDIT];
  groq(say('Groq.'));
  ai.setClient(null);
  await panel.respond('Cześć');
  assert.equal(ai.provider(), 'groq');
  process.env.ANTHROPIC_API_KEY = 'sk-ant-new';
  assert.equal(ai.provider(), 'claude');
});

test('Claude ran a tool and then lost its credit: Groq goes on from there, the tool does not run twice', async () => {
  script = [call('moje_wygrane', {}), NO_CREDIT];
  const groqCalls = groq(say('Nie masz teraz żadnej wygranej.'));
  const { channel } = await open('support', [['Temat', 'Co wygrałem w giveawayu?']]);
  assert.match(botTexts(channel).at(-1), /Nie masz teraz żadnej wygranej/);
  assert.equal(groqCalls.length, 1);
  assert.equal(groqCalls[0].body.messages.filter((m) => m.role === 'tool').length, 1, 'the result Claude got is there');
});

test('Hammer AI: no credit, a refused key, an overloaded Claude – Groq answers; a wrong request is not hidden', async () => {
  for (const [trouble, reason, minutes] of [[NO_CREDIT, 'billing', 60], [BAD_KEY, 'auth', 60], [{ status: 529, error: { type: 'overloaded_error', message: 'Overloaded' } }, 'busy', 1]]) {
    ai.setClient(null);
    script = [trouble];
    groq(say('Tu Groq.'));
    const now = Date.now();
    assert.equal((await panel.respond('Cześć', { now })).text, 'Tu Groq.');
    assert.equal(ai.standIn().reason, reason);
    assert.ok(Math.abs(ai.standIn().until - now - minutes * 60_000) < 5000);
    assert.equal(panel.aiHealth().standIn.reason, reason, 'the inbox says why');
  }
  ai.setClient(null);
  script = [{ status: 400, error: { type: 'invalid_request_error', message: 'messages: something is wrong' } }];
  await assert.rejects(panel.respond('Cześć'), /Model AI nie odpowiedział/);
  assert.equal(ai.standIn(), null, 'Groq would not help with our own mistake');
});

test('no Groq key: an empty credit is a break that says so – not an error in every ticket', async () => {
  useEnv({ ANTHROPIC_API_KEY: 'sk-ant-test' });
  script = [NO_CREDIT];
  const { channel, author } = await open('support', [['Temat', 'Gra się nie uruchamia']]);
  assert.equal(assistant.status(ctx.guild).pause.reason, 'billing');
  assert.match(assistant.status(ctx.guild).pauseText, /skończył się kredyt albo limit wydatków Claude API/);
  await write(channel, author, 'halo?');
  assert.equal(calls.length, 1, 'no more questions without credit');
  script = [NO_CREDIT];
  await assert.rejects(panel.respond('Cześć'), /Skończył się kredyt albo limit wydatków Claude API[\s\S]*GROQ_API_KEY/);
});

test('Groq\'s own break ends with Claude\'s return', async () => {
  script = [{ status: 529, error: { type: 'overloaded_error', message: 'Overloaded' } }, text('Już jestem.')];
  groq(...Array.from({ length: 8 }, () => limited(1800)));
  const { channel, author } = await open('support', [['Temat', 'Gra się nie uruchamia']]);
  assert.equal(assistant.status(ctx.guild).pause?.reason, 'limit');
  const at = Date.now();
  const real = Date.now;
  try {
    Date.now = () => at + 61_000;
    assert.equal(assistant.status(ctx.guild).pause, null);
    await write(channel, author, 'halo?');
    assert.match(botTexts(channel).at(-1), /Już jestem/);
  } finally {
    Date.now = real;
  }
});

test('an answer whose tool call never matched its form is thrown away and asked for once more', async () => {
  const trouble = () => ticketLog().filter((t) => /Asystent AI: błąd/.test(t)).length;
  const before = trouble();
  const failed = { stop_reason: 'schema_enforcement_failed', content: [{ type: 'tool_use', id: 'toolu_x', name: 'wezwij_zespol', input: {} }] };
  script = [failed, text('Wszystko gra.')];
  const { channel } = await open('support', [['Temat', 'Gra się nie uruchamia']]);
  assert.match(botTexts(channel).at(-1), /Wszystko gra/);
  assert.equal(calls[1].messages.length, calls[0].messages.length, 'nothing of it goes back');
  script = [failed, failed];
  assert.match((await panel.respond('Cześć')).text, /zapytaj jeszcze raz/);
  script = [{ stop_reason: 'refusal', content: [] }];
  assert.match((await panel.respond('Cześć')).text, /nie chce odpowiedzieć/);
  assert.equal(trouble(), before);
});
