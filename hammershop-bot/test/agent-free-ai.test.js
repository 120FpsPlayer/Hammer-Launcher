'use strict';

// Hammer AI on the free providers (Groq): a request carries the reading tools, the tools the question names and
// wiecej_narzedzi – not all 27 with their descriptions (~9 k tokens, over most free per-minute limits: „nie działa taki
// 75% czasu”, 18 December). The model adds any other tool by name; a call Groq refused for a tool not on the list is
// asked again with it. Claude still gets everything. How the answers go is counted for the inbox (kinds only).
process.env.HS_TEST_PROFILE = 'launcher';
require('./helpers/setup');

const test = require('node:test');
const assert = require('node:assert/strict');
const agent = require('../src/web/agent');
const panel = require('../src/web/agentpanel');
const ai = require('../src/features/ai/client');

const fake = (replies, asked) => ({
  beta: {
    messages: {
      create: async (params) => {
        asked.push(structuredClone(params));
        const next = replies.shift();
        if (next instanceof Error) throw next;
        return { model: 'fake', usage: {}, ...next };
      },
    },
  },
});
const names = (params) => params.tools.map((t) => t.name);
const end = (text) => ({ stop_reason: 'end_turn', content: [{ type: 'text', text }] });

test.beforeEach(() => {
  agent._reset();
  panel._reset();
  panel.setFetch(async () => new Response('{}', { status: 500 }));
});
test.after(() => ai.setClient(null));

test('Groq: a plain question carries the reading tools and wiecej_narzedzi – a third of the old request', async () => {
  const asked = [];
  ai.setClient(fake([end('Wszystko działa.')], asked), { provider: 'groq' });
  const answer = await panel.respond('Cześć, co słychać?');
  assert.equal(answer.text, 'Wszystko działa.');
  assert.deepEqual(names(asked[0]), ['stan_projektu', 'zgloszenia_graczy', 'zadania_claude_code', 'stan_panelu', 'wersja_bota', 'przygotuj_zadanie', 'dzial_panelu', 'wiecej_narzedzi']);
  assert.match(asked[0].system[0].text, /wywołaj wiecej_narzedzi/);
  const more = asked[0].tools.at(-1);
  assert.match(more.description, /kod_rabatowy/, 'the model sees what it can add');
  assert.ok(JSON.stringify(asked[0].tools).length < JSON.stringify(panel.TOOLS).length / 3, 'far smaller than every tool at once');
});

test('Groq: the owner\'s words bring their cards – młotki, a creator code, a giveaway, a deploy', async () => {
  const extra = (q) => [...panel.toolNamesFor(q)].filter((n) => !panel.CORE_TOOLS.includes(n)).sort();
  assert.deepEqual(extra('Daj 500 młotków graczowi Nick'), ['daj_mlotki']);
  assert.deepEqual(extra('zrób kod twórcy dla Kuby 10%'), ['kod_rabatowy']);
  assert.deepEqual(extra('ZRÓB KOD NA HAMMER+ na 30 dni'), ['kod_hammer_plus', 'plan_hammer_plus']);
  assert.deepEqual(extra('wygeneruj jakiś kod'), ['kod_hammer_plus', 'kod_prezent', 'kod_rabatowy', 'przedmiot_na_kod']);
  assert.deepEqual(extra('zrób giveaway'), ['giveaway_discord']);
  assert.deepEqual(extra('wdróż bota'), ['akcja_bota', 'ci_github']);
  assert.deepEqual(extra('ustaw świąteczny motyw'), ['motyw_sezonowy']);
  assert.deepEqual(extra('wyślij powiadomienia na pv'), ['panel_powiadomien', 'powiadomienia_na_priv']);
  assert.deepEqual(extra('ile osób pobrało launcher?'), []);
  // the question before counts too („a teraz dla Ani” after a młotki question)
  agent.chatPush([{ role: 'owner', text: 'Daj 500 młotków graczowi Nick' }, { role: 'ai', text: 'Gotowe – kliknij „Zrób to”.' }]);
  const asked = [];
  ai.setClient(fake([end('Dobrze.')], asked), { provider: 'groq' });
  await panel.respond('A teraz 200 dla Ani');
  assert.ok(names(asked[0]).includes('daj_mlotki'));
});

test('Groq: wiecej_narzedzi adds a tool for the next step, the tool runs, an unknown name is said', async () => {
  const asked = [];
  ai.setClient(
    fake(
      [
        { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'm1', name: 'wiecej_narzedzi', input: { nazwy: ['wersje_minecrafta', 'nie_ma_takiego'] } }] },
        { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'w1', name: 'wersje_minecrafta', input: {} }] },
        end('Najnowsza wersja: 26.4.1.'),
      ],
      asked,
    ),
    { provider: 'groq' },
  );
  const answer = await panel.respond('Cześć');
  assert.equal(answer.text, 'Najnowsza wersja: 26.4.1.');
  assert.ok(!names(asked[0]).includes('wersje_minecrafta'));
  const said = asked[1].messages.at(-1).content[0].content;
  assert.match(said, /Dodane: wersje_minecrafta/);
  assert.match(said, /Nie ma takich narzędzi: nie_ma_takiego/);
  assert.ok(names(asked[1]).includes('wersje_minecrafta'), 'on the list from the next step');
  assert.doesNotMatch(asked[1].tools.at(-1).description, /wersje_minecrafta/, 'no longer offered to add');
  assert.equal(asked[2].messages.at(-1).content[0].tool_use_id, 'w1', 'the added tool ran');
});

test('Groq refused a call to a tool that was not on the list: added and asked again', async () => {
  const asked = [];
  const refused = Object.assign(new Error("tool call validation failed: attempted to call tool 'daj_mlotki' which was not in request.tools"), { kind: 'tool-failed', status: 400, code: 'tool_use_failed' });
  const refusedQuoted = Object.assign(new Error('tool call validation failed: attempted to call tool "kod_prezent" which was not request.tools'), { kind: 'tool-failed', status: 400, code: 'tool_use_failed' });
  ai.setClient(fake([refused, refusedQuoted, end('Przygotowałem.')], asked), { provider: 'groq' });
  const answer = await panel.respond('Hej');
  assert.equal(answer.text, 'Przygotowałem.');
  assert.ok(!names(asked[0]).includes('daj_mlotki'));
  assert.ok(names(asked[1]).includes('daj_mlotki'));
  assert.ok(names(asked[2]).includes('kod_prezent'), 'the other wording of the refusal too');
  // a third refusal in one answer is not retried (no loop)
  const loop = [];
  ai.setClient(fake([refused, refusedQuoted, Object.assign(new Error("attempted to call tool 'giveaway_discord' which was not in request.tools"), { kind: 'tool-failed', status: 400 })], loop), { provider: 'groq' });
  await assert.rejects(panel.respond('Hej'), (err) => err.status === 502);
  assert.equal(loop.length, 3);
});

test('Claude (paid) still gets every tool at once and no wiecej_narzedzi', async () => {
  const asked = [];
  ai.setClient(fake([end('Ok.')], asked), { provider: 'claude' });
  await panel.respond('Cześć');
  assert.ok(names(asked[0]).length >= panel.TOOLS.length - 2, 'every tool (the premiere ones only before the premiere)');
  for (const n of ['kod_rabatowy', 'giveaway_discord', 'daj_mlotki', 'motyw_sezonowy', 'wersje_minecrafta']) assert.ok(names(asked[0]).includes(n), n);
  assert.ok(!names(asked[0]).includes('wiecej_narzedzi'));
  assert.doesNotMatch(asked[0].system[0].text, /wiecej_narzedzi/);
});

test('Groq: a long earlier answer goes in shortened; Claude gets it whole', async () => {
  const long = 'x'.repeat(3000);
  agent.chatPush([{ role: 'owner', text: 'Raport' }, { role: 'ai', text: long }]);
  const asked = [];
  ai.setClient(fake([end('a'), end('b')], asked), { provider: 'groq' });
  await panel.respond('Dalej');
  assert.equal(asked[0].messages[1].content.length, 1201);
  ai.setClient(fake([end('c')], asked), { provider: 'claude' });
  await panel.respond('Dalej');
  assert.ok(asked.at(-1).messages.some((m) => m.content === long));
});

test('how the answers go is counted for Claude Code\'s inbox – kinds and codes only, never a text', async () => {
  const before = panel.aiHealth();
  const asked = [];
  ai.setClient(fake([end('Ok.'), Object.assign(new Error('limit: secret details'), { kind: 'rate-limit', status: 429, code: 'all_models_limited' })], asked), { provider: 'groq' });
  await panel.respond('Raz');
  await assert.rejects(panel.respond('Dwa'), (err) => err.status === 503 && /darmowy limit/.test(err.message));
  const health = panel.aiHealth();
  assert.equal(health.answers.ok, before.answers.ok + 1);
  assert.equal(health.answers.failed, before.answers.failed + 1);
  assert.deepEqual({ ...health.errors[0], at: 0 }, { at: 0, kind: 'rate-limit', status: 429, code: 'all_models_limited' });
  assert.equal(health.compact, true);
  const box = agent.inbox(0);
  assert.deepEqual(box.ai.answers, health.answers);
  assert.doesNotMatch(JSON.stringify(box.ai), /secret|Dwa/);
});
