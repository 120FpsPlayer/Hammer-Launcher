'use strict';

/**
 * „Co hamowało grę”: what watch.ps1 saw during a measured half a minute → words and what to do. Only what was seen again and again counts – one hot second
 * or one busy moment of a program says nothing. Limits of NVIDIA's „clocks_throttle_reasons” are from nvml.h.
 */

const { nameOf } = require('./clean');

const HOT = 0x20 | 0x40; // the card slows down because of heat
const POWER = 0x80; // the power supply or its cable says stop
const num = (x) => (/^-?\d+(\.\d+)?$/.test(String(x).trim()) ? Number(x) : null);
/** nvidia-smi's line → numbers (what a card does not tell is null). */
function card(line) {
  const c = String(line).split(',').map((x) => x.trim());
  if (c.length < 14) return null;
  const [temp, busy, clock, top, watts, limit, , gen, genMax, width, widthMax, total, used, free] = c.map(num);
  return { temp, busy, clock, top, watts, limit, why: Number.parseInt(c[6], 16) || 0, gen, genMax, width, widthMax, total, used, free };
}
const avg = (l) => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : null);
/** More than half of what is known says so – and at least three looks. */
const often = (list, fn) => {
  const yes = list.filter(fn).length;
  return yes >= 3 && yes > list.length / 2;
};
const plain = (name) => nameOf(`${name}.exe`.toLowerCase());

/** samples: watch.ps1's list · result: judge() of fpstest.js · facts → { brakes: [{ id, level, title, text, steps?, fix? }], load: { gpuTemp, cpuBusy, vramUsed, vramTotal, others } } */
function brakes(samples, result = null, facts = {}) {
  const all = [samples ?? []].flat().filter(Boolean);
  const gpu = all.map((s) => s.nv && card(s.nv)).filter(Boolean);
  const out = [];
  const add = (id, level, title, text, more = {}) => out.push({ id, level, title, text, ...more });

  if (often(gpu, (g) => g.why & HOT)) add('gpuheat', 'big', `Karta graficzna się przegrzewa (${Math.round(Math.max(...gpu.map((g) => g.temp ?? 0)))}°C)`, 'Zwalnia sama, żeby się nie uszkodzić, i zabiera Ci FPS.', { steps: facts.laptop ? ['Postaw laptopa na twardym blacie i podnieś tył o 2–3 cm.', 'Wydmuchaj kurz z wlotów sprężonym powietrzem.', 'Włącz tryb „Wydajność” w programie producenta, żeby wiatraki kręciły się szybciej.'] : ['Wyłącz komputer i wydmuchaj kurz z karty oraz z przodu obudowy.', 'Sprawdź, czy wszystkie wiatraki się kręcą.', 'W MSI Afterburner ustaw szybsze wiatraki od 70°C.'] });
  if (often(gpu, (g) => g.why & POWER)) add('gpupower', 'big', 'Karta nie dostaje dość prądu', 'Zasilacz albo jego kabel każe jej zwalniać.', { steps: ['Wyłącz komputer i wyjmij wtyczkę z gniazdka.', 'Dociśnij kable zasilania przy karcie graficznej do końca.', 'Podłącz każde gniazdo karty osobnym kablem z zasilacza.'] });
  const busy = gpu.filter((g) => g.busy > 50);
  if (often(busy, (g) => g.width && g.width <= 4 && g.widthMax >= 8) || often(busy, (g) => g.gen === 1 && g.genMax >= 3)) add('slot', 'big', 'Karta siedzi w wolnym gnieździe', `Płyta rozmawia z nią przez ${busy[0].width} ${busy[0].width === 1 ? 'linię' : 'linie'} zamiast ${busy[0].widthMax}.`, { steps: ['Wyłącz komputer.', 'Przełóż kartę do najwyższego długiego gniazda, najbliżej procesora.', 'Wciśnij ją, aż kliknie zatrzask. Brudne styki też dają ten objaw.'] });
  const own = all.map((s) => s.card).filter(Boolean);
  const vram = facts.gpu?.vramGb ? facts.gpu.vramGb * 1024 : null;
  if (often(gpu, (g) => g.free !== null && g.free < 300) || (vram && often(own, (c) => c.own > vram * 0.92 && c.lent > 900))) add('vram', 'big', 'Pamięć karty jest pełna', 'Gra dokłada resztę do zwykłego RAM-u, a to daje przycięcia. Zmniejsz w grze tekstury o jeden stopień, obraz prawie się nie zmieni.');

  const cpu = all.map((s) => s.cpu).filter(Boolean);
  const heat = all.map((s) => s.heat).filter(Boolean);
  if (often(heat, (h) => h.cap > 0 && h.cap < 100 && h.why & 1) || often(cpu, (c) => c.cap > 0 && c.cap < 90)) add('cpuheat', 'big', 'Procesor zwalnia, bo jest za gorący albo ma za mało prądu', 'Przez to spadają najniższe FPS.', { steps: facts.laptop ? ['Graj na ładowarce, w trybie „Wydajność”.', 'Podnieś tył laptopa i wydmuchaj kurz z wlotów.'] : ['Wydmuchaj kurz z chłodzenia procesora.', 'Sprawdź, czy wiatrak na nim się kręci.', 'Gdy komputer ma ponad 3–4 lata, wymień pastę termiczną.'] });

  const rest = avg(all.map((s) => s.othersAll).filter((x) => typeof x === 'number'));
  const by = new Map();
  for (const s of all) for (const o of [s.others ?? []].flat()) by.set(o.name, [...(by.get(o.name) ?? []), o.cpu]);
  const top = [...by].map(([name, l]) => ({ name: plain(name), cpu: Math.round(l.reduce((a, b) => a + b, 0) / all.length) })).filter((x) => x.cpu >= 2).sort((a, b) => b.cpu - a.cpu).slice(0, 3);
  if (all.length >= 3 && rest >= 12 && top.length) add('others', result?.limit === 'cpu' || rest >= 25 ? 'big' : 'mid', `Inne programy biorą ${Math.round(rest)}% procesora`, `Najwięcej: ${top.map((t) => `${t.name} ${t.cpu}%`).join(', ')}.`, { fix: { label: 'Wybierz, co zamykać', do: 'go', page: 'clean' } });
  if (often(all, (s) => s.freeMb !== undefined && s.freeMb < 900)) add('ramfull', 'big', 'Kończy się pamięć RAM', `W trakcie gry zostawało ${Math.round(avg(all.map((s) => s.freeMb)))} MB. Zamknij przeglądarkę przed graniem.`, { fix: { label: 'Pokaż programy', do: 'go', page: 'clean' } });

  return {
    brakes: out,
    load: {
      gpuTemp: gpu.length ? Math.round(Math.max(...gpu.map((g) => g.temp ?? 0))) : null, gpuBusy: gpu.length ? Math.round(avg(gpu.map((g) => g.busy ?? 0))) : null,
      cpuBusy: cpu.length ? Math.round(avg(cpu.map((c) => c.busy))) : null, vram: gpu.length && gpu[0].total ? Math.round(Math.max(...gpu.map((g) => g.used ?? 0)) / gpu[0].total * 100) : null, others: rest === null ? null : Math.round(rest),
    },
  };
}

module.exports = { brakes, card };
