'use strict';

/**
 * The catalogue: games, servers, tips, myths, and which tweaks are shown – data, not code (src/catalog/catalog.json). Later the website sends
 * a newer one, edited by the owner in /admin; merge() takes from it only what has the right shape. It can never bring a new operation on
 * Windows: those live in tweaks.js alone.
 */

const HOST = /^(?=.{4,120}$)[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/i;
const text = (v, max) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const list = (v, max) => (Array.isArray(v) ? v.slice(0, max) : []);

function cleanServer(s) {
  const name = text(s?.name, 40);
  const id = text(s?.id, 24);
  if (!name || !id) return null;
  if (s.how === 'sdr') return /^[a-z0-9]{3,6}$/.test(s.pop ?? '') ? { id, name, how: 'sdr', pop: s.pop } : null;
  if (!['icmp', 'tcp', 'mc'].includes(s.how) || !HOST.test(s.host ?? '')) return null;
  return { id, name, how: s.how, host: s.host, ...(s.near ? { near: true } : {}) };
}
function cleanGame(g) {
  const id = /^[a-z0-9-]{2,40}$/.test(g?.id ?? '') ? g.id : null;
  const name = text(g?.name, 60);
  if (!id || !name) return null;
  return {
    id, name, also: list(g.also, 20).map((x) => text(x, 80)).filter(Boolean),
    color: /^#[0-9a-f]{6}$/i.test(g.color ?? '') ? g.color : '#ff9a2e',
    exe: list(g.exe, 8).filter((x) => /^[\w .()+-]{1,80}\.exe$/i.test(x)),
    rel: list(g.rel, 8).filter((x) => typeof x === 'string' && !x.includes('..') && /^[\w .()+/-]{1,160}\.exe$/i.test(x)),
    steam: /^\d{1,10}$/.test(g.steam ?? '') ? g.steam : undefined,
    epic: text(g.epic, 60) ?? undefined,
    uninstall: /^[\w .{}-]{2,60}$/.test(g.uninstall ?? '') ? g.uninstall : undefined,
    shop: text(g.shop, 20) ?? undefined,
    battlenet: /^\w{1,12}$/.test(g.battlenet ?? '') ? g.battlenet : undefined,
    start: /^(battlenet|uplay|origin2|link2ea|steam|com\.epicgames\.launcher):\/\/[\w/.?=&%:-]{1,120}$/.test(g.start?.url ?? '') ? { url: g.start.url } : undefined,
    kind: text(g.kind, 20), net: ['udp', 'tcp', 'none'].includes(g.net) ? g.net : 'udp',
    config: g.config === 'fortnite' ? 'fortnite' : undefined,
    launch: /^[\w +\-.]{1,120}$/.test(g.launch ?? '') ? g.launch : undefined,
    hammer: g.hammer === true || undefined,
    servers: list(g.servers, 12).map(cleanServer).filter(Boolean),
    tips: list(g.tips, 8).map((x) => text(x, 240)).filter(Boolean),
  };
}
function clean(raw) {
  const games = list(raw?.games, 300).map(cleanGame).filter(Boolean);
  return {
    version: Number(raw?.version) || 0,
    games: games.filter((g, i) => games.findIndex((x) => x.id === g.id) === i),
    myths: list(raw?.myths, 30).map((m) => ({ id: text(m?.id, 24), title: text(m?.title, 80), text: text(m?.text, 400) })).filter((m) => m.id && m.title && m.text),
    hiddenTweaks: list(raw?.hiddenTweaks, 60).filter((x) => /^[a-z0-9]{2,20}$/.test(x)),
  };
}
/** The one from the website when it is a good one and not older, else ours. */
const merge = (own, sent) => {
  const a = clean(own);
  const b = sent ? clean(sent) : null;
  return b && b.games.length && b.version >= a.version ? b : a;
};

module.exports = { clean, merge, cleanGame };
