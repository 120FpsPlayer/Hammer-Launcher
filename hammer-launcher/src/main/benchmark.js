'use strict';

/**
 * Test FPS. The measuring is done by the bundled Hammer Client (2.2.0 and newer): started with
 *
 *   -Dhammerclient.benchmark=<seconds>   (5–180)
 *   -Dhammerclient.benchmark.quit=true
 *
 * straight into a singleplayer world, the mod waits for the world, measures every frame for that long, writes
 * <instance>/config/hammerclient/benchmark.json and closes the game. The launcher's part is here: the two
 * arguments (for that one start only – they are never stored in the instance), reading the result (only one that
 * was written after the test was started; the file is deleted afterwards) and a history of the last runs of each
 * instance in <instance>/.hammer/benchmarks.json, so a player can compare before and after „Zoptymalizuj”.
 */

const fs = require('node:fs');
const path = require('node:path');
const { readJson, writeJson } = require('./store');
const { compareVersions } = require('./hammerclient');
const { judge: judgeGpu } = require('./gamegpu');

const MIN_CLIENT = '2.2.0'; // the first Hammer Client that measures
const LENGTHS = [10, 20, 30]; // what the interface offers, in seconds
const DEFAULT_SECONDS = 20;
const MIN_SECONDS = 5;
const MAX_SECONDS = 180;
const KEEP = 20; // runs remembered per instance
const MAX_RESULT_BYTES = 16 * 1024; // the mod writes one short line
const MAX_FPS = 100_000;

/** A test length the mod accepts: a whole number of seconds from 5 to 180 (20 when it is not a number at all). */
function clampSeconds(value) {
  const n = Math.round(Number(value));
  return Number.isFinite(n) && value !== null && value !== '' ? Math.min(MAX_SECONDS, Math.max(MIN_SECONDS, n)) : DEFAULT_SECONDS;
}

/** The extra JVM arguments of a test start. */
function jvmArgs(seconds) {
  return [`-Dhammerclient.benchmark=${clampSeconds(seconds)}`, '-Dhammerclient.benchmark.quit=true'];
}

/** Launch options with the test arguments added – a copy; neither the options given nor the instance change. */
function withBenchmark(options, seconds) {
  return { ...options, extraJVMArgs: [...(options.extraJVMArgs ?? []), ...jvmArgs(seconds)] };
}

const resultFile = (instance) => path.join(instance.dir, 'config', 'hammerclient', 'benchmark.json');
const historyFile = (instance) => path.join(instance.dir, '.hammer', 'benchmarks.json');

/** The bundled mod is new enough to measure. */
function clientMeasures(client) {
  return Boolean(client?.available && client.version && compareVersions(client.version, MIN_CLIENT) >= 0);
}

const NOTES = {
  loader: 'Test FPS mierzy Hammer Client, a on działa tylko w instancjach Fabric i Quilt.',
  game: (i) => `Hammer Client nie ma wersji dla Minecrafta ${i.mcVersion}, więc w tej instancji nie da się zmierzyć FPS.`,
  off: 'W tej instancji Hammer Client jest wyłączony – włącz go w edycji instancji, żeby zmierzyć FPS.',
  disabled: 'Hammer Client jest wyłączony na liście modów tej instancji – włącz go w zakładce Mody, żeby zmierzyć FPS.',
  old: (i, client) => `Test FPS wymaga Hammer Client ${MIN_CLIENT} lub nowszego${client?.version ? `, a ten launcher ma wersję ${client.version}` : ''}. Zaktualizuj launcher.`,
};

/**
 * Whether the FPS test can run in an instance: { ok: true } or { ok: false, reason, note } – `note` is the one
 * line the interface shows instead of the form. `client` is what loadHammerClient() returned.
 */
function availability(instance, client) {
  const no = (reason) => ({ ok: false, reason, note: typeof NOTES[reason] === 'function' ? NOTES[reason](instance, client) : NOTES[reason] });
  if (!['fabric', 'quilt'].includes(instance?.loader)) return no('loader');
  if (!client?.available || !client.versions.includes(instance.mcVersion)) return no('game');
  if (instance.hammerClient === false) return no('off');
  if (fs.existsSync(path.join(instance.dir, 'mods', 'hammer-client.jar.disabled'))) return no('disabled');
  if (!clientMeasures(client)) return no('old');
  return { ok: true, reason: null, note: null };
}

const fps = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= MAX_FPS ? Math.round(v * 10) / 10 : null);
const short = (v, max = 40) => (typeof v === 'string' ? v.replace(/[\x00-\x1f\x7f]/g, ' ').trim().slice(0, max) : '') || null;

/**
 * What the mod wrote, checked: { avg, low1, min, max, frames, seconds, mc, version, finishedAt } – or null when
 * it is not a result (not JSON, numbers missing or impossible).
 */
function parseResult(text) {
  let raw;
  try {
    raw = JSON.parse(String(text));
  } catch {
    return null;
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const [avg, low1, min, max] = [fps(raw.avg), fps(raw.low1), fps(raw.min), fps(raw.max)];
  const finishedAt = typeof raw.finishedAt === 'number' && Number.isFinite(raw.finishedAt) && raw.finishedAt > 0 ? Math.round(raw.finishedAt) : null;
  if (avg == null || low1 == null || min == null || max == null || finishedAt == null || !(avg > 0)) return null;
  const frames = Number.isInteger(raw.frames) && raw.frames >= 0 ? raw.frames : null;
  const seconds = typeof raw.seconds === 'number' && Number.isFinite(raw.seconds) && raw.seconds > 0 && raw.seconds <= 3600 ? Math.round(raw.seconds * 10) / 10 : null;
  // (`behind`: the game was behind another window for the whole patience of the test – it slows itself down there)
  return { avg, low1, min, max, frames, seconds, mc: short(raw.mc), version: short(raw.version), finishedAt, ...(raw.behind === true && { behind: true }) };
}

/** Removes a result left from an earlier run (before a test starts). */
function clearResult(instance) {
  try {
    fs.rmSync(resultFile(instance), { force: true });
  } catch {
    // cannot be removed – the result check still looks at its finishedAt
  }
}

/**
 * Reads the result of the test that was started at `since` (milliseconds) and deletes the file – whatever was in
 * it. { ok: true, result } or { ok: false, reason }: 'missing' (no file – the game was closed before the end, or
 * the world never loaded), 'stale' (a result from before this test), 'malformed'.
 */
function takeResult(instance, { since = 0 } = {}) {
  const file = resultFile(instance);
  let text = null;
  let found = false;
  try {
    const stat = fs.lstatSync(file);
    found = true;
    if (stat.isFile() && stat.size <= MAX_RESULT_BYTES) text = fs.readFileSync(file, 'utf8');
  } catch {
    // no file
  }
  if (found) clearResult(instance);
  if (!found) return { ok: false, reason: 'missing' };
  const result = text == null ? null : parseResult(text);
  if (!result) return { ok: false, reason: 'malformed' };
  if (!(result.finishedAt > since)) return { ok: false, reason: 'stale' };
  return { ok: true, result };
}

/** One remembered run, checked – null when it is not one (the history file is the player's to break). */
function cleanRun(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const [avg, low1, min, max] = [fps(raw.avg), fps(raw.low1), fps(raw.min), fps(raw.max)];
  const at = typeof raw.at === 'number' && Number.isFinite(raw.at) && raw.at > 0 ? Math.round(raw.at) : null;
  if (avg == null || low1 == null || min == null || max == null || at == null || !(avg > 0)) return null;
  const count = (v, limit) => (Number.isInteger(v) && v >= 0 && v <= limit ? v : null);
  return {
    at,
    seconds: typeof raw.seconds === 'number' && raw.seconds > 0 && raw.seconds <= 3600 ? raw.seconds : null,
    world: short(raw.world, 255),
    worldName: short(raw.worldName, 80),
    avg,
    low1,
    min,
    max,
    frames: count(raw.frames, 1e9),
    mc: short(raw.mc),
    loader: short(raw.loader, 16),
    mods: count(raw.mods, 100_000),
    optimization: Array.isArray(raw.optimization) ? raw.optimization.map((n) => short(n)).filter(Boolean).slice(0, 40) : [],
    memoryMb: count(raw.memoryMb, 1_048_576),
    client: short(raw.client, 32),
    graphics: cleanGraphics(raw.graphics),
    // the graphics card the game drew on (Sodium names it in the log) – only when it is known
    ...(short(raw.gpu, 60) ? { gpu: short(raw.gpu, 60) } : {}),
    ...(raw.behind === true && { behind: true }),
  };
}

/** The game's graphics settings a test ran with ({ renderDistance, maxFps, vsync }) – null when not known. */
function cleanGraphics(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const int = (v, min, max) => (Number.isInteger(v) && v >= min && v <= max ? v : null);
  const g = { renderDistance: int(raw.renderDistance, 2, 64), maxFps: int(raw.maxFps, 1, 1000), vsync: typeof raw.vsync === 'boolean' ? raw.vsync : null };
  return g.renderDistance == null && g.maxFps == null && g.vsync == null ? null : g;
}

/** The remembered runs of an instance, newest first (at most 20). */
function history(instance) {
  const stored = readJson(historyFile(instance), null);
  const runs = Array.isArray(stored?.runs) ? stored.runs.map(cleanRun).filter(Boolean) : [];
  return runs.sort((a, b) => b.at - a.at).slice(0, KEEP);
}

/**
 * Adds a run to the history (the newest 20 stay). Returns { run, previous, runs } – `previous` is the run that
 * was the newest until now, the one the new result is shown next to.
 */
function record(instance, run) {
  const entry = cleanRun(run);
  if (!entry) throw new Error('Ten wynik testu FPS jest nieprawidłowy.');
  const before = history(instance);
  const runs = [entry, ...before].sort((a, b) => b.at - a.at).slice(0, KEEP);
  writeJson(historyFile(instance), { v: 1, runs });
  return { run: entry, previous: before[0] ?? null, runs };
}

const percent = (now, before) => (before > 0 ? Math.round(((now - before) / before) * 100) : null);
const signed = (n) => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '0');

/**
 * A run next to the one before it: { avg, low1 (change in per cent), text ("+38% średnio"), sameWorld } – null
 * without something to compare with. Results depend on the place in the world, hence `sameWorld`.
 */
function compare(previous, run) {
  if (previous?.behind || run?.behind) return null; // (a game behind another window says nothing about its FPS)
  const avg = previous && run ? percent(run.avg, previous.avg) : null;
  if (avg == null) return null;
  return { avg, low1: percent(run.low1, previous.low1), text: avg === 0 ? 'bez zmian średnio' : `${signed(avg)}% średnio`, sameWorld: Boolean(previous.world && previous.world === run.world) };
}

const sameGraphics = (a, b) => Boolean(a && b && a.renderDistance === b.renderDistance && a.maxFps === b.maxFps && a.vsync === b.vsync);
const mbText = (mb) => (mb >= 1024 ? `${(mb / 1024).toFixed(mb % 1024 ? 1 : 0).replace('.', ',')} GB` : `${mb} MB`);
const TURBO_NAMES = ['C2ME', 'ScalableLux'];

/**
 * What to do after a test – at most three short points from its numbers and from what it ran with:
 * [{ kind: 'tip' | 'info' | 'ok', text, action? }] – action: { type: 'optimize' } („Zoptymalizuj wszystko”) or
 * { type: 'preset', preset } (a graphics preset). Only what the numbers really show: a graphics preset is offered
 * only while the instance still has the settings the test ran with.
 *   ctx.graphics  the instance's graphics settings now ({ renderDistance, maxFps, vsync }, see optimizer.readGraphics)
 *   ctx.refreshHz the monitor's refresh rate · ctx.memoryMb the memory the launcher recommends for the instance
 *   ctx.memoryAuto the memory is already picked by the launcher (no point in telling the player to switch it on)
 *   ctx.turbo     the computer is up to the Turbo mods · ctx.zgc ZGC would fit (lots of memory, cores and mods)
 *   ctx.jvmPreset the flags the instance starts with now
 */
function advice(run, ctx = {}) {
  if (!run) return [];
  if (run.behind) return [{ kind: 'tip', text: 'Okno gry było za innym oknem, a wtedy gra sama zwalnia – ten wynik jest zaniżony. Zrób test jeszcze raz i nie klikaj w tym czasie w inne okna.' }];
  const out = [];
  const g = run.graphics;
  const same = sameGraphics(g, ctx.graphics);
  const hz = ctx.refreshHz ?? null;
  const smooth = Math.max(60, hz ?? 60);
  const capped = Boolean(g && g.vsync === false && g.maxFps && g.maxFps < 260 && run.avg >= g.maxFps * 0.93);
  const synced = Boolean(g?.vsync && hz && Math.abs(run.avg - hz) <= hz * 0.08);
  const fpsText = (v) => String(Math.round(v));

  if (!run.optimization?.length) out.push({ kind: 'tip', text: 'Ten test był bez modów wydajnościowych. „Zoptymalizuj wszystko” doda Sodium, Lithium i resztę zestawu – zwykle to największa różnica.', action: { type: 'optimize' } });
  if (g && ctx.graphics && !same) out.push({ kind: 'info', text: 'Od tego testu zmieniły się ustawienia grafiki – uruchom go jeszcze raz, żeby zobaczyć, co dały.' });

  // The test ran on the weak card of a computer that has a fast one – nothing else costs as many frames.
  const card = run.gpu && ctx.gpus?.length ? judgeGpu(run.gpu, ctx.gpus) : null;
  if (card?.wrong) out.push({ kind: 'tip', text: `Test szedł na zintegrowanej karcie (${card.name}), a komputer ma też ${card.strong}. Ustaw Javie „Wysoka wydajność” – jak, pokazuje Optymalizacja → System → „Wydajna karta graficzna”. To zwykle kilka razy więcej FPS.` });

  // VSync while the game does not keep up with the screen: a frame that misses the screen waits for the next one, so
  // on 60 Hz the game drops straight to 30 FPS, then to 20.
  const vsyncDrop = Boolean(g?.vsync && hz && run.avg < hz * 0.85);
  if (capped) out.push({ kind: 'info', text: `Wynik trzyma się limitu ${g.maxFps} FPS z ustawień grafiki – karta mogłaby więcej. Żeby zobaczyć pełne możliwości, zrób test z grafiką „Maks. FPS” (bez limitu).` });
  else if (synced) out.push({ kind: 'info', text: `VSync trzyma wynik na poziomie odświeżania monitora (${hz} Hz) – tak ma być.` });
  else if (vsyncDrop) out.push({ kind: 'tip', text: `VSync jest włączony, a gra nie nadąża za ekranem (${hz} Hz) – wtedy FPS spada skokami, do ${Math.round(hz / 2)} i ${Math.round(hz / 3)}. Grafika „Zrównoważony” jest bez VSync i zwykle daje tu dużo więcej.`, action: { type: 'preset', preset: 'balanced' } });

  if (vsyncDrop) {
    // the tip above says what helps first
  } else if (run.avg < 30) {
    if (same && g.renderDistance > 6) out.push({ kind: 'tip', text: `Średnio ${fpsText(run.avg)} FPS – gra będzie się wyraźnie przycinać. Grafika „Słaby komputer” (render 6 chunków, najlżejsze efekty) da jej oddech.`, action: { type: 'preset', preset: 'low' } });
    else out.push({ kind: 'tip', text: `Średnio ${fpsText(run.avg)} FPS. Zamknij programy w tle, a laptop podłącz do zasilania – na baterii karta graficzna zwalnia.` });
  } else if (run.avg < 60 && same && g.renderDistance > 8) {
    out.push({ kind: 'tip', text: `Średnio ${fpsText(run.avg)} FPS. Grafika „Maks. FPS” (render 8 chunków, bez cieni i chmur) zwykle daje tu wyraźnie więcej.`, action: { type: 'preset', preset: 'fps' } });
  }

  // Stutters: the slowest frames far below the average – not a weak card, something stops the game for a moment.
  if (run.avg >= 30 && run.low1 < run.avg * 0.35) {
    if (!ctx.memoryAuto && run.memoryMb && ctx.memoryMb && run.memoryMb < ctx.memoryMb - 256) out.push({ kind: 'tip', text: `Dużo przycięć (1% low daleko od średniej), a gra miała tylko ${mbText(run.memoryMb)} pamięci – zalecane jest ${mbText(ctx.memoryMb)}. Włącz „automatycznie” w karcie Pamięć RAM.` });
    else if (ctx.turbo && !run.optimization?.some((n) => TURBO_NAMES.includes(n)) && run.optimization?.length) out.push({ kind: 'tip', text: 'Dużo przycięć (1% low daleko od średniej) – zwykle to wczytywanie terenu. Dodatki Turbo (C2ME, ScalableLux) robią to na wielu rdzeniach: włącz je przy liście modów i zainstaluj.' });
    else if (ctx.zgc && ctx.jvmPreset !== 'zgc') out.push({ kind: 'tip', text: 'Dużo przycięć mimo dobrej średniej. Ustaw flagi Javy na „Zalecane”: na tym komputerze to ZGC, które sprząta pamięć w tle, bez zatrzymywania gry.' });
    else out.push({ kind: 'info', text: 'Dużo przycięć (1% low daleko od średniej) – w pierwszych sekundach gra często jeszcze wczytuje teren. Test 30 s da pewniejszy wynik.' });
  }

  if (!out.some((a) => a.kind === 'tip') && run.low1 >= smooth) {
    const room = same && g.renderDistance <= 8 && run.low1 >= smooth * 1.5;
    out.push({ kind: 'ok', text: `Płynnie – nawet najwolniejsze klatki (1% low: ${fpsText(run.low1)} FPS) nadążają za monitorem.${room ? ' Masz zapas na ładniejszą grafikę i dalszy widok.' : ''}`, ...(room ? { action: { type: 'preset', preset: 'balanced' } } : {}) });
  }
  return out.slice(0, 3);
}

/** Why a test left no result, as the lines the interface shows under „Test nie został ukończony”. */
function failureReasons(reason, { crashed = false, stopped = false } = {}) {
  if (crashed) return ['Gra wyłączyła się w trakcie testu – co się stało, wyjaśnia zakładka Konsola.'];
  if (stopped) return ['Gra została zatrzymana przed końcem pomiaru.'];
  if (reason === 'malformed') return ['Hammer Client zapisał wynik, którego nie da się odczytać. Uruchom test jeszcze raz.'];
  return [
    'Gra została zamknięta, zanim pomiar się skończył – po starcie nie zamykaj jej, zamknie się sama.',
    'Świat się nie wczytał (albo wczytywał się bardzo długo) – otwórz go raz zwykłym „Graj” i spróbuj ponownie.',
  ];
}

module.exports = { clampSeconds, jvmArgs, withBenchmark, resultFile, historyFile, clientMeasures, availability, parseResult, clearResult, takeResult, cleanRun, history, record, compare, advice, failureReasons, MIN_CLIENT, LENGTHS, DEFAULT_SECONDS, MIN_SECONDS, MAX_SECONDS, KEEP };
