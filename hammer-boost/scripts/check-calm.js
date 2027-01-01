'use strict';

/**
 * Does it really help when the background steps back? Measured on a real Windows: a „game” (the same work again and again, its frames timed) beside
 * programs that keep every core busy – first as Windows does it, then with the app's own code (calm.js + the priority), then taken back.
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const sys = require('../src/main/sys');
const { createCalm } = require('../src/main/calm');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hb-tlo-'));
const copy = (name) => (fs.copyFileSync(process.execPath, path.join(dir, name)), path.join(dir, name));
const BURN = 'let x=0;setInterval(()=>{const t=Date.now();while(Date.now()-t<45)x+=Math.sqrt(x+1)},50)';
// one frame = the same piece of work; the time it took with everybody else around
const GAME = 'const w=()=>{let x=0;for(let i=0;i<4e5;i++)x+=Math.sqrt(i+x)};for(let i=0;i<300;i++)w();process.on("message",()=>{const f=[];const end=Date.now()+6000;const go=()=>{for(let k=0;k<20;k++){const a=process.hrtime.bigint();w();f.push(Number(process.hrtime.bigint()-a)/1e6)}Date.now()<end?setImmediate(go):process.send(f)};go()});process.send("ready")';
const avg = (l) => l.reduce((a, b) => a + b, 0) / l.length;
const say = (f) => {
  const slow = [...f].sort((a, b) => b - a);
  return { fps: Math.round(1000 / avg(f)), low1: Math.round(1000 / avg(slow.slice(0, Math.max(1, Math.floor(f.length / 100))))) };
};
(async () => {
  const bad = [];
  const ok = (name, cond, more = '') => (console.log(`  ${cond ? '✓' : '✗'} ${name}  ${more}`), cond || bad.push(name));
  const tlo = copy('tlo.exe');
  const burners = Array.from({ length: os.cpus().length * 2 }, () => spawn(tlo, ['-e', BURN], { stdio: 'ignore' }));
  const game = spawn(copy('gra.exe'), ['-e', GAME], { stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
  await new Promise((r) => game.once('message', r));
  const round = () => new Promise((r) => (game.once('message', (f) => r(say(f))), game.send('go')));
  // (GitHub starts everything in a low class, and children take that over: here they get the ordinary one, as on a player's desktop)
  for (const p of [...burners, game]) os.setPriority(p.pid, os.constants.priority.PRIORITY_NORMAL);
  await round();
  const calm = createCalm({ file: path.join(dir, 'calm.json'), ps: sys.ps });
  const before = [await round(), await round()];
  const r = await calm.on({ pid: game.pid, exes: ['gra.exe', 'node.exe'] });
  const only = [await round(), await round()];
  os.setPriority(game.pid, os.constants.priority.PRIORITY_ABOVE_NORMAL);
  const after = [await round(), await round()];
  const mine = JSON.parse(fs.readFileSync(path.join(dir, 'calm.json'), 'utf8')).list.filter((x) => x.name === 'tlo.exe');
  const stepped = burners.map((b) => os.getPriority(b.pid));
  const back = await calm.off();
  const again = burners.map((b) => os.getPriority(b.pid));
  // the priority alone, without the background stepping back
  const alone = [await round(), await round()];
  console.log('  bez Boosta:        ', JSON.stringify(before), '\n  samo tło na bok:   ', JSON.stringify(only), '\n  sam priorytet gry: ', JSON.stringify(alone), '\n  z Boostem (oba):   ', JSON.stringify(after), '\n  ', JSON.stringify(r), 'wróciło', back.back);
  ok('programy w tle ustąpiły', mine.length === burners.length && mine.length > 0 && stepped.every((p) => p > 0), stepped.join());
  ok('tryb wydajności Windowsa przyjęty', mine.length > 0 && mine.every((x) => x.eco));
  ok('wszystkie wróciły do siebie', again.every((p) => p === 0), again.join());
  const sum = (l, k) => l.reduce((a, b) => a + b[k], 0) / l.length;
  ok('samo odsunięcie tła też pomaga', sum(only, 'fps') > sum(before, 'fps') * 1.1, `${sum(before, 'fps')} → ${sum(only, 'fps')} FPS, najgorszy 1%: ${sum(before, 'low1')} → ${sum(only, 'low1')}`);
  ok('gra ma więcej klatek przy zajętym tle', sum(after, 'fps') > sum(before, 'fps') && sum(after, 'low1') >= sum(before, 'low1'), `${sum(before, 'fps')} → ${sum(after, 'fps')} FPS, najgorszy 1%: ${sum(before, 'low1')} → ${sum(after, 'low1')}`);
  for (const p of [...burners, game]) p.kill();
  console.log(bad.length ? `NIE DZIAŁA: ${bad.join(', ')}` : 'TŁO NA BOK DZIAŁA');
  process.exit(bad.length ? 1 : 0);
})().catch((err) => {
  console.log(err.stack);
  process.exit(1);
});
