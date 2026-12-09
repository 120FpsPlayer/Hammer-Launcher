'use strict';

// A model the provider rejects (retired, or blocked in the project's settings) is skipped for a while and then asked
// again – a model the owner turns on in Groq comes back without a restart, and the console is told only once.
require('./helpers/setup');

const test = require('node:test');
const assert = require('node:assert/strict');
const models = require('../src/features/ai/models');

test('a rejected model is skipped for 30 minutes, then asked again; one warning per run', (t) => {
  models.reset();
  const warns = t.mock.method(console, 'warn', () => {});
  const t0 = 1_800_000_000_000;
  const blocked = 'The model `openai/gpt-oss-20b` is blocked at the project level. Please have a project admin enable this model';
  models.markUnavailable('openai/gpt-oss-20b', blocked, t0);
  assert.equal(models.isReady('openai/gpt-oss-20b', t0 + 60_000), false);
  assert.equal(models.describe(['openai/gpt-oss-20b'], t0 + 60_000)[0].state, 'unavailable');
  assert.equal(models.isReady('openai/gpt-oss-20b', t0 + models.UNAVAILABLE_MS - 1), false);
  assert.equal(models.isReady('openai/gpt-oss-20b', t0 + models.UNAVAILABLE_MS), true, 'asked again after 30 minutes');
  assert.equal(models.describe(['openai/gpt-oss-20b'], t0 + models.UNAVAILABLE_MS)[0].state, 'ok');

  // still blocked when asked again → another 30 minutes, without a second warning
  models.markUnavailable('openai/gpt-oss-20b', blocked, t0 + models.UNAVAILABLE_MS);
  assert.equal(models.isReady('openai/gpt-oss-20b', t0 + models.UNAVAILABLE_MS + 60_000), false);
  assert.equal(warns.mock.calls.length, 1);
  const text = String(warns.mock.calls[0].arguments[0]);
  assert.match(text, /openai\/gpt-oss-20b[\s\S]*nie działa na tym koncie/);
  assert.match(text, /co 30 minut sprawdzam ponownie/);
  assert.match(text, /console\.groq\.com → Settings → Project → Limits/, 'a blocked model: where to turn it on');
  assert.doesNotMatch(text, /ponownego uruchomienia/);
  models.reset();
});

test('a model the provider does not know: no hint about Groq\'s project settings', (t) => {
  models.reset();
  const warns = t.mock.method(console, 'warn', () => {});
  models.markUnavailable('jakis/stary-model', 'The model `jakis/stary-model` does not exist or you do not have access to it.');
  const text = String(warns.mock.calls[0].arguments[0]);
  assert.match(text, /jakis\/stary-model[\s\S]*AI_MODEL/);
  assert.doesNotMatch(text, /Settings → Project/);
  models.reset();
});
