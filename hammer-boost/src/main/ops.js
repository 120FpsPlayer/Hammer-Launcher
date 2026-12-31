'use strict';

/**
 * How each kind of operation of tweaks.js is read, done and taken back. read(op) → { good, before }: `before` is all that is needed to
 * restore exactly what was there.
 */

const { same } = require('./registry');

/** „A=1;B=2;” ⇄ pairs, the order kept. */
const pairs = (text) => String(text ?? '').split(';').map((p) => p.trim()).filter(Boolean).map((p) => {
  const i = p.indexOf('=');
  return i < 0 ? [p, null] : [p.slice(0, i).trim(), p.slice(i + 1).trim()];
});
const joined = (list) => list.map(([k, v]) => (v === null ? k : `${k}=${v}`)).join(';') + (list.length ? ';' : '');
const fieldOf = (text, field) => pairs(text).find(([k]) => k.toLowerCase() === field.toLowerCase())?.[1] ?? null;
function withField(text, field, value) {
  const list = pairs(text).filter(([k]) => k.toLowerCase() !== field.toLowerCase());
  if (value !== null) list.push([field, value]);
  return joined(list);
}

/**
 * reg: createRegistry(). ps(name, input): sys.ps. Reading many tweaks at once asks for each key only once (`cache`, a Map from the caller).
 */
function createOps({ reg, ps }) {
  const keyOf = (key, cache) => {
    if (!cache) return reg.key(key);
    if (!cache.has(key)) cache.set(key, reg.key(key));
    return cache.get(key);
  };
  const valueOf = async (op, cache) => {
    const v = (await keyOf(op.key, cache)).get(op.name.toLowerCase());
    return v ? { type: v.type, data: v.data } : null;
  };

  const kinds = {
    reg: {
      async read(op, cache) {
        const before = await valueOf(op, cache);
        const good = before ? before.data === op.data || op.good?.includes(before.data) : op.good?.includes(null);
        return { good: Boolean(good), before };
      },
      apply: (op) => reg.set(op.key, op.name, { type: op.type, data: op.data }),
      async revert(op, before) {
        const now = await valueOf(op);
        if (!same(now, { type: op.type, data: op.data })) return same(now, before) ? 'done' : 'theirs'; // somebody changed it since: theirs stays
        await reg.restore(op.key, op.name, before);
        return 'done';
      },
    },
    pair: {
      async read(op, cache) {
        const v = await valueOf(op, cache);
        return { good: fieldOf(v?.data, op.field) === op.data, before: { value: fieldOf(v?.data, op.field), none: v === null } };
      },
      async apply(op) {
        const v = await valueOf(op);
        await reg.set(op.key, op.name, { type: 'REG_SZ', data: withField(v?.data, op.field, op.data) });
      },
      async revert(op, before) {
        const v = await valueOf(op);
        const now = fieldOf(v?.data, op.field);
        if (now !== op.data) return now === (before?.value ?? null) ? 'done' : 'theirs';
        const text = withField(v?.data, op.field, before?.value ?? null);
        if (before?.none && !text) await reg.remove(op.key, op.name);
        else await reg.set(op.key, op.name, { type: 'REG_SZ', data: text });
        return 'done';
      },
    },
    /** Tells the running Windows what the registry says already, so nobody has to sign in again. Always the last of a tweak's operations. */
    live: {
      read: async () => ({ good: true, before: null }),
      apply: (op) => ps('live', { what: op.what }).catch(() => null), // (it counts from the next sign-in then)
      revert: (op) => ps('live', { what: op.what }).then(() => 'done', () => 'done'),
    },
    nic: {
      async read(op) {
        const list = op.guid ? ((await ps('nic', { do: 'read', guid: op.guid }).catch(() => null))?.list ?? []) : [];
        return { good: list.length > 0 && list.every((p) => p.value === '0'), before: list };
      },
      apply: (op) => ps('nic', { do: 'off', guid: op.guid }),
      revert: (op, before) => ps('nic', { do: 'set', guid: op.guid, list: (before ?? []).filter((p) => /^[*\w-]{1,60}$/.test(p?.key) && /^\w{1,12}$/.test(p?.value)) }).then(() => 'done'),
    },
    qos: {
      async read(op) {
        const have = (await ps('qos', { do: 'read' }).catch(() => null))?.exes ?? [];
        return { good: op.exes.length > 0 && op.exes.every((e) => have.includes(e)), before: have };
      },
      apply: (op) => ps('qos', { do: 'set', exes: op.exes }),
      revert: () => ps('qos', { do: 'set', exes: [] }).then(() => 'done'),
    },
  };
  return {
    read: (op, cache) => kinds[op.k].read(op, cache),
    apply: (op) => kinds[op.k].apply(op),
    revert: (op, before) => kinds[op.k].revert(op, before),
  };
}

module.exports = { createOps, pairs, fieldOf, withField };
