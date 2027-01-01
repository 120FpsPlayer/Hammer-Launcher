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

const number = (v, op) => (/^\d{1,9}$/.test(v?.data ?? '') ? Number(v.data) : op.base);
const scan = (v) => (v && Number.isInteger(v.load) && v.load >= 5 && v.load <= 100 ? { low: v.low === true, load: v.load, full: v.full === true } : null);
const IP = /^(?:\d{1,3}\.){3}\d{1,3}$|^[0-9a-f:]{2,45}(?:%\w+)?$/i;
const addresses = (list) => [list ?? []].flat().map(String).filter((a) => IP.test(a)).slice(0, 8);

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
    /** One bit of a number kept as text (the keys' „Flags”): only that bit is cleared, what the player uses there stays. base: what Windows takes when there is none. */
    bit: {
      async read(op, cache) {
        const before = await valueOf(op, cache);
        return { good: (number(before, op) & op.clear) === 0, before };
      },
      async apply(op) {
        await reg.set(op.key, op.name, { type: 'REG_SZ', data: String(number(await valueOf(op), op) & ~op.clear) });
      },
      async revert(op, before) {
        const now = await valueOf(op);
        const had = number(before, op);
        if ((number(now, op) & op.clear) !== 0) return same(now, before) ? 'done' : 'theirs';
        if (number(now, op) === (had & ~op.clear)) await reg.restore(op.key, op.name, before);
        else await reg.set(op.key, op.name, { type: 'REG_SZ', data: String(number(now, op) | (had & op.clear)) }); // (something else there was changed since: that stays)
        return 'done';
      },
    },
    /** Tells the running Windows what the registry says already, so nobody has to sign in again. Always the last of a tweak's operations. */
    live: {
      read: async () => ({ good: true, before: null }),
      apply: (op) => ps('live', { what: op.what }).then((r) => (r?.ok === false ? 'later' : null), () => 'later'), // (it counts from the next sign-in then)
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
  /** How Windows' antivirus scans on its own: gently. Whether it protects is never asked about and never changed. */
  kinds.defender = {
    async read(op) {
      const before = scan(await ps('defender', { do: 'read' }));
      if (!before) throw new Error('Defender nie odpowiada – pewnie masz innego antywirusa.');
      return { good: before.low === op.want.low && before.load <= op.want.load && before.full === op.want.full, before };
    },
    async apply(op) {
      const now = scan(await ps('defender', { do: 'read' }));
      return ps('defender', { do: 'set', ...op.want, load: Math.min(op.want.load, now?.load ?? op.want.load) }); // (never more than it took before)
    },
    async revert(op, before) {
      const now = scan(await ps('defender', { do: 'read' }).catch(() => null));
      if (!now) return 'done'; // another antivirus has taken over since
      if (now.load !== Math.min(op.want.load, before?.load ?? op.want.load)) return now.load === before?.load ? 'done' : 'theirs';
      const old = scan(before);
      if (old) await ps('defender', { do: 'set', ...old });
      return 'done';
    },
  };
  /** What this computer may send at most, all together (games have a rule of their own). bps: bits a second. */
  kinds.cap = {
    async read(op) {
      const r = await ps('cap', { do: 'read' });
      return { good: r?.there === true && Math.abs(r.bps - op.bps) < op.bps * 0.05, before: null };
    },
    apply: (op) => ps('cap', { do: 'set', bps: op.bps, exes: op.exes }),
    revert: () => ps('cap', { do: 'off' }).then(() => 'done'),
  };
  /** One number of the power plan in use, on mains (Wi-Fi at full strength on a laptop, whose plan is its maker's and stays). */
  const index = (v) => (Number.isInteger(v) && v >= 0 && v < 1000 ? v : null);
  kinds.plan = {
    async read(op) {
      const now = index((await ps('plan', { do: 'read', group: op.group, what: op.what }))?.ac);
      if (now === null) throw new Error('Ten komputer nie ma takiego ustawienia.');
      return { good: now === op.value, before: now };
    },
    apply: (op) => ps('plan', { do: 'set', group: op.group, what: op.what, value: op.value }),
    async revert(op, before) {
      const now = index((await ps('plan', { do: 'read', group: op.group, what: op.what }).catch(() => null))?.ac);
      if (now === null || now !== op.value) return now === null || now === before ? 'done' : 'theirs';
      if (index(before) !== null) await ps('plan', { do: 'set', group: op.group, what: op.what, value: before });
      return 'done';
    },
  };
  /** Names of pages → addresses: which servers this network card asks. `before`: the addresses that stood there by hand (none: from the router). */
  kinds.dns = {
    async read(op) {
      const r = await ps('dns', { do: 'read', guid: op.guid });
      if (r?.gone) throw new Error('Nie widzę tej karty sieciowej.');
      return { good: (r?.v4 ?? []).join() === op.servers.join(), before: { v4: addresses(r?.v4), v6: addresses(r?.v6) } };
    },
    apply: (op) => ps('dns', { do: 'set', guid: op.guid, v4: op.servers }),
    async revert(op, before) {
      const r = await ps('dns', { do: 'read', guid: op.guid });
      if (r?.gone) return 'done'; // the card is not in this computer any more
      if (addresses(r?.v4).join() !== op.servers.join()) return 'theirs';
      await ps('dns', { do: 'back', guid: op.guid, v4: addresses(before?.v4), v6: addresses(before?.v6) });
      return 'done';
    },
  };
  return {
    read: (op, cache) => kinds[op.k].read(op, cache),
    apply: (op) => kinds[op.k].apply(op),
    revert: (op, before) => kinds[op.k].revert(op, before),
  };
}

module.exports = { createOps, addresses, scan, pairs, fieldOf, withField };
