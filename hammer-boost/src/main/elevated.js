'use strict';

/**
 * What needs administrator rights. The app itself always runs without them (a game started from it would get them too); a batch of such
 * changes starts the app a second time, without a window and with one question of Windows (UAC), and that copy does the jobs and closes.
 *
 * The request goes through a file whose SHA-256 stands in the command line, so nobody can change it on the way. The helper trusts nothing in it:
 * it knows only the jobs below, makes the operations of a tweak itself from tweaks.js, and takes from the request only values that are checked.
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash, randomBytes } = require('node:crypto');
const { byId, GUID, EXE } = require('./tweaks');
const { turnOn, turnOff, idOf } = require('./engine');

const FLAG = '--hb-admin=';
const SUM = '--hb-sum=';
const sha = (buf) => createHash('sha256').update(buf).digest('hex');
const fail = (why) => {
  throw new Error(why);
};

/** Only a network card's id and names of games come from outside. */
function cleanCtx(ctx) {
  const guid = String(ctx?.nic?.guid ?? '');
  return {
    nic: GUID.test(guid) ? { guid, list: [] } : null,
    gameExes: (Array.isArray(ctx?.gameExes) ? ctx.gameExes : []).map(String).filter((e) => EXE.test(e.split('\\').pop())).slice(0, 200),
    build: Number(ctx?.build) || 0,
  };
}
const cleanValue = (v) => (v === null ? null : typeof v?.type === 'string' && /^REG_(DWORD|QWORD|SZ|EXPAND_SZ|BINARY|MULTI_SZ)$/.test(v.type) && typeof v.data === 'string' && v.data.length < 4000 ? { type: v.type, data: v.data } : undefined);
/** What was there before, only for operations this tweak really has. */
function cleanOps(tweak, ctx, list) {
  const own = tweak.ops(ctx);
  return (Array.isArray(list) ? list : []).map((x) => {
    const op = own.find((o) => x?.op && idOf(o) === idOf(x.op));
    if (!op) return null;
    if (op.k !== 'reg') return { op, before: Array.isArray(x.before) ? x.before : null };
    const before = cleanValue(x.before);
    return before === undefined ? null : { op, before };
  }).filter(Boolean);
}
const machine = (id) => {
  const t = byId.get(id);
  return t?.scope === 'machine' ? t : fail('Nieznane ustawienie.');
};
const IP = /^(?:\d{1,3}\.){3}\d{1,3}$|^[0-9a-f:]{2,45}$/i;

/**
 * The jobs themselves. ops, reg, ps, run: as in the app. startup, measure: from startup.js and fpstest.js.
 * onPlan(i, plan): what is about to be changed is written down before it is (a crash in the middle loses nothing).
 */
async function doJobs(jobs, { ops, reg, ps, run, measure, onPlan = () => {} }) {
  const out = [];
  for (const [i, job] of jobs.entries()) {
    let plan = null;
    try {
      switch (job?.do) {
        case 'on': {
          const t = machine(job.id);
          const ctx = cleanCtx(job.ctx);
          const r = await turnOn(t, ctx, ops, { known: cleanOps(t, ctx, job.known), onPlan: (p) => onPlan(i, (plan = p)) });
          out.push({ plan: r.plan });
          break;
        }
        case 'off': {
          const t = machine(job.id);
          out.push(await turnOff({ ops: cleanOps(t, cleanCtx(job.ctx), job.ops) }, ops));
          break;
        }
        case 'dns': {
          const servers = (Array.isArray(job.servers) ? job.servers : []).map(String).filter((s) => IP.test(s)).slice(0, 4);
          if (!Number.isInteger(job.index) || job.index < 1) fail('Nie widzę karty sieciowej.');
          out.push(await ps('dns', { index: job.index, servers }));
          break;
        }
        case 'autotuning': {
          const r = await run('netsh.exe', ['int', 'tcp', 'set', 'global', 'autotuninglevel=normal']);
          out.push(r.code === 0 ? { ok: true } : { error: 'Windows nie przyjął zmiany.' });
          break;
        }
        case 'startup': {
          const { APPROVED_HKLM, cleanApproved } = require('./startup');
          const key = APPROVED_HKLM[job.where] ?? fail('Nieznane miejsce autostartu.');
          const name = String(job.name ?? '');
          if (!name || name.length > 250 || /["\r\n]/.test(name)) fail('Zła nazwa programu.');
          await reg.restore(key, name, job.value === null ? null : cleanApproved(job.value) ?? fail('Zły wpis.'));
          out.push({ ok: true });
          break;
        }
        case 'measure':
          out.push(await measure({ exe: EXE.test(String(job.exe)) ? String(job.exe) : fail('Zła nazwa gry.'), delay: Math.min(60, Math.max(0, Number(job.delay) || 0)), seconds: Math.min(300, Math.max(5, Number(job.seconds) || 30)) }));
          break;
        default:
          fail('Nieznane zadanie.');
      }
    } catch (err) {
      out.push({ error: err.message, ...(plan ? { plan } : {}) });
    }
  }
  return out;
}

/** The helper's side: main.js calls it when it was started with FLAG. */
async function serve(argv, tools) {
  const file = argv.find((a) => a.startsWith(FLAG))?.slice(FLAG.length);
  const sum = argv.find((a) => a.startsWith(SUM))?.slice(SUM.length);
  const raw = fs.readFileSync(file);
  if (!/^[0-9a-f]{64}$/.test(sum ?? '') || sha(raw) !== sum) throw new Error('Plik zadania się nie zgadza.');
  const { jobs, answer } = JSON.parse(raw.toString('utf8'));
  if (path.dirname(answer) !== path.dirname(file)) throw new Error('Zły plik odpowiedzi.');
  const put = (ending, data) => fs.writeFileSync(`${answer}${ending}`, JSON.stringify(data), { flag: 'wx' }); // (only ever a new file)
  const out = await doJobs(Array.isArray(jobs) ? jobs.slice(0, 100) : [], { ...tools, onPlan: (i, plan) => put(`.plan${i}`, plan) });
  put('.json', out);
}

/**
 * The app's side: elevate(jobs) → [an answer per job] | { cancelled: true, why }.
 * dir: where the request lies · exe / args: how the app is started once more · admin(): already with these rights? then no second copy.
 */
function createElevate({ dir, exe, args = [], ps, admin, direct }) {
  return async function elevate(jobs, { timeout = 180_000 } = {}) {
    if (await admin()) return direct(jobs);
    fs.mkdirSync(dir, { recursive: true });
    const base = path.join(dir, `z-${randomBytes(8).toString('hex')}`);
    const answer = `${base}-a`;
    const raw = Buffer.from(JSON.stringify({ jobs, answer }));
    fs.writeFileSync(`${base}.json`, raw, { flag: 'wx' });
    const quoted = [...args, `${FLAG}${base}.json`, `${SUM}${sha(raw)}`].map((a) => `"${a}"`).join(' ');
    try {
      const r = await ps('elevate', { exe, args: quoted }, { timeout });
      if (r?.cancelled) return { cancelled: true, why: 'Bez zgody administratora ta zmiana się nie uda.' };
      try {
        return JSON.parse(fs.readFileSync(`${answer}.json`, 'utf8'));
      } catch {
        // it ended half-way: what it had written down is still good for taking back
        return jobs.map((_, i) => {
          let plan;
          try {
            plan = JSON.parse(fs.readFileSync(`${answer}.plan${i}`, 'utf8'));
          } catch {
            // not even begun
          }
          return { error: 'Zmiana została przerwana.', ...(plan ? { plan } : {}) };
        });
      }
    } finally {
      for (const f of fs.readdirSync(dir)) if (f.startsWith(path.basename(base))) fs.rmSync(path.join(dir, f), { force: true });
    }
  };
}

module.exports = { createElevate, serve, doJobs, cleanOps, cleanCtx, FLAG, SUM, tmpdir: os.tmpdir };
