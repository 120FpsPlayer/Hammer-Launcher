'use strict';

// Groq retires models and a project can block some: the bot asks Groq's model list once, leaves out what the account
// doesn't have (no warning per model), adds a few other chat models the account has as spares – and answers with them.
require('./helpers/setup');

const test = require('node:test');
const assert = require('node:assert/strict');
const ai = require('../src/features/ai/client');
const openai = require('../src/features/ai/openai');
const models = require('../src/features/ai/models');

const LIST = ['openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'moonshotai/kimi-k2-instruct-0905', 'llama-3.1-8b-instant', 'meta-llama/llama-guard-4-12b', 'whisper-large-v3', 'groq/compound', 'allam-2-7b'];

test('the chain as the Groq account really has it: missing models left out silently, spares from the account, answered by a model it has', async () => {
  Object.assign(process.env, { AI_PROVIDER: 'groq', GROQ_API_KEY: 'gsk_catalog_test' });
  delete process.env.AI_MODEL;
  const asked = [];
  const warned = [];
  const warn = console.warn;
  console.warn = (m) => warned.push(String(m));
  openai.setFetch(async (url, init = {}) => {
    asked.push(String(url));
    if (String(url).endsWith('/models')) {
      assert.equal(init.headers.authorization, 'Bearer gsk_catalog_test');
      return new Response(JSON.stringify({ object: 'list', data: LIST.map((id, i) => ({ id, active: true, context_window: id.includes('kimi') ? 262144 : 131072 - i })) }), { status: 200 });
    }
    const body = JSON.parse(init.body);
    return new Response(JSON.stringify({ id: 'x', model: body.model, choices: [{ index: 0, message: { role: 'assistant', content: `odpowiada ${body.model}` }, finish_reason: 'stop' }], usage: {} }), { status: 200 });
  });
  try {
    const a = await ai.available();
    assert.equal(a.checked, true);
    assert.deepEqual(a.missing, ['llama-3.3-70b-versatile', 'meta-llama/llama-4-scout-17b-16e-instruct', 'qwen/qwen3-32b']);
    assert.deepEqual(a.spare, ['moonshotai/kimi-k2-instruct-0905', 'llama-3.1-8b-instant'], 'chat models only – no safety filter, speech, agent system or other language model');
    assert.deepEqual(a.models, ['openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'moonshotai/kimi-k2-instruct-0905', 'llama-3.1-8b-instant']);

    // 120b is out of its limit, 20b is blocked for the project → the spare answers; the missing ones are never asked
    models.markLimited('openai/gpt-oss-120b', Date.now() + 600_000);
    models.markUnavailable('openai/gpt-oss-20b', 'blocked at the project level');
    const reply = await ai.client().beta.messages.create({ model: ai.model(), max_tokens: 50, messages: [{ role: 'user', content: 'hej' }] });
    assert.match(JSON.stringify(reply.content), /odpowiada moonshotai\/kimi-k2-instruct-0905/);
    assert.equal(asked.filter((u) => u.endsWith('/models')).length, 1, 'the list is asked once, not per answer');
    assert.equal(warned.filter((w) => /llama-3\.3|qwen3|scout/.test(w)).length, 0, 'no warning per model Groq does not have');

    // AI_MODEL set by the owner: only filtered, no spares added
    process.env.AI_MODEL = 'openai/gpt-oss-120b, qwen/qwen3-32b';
    const own = await ai.available();
    assert.deepEqual(own.models, ['openai/gpt-oss-120b']);
    assert.deepEqual(own.spare, []);
  } finally {
    console.warn = warn;
    delete process.env.AI_MODEL;
    openai.setFetch(null);
    models.reset();
  }
});

test('Groq\'s list cannot be read (network, an old key) → the chain as configured, asked again later', async () => {
  Object.assign(process.env, { AI_PROVIDER: 'groq', GROQ_API_KEY: 'gsk_catalog_offline' });
  openai.setFetch(async () => {
    throw new TypeError('fetch failed');
  });
  try {
    const a = await ai.available();
    assert.equal(a.checked, false);
    assert.deepEqual(a.models, ai.DEFAULT_CHAINS.groq);
  } finally {
    openai.setFetch(null);
  }
});
