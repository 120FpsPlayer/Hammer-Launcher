'use strict';

/**
 * Memory and JVM flags – the "make Minecraft run better" part of a launch. The flags follow the Java the game
 * really runs on (Minecraft uses Java 8, 16/17, 21 and – from 26.1 – Java 25):
 *   recommended – the launcher picks for this computer and this Java (smoothFits): generational ZGC, which cleans up while the
 *                 game goes on drawing, or the tuned G1
 *   g1          – G1GC tuned for the game client (short pauses), string deduplication
 *   zgc         – generational ZGC (Java 21+, a heap of 4 GB or more); on an older Java or a smaller heap the tuned G1 runs
 *                 instead (effectivePreset)
 * The tuned presets also let the JIT compile the game's biggest methods and start with the whole heap when the computer has
 * memory to spare (see JIT and initialMemory).
 *
 * Measured on 1 January 2027 (the real game with the Turbo set, a flight over new land at 20 blocks a second, 40 seconds, four
 * processor threads): with G1 12–14 frames took longer than 33 ms on 26.4.1 and 1.21.4 and 3–6 longer than 50 ms – every one of
 * them the cleaner's pause; with ZGC not one, for a few per cent of frames nobody sees. Shenandoah did nearly as well on Java 25,
 * but cost half of the frames on Java 17 (one generation only), so the older games keep G1.
 *   vanilla     – only the memory settings, like the official launcher
 *   custom      – your own flags (memory still set by the launcher unless you add -Xmx yourself)
 * Unknown flags never stop the game: -XX:+IgnoreUnrecognizedVMOptions goes first. Flags a Java version would only
 * warn about are left out for that version. Every set this file can produce (each preset × Java 8, 17, 21, 25 × heaps
 * from 1 to 12 GB × few and many mods) was started on Mojang's own runtimes, once as sent and once without
 * IgnoreUnrecognizedVMOptions: exit code 0 and not one warning – a new flag goes in only after the same check.
 */

const os = require('node:os');

const MB = 1024 * 1024;

/** What can be chosen: for every instance, for all of them in the settings. */
const PRESETS = ['recommended', 'g1', 'zgc', 'vanilla', 'custom'];

/**
 * RAM for the game in MB. Vanilla needs little; mods need more. Never more than half of the computer's RAM
 * (the system, Discord and the browser need the rest) and never more than 12 GB (bigger heaps make GC slower).
 */
function recommendMemory(totalBytes, { modCount = 0, loader = 'vanilla' } = {}) {
  const totalMb = Math.floor(totalBytes / MB);
  let mb;
  if (totalMb <= 4096) mb = 1536;
  else if (totalMb <= 8192) mb = 2560;
  else if (totalMb <= 16384) mb = 4096;
  else mb = 6144;
  if (loader !== 'vanilla') mb = Math.max(mb, 3072) + Math.floor(modCount / 40) * 1024;
  const cap = Math.min(12288, Math.floor(totalMb / 2));
  return Math.max(1024, Math.min(mb, cap)) - (Math.max(1024, Math.min(mb, cap)) % 256);
}

/**
 * RAM for „Słaby komp / laptop”: the mode draws a quarter of the usual terrain, so the game needs less – and on a
 * computer with little memory (the graphics chip in the processor takes its own out of it, too) every gigabyte left
 * to Windows is one it does not swap to the disk. Never more than the usual advice; an instance with a big modpack
 * keeps that advice – mods need their room whatever the settings are.
 */
function weakMemory(totalBytes, { modCount = 0, loader = 'vanilla' } = {}) {
  const usual = recommendMemory(totalBytes, { modCount, loader });
  if (modCount >= 80) return usual;
  const totalMb = Math.floor(totalBytes / MB);
  return Math.min(usual, totalMb <= 8192 ? 2560 : totalMb <= 16384 ? 3072 : 4096);
}

const BASE = ['-XX:+IgnoreUnrecognizedVMOptions', '-Dfile.encoding=UTF-8', '-Dstdout.encoding=UTF-8'];

const RECOMMENDED = [
  '-XX:+UseG1GC',
  '-XX:+ParallelRefProcEnabled',
  '-XX:MaxGCPauseMillis=37',
  '-XX:+UnlockExperimentalVMOptions',
  '-XX:+UnlockDiagnosticVMOptions',
  '-XX:+DisableExplicitGC',
  '-XX:G1NewSizePercent=23',
  '-XX:G1MaxNewSizePercent=40',
  '-XX:G1HeapRegionSize=16M',
  '-XX:G1ReservePercent=20',
  '-XX:G1HeapWastePercent=5',
  '-XX:G1MixedGCCountTarget=3',
  '-XX:InitiatingHeapOccupancyPercent=20',
  '-XX:G1MixedGCLiveThresholdPercent=90',
  '-XX:SurvivorRatio=32',
  '-XX:MaxTenuringThreshold=1',
  '-XX:+PerfDisableSharedMem',
  '-XX:+UseStringDeduplication',
  '-XX:+UseFastUnorderedTimeStamps',
  '-XX:+OmitStackTraceInFastThrow',
];

// (string deduplication works with ZGC since Java 18 – the game holds the same block and item names thousands of times)
const ZGC = ['-XX:+UseZGC', '-XX:+ZGenerational', '-XX:+DisableExplicitGC', '-XX:+PerfDisableSharedMem', '-XX:+UseStringDeduplication', '-XX:+OmitStackTraceInFastThrow'];

/** Generational ZGC came with Java 21; the older ZGC stalls on the game's allocation rate, so G1 is used there. */
const zgcSupported = (javaMajor) => javaMajor >= 21;

/**
 * The smallest heap ZGC is used with, in MB. ZGC cleans up while the game keeps running, so it needs spare room to
 * allocate into meanwhile; on a small heap the game runs out of that room and every thread waits („allocation
 * stall” – a long freeze). G1 copes with small heaps much better.
 */
const ZGC_MIN_MB = 4096;

/** … and with many mods that much more for every forty of them (MB): what they load stays in the memory for good, and ZGC needs its room beside it. */
const ZGC_PER_40_MODS = 512;

/** ZGC works beside the game on threads of its own: with fewer than this it would take them from the game. */
const ZGC_MIN_THREADS = 6;

/** Before Windows 10 1803 (build 17134) ZGC cannot get its memory and Java would not start at all. */
function windowsTooOld(platform, release) {
  const build = /^10\.0\.(\d+)/.exec(String(release ?? ''));
  return platform === 'win32' && (!build || Number(build[1]) < 17134);
}

/** Does „Zalecane” clean up with ZGC here? cpuCores null: a computer nobody knows – the tuned G1. */
function smoothFits({ javaMajor = 21, memoryMb = null, cpuCores = null, modCount = 0, platform = process.platform, release = os.release() } = {}) {
  return zgcSupported(javaMajor) && memoryMb != null && memoryMb >= ZGC_MIN_MB + Math.floor(modCount / 40) * ZGC_PER_40_MODS && cpuCores != null && cpuCores >= ZGC_MIN_THREADS && !windowsTooOld(platform, release);
}

/**
 * The cleaner that really runs: 'zgc', 'g1', 'vanilla' or 'custom'. „Zalecane” is whatever suits the computer; ZGC on a Java without
 * generational ZGC – or, when the heap is known, on one smaller than ZGC_MIN_MB – falls back to the tuned G1.
 */
function effectivePreset(preset, javaMajor = 21, memoryMb = null, computer = {}) {
  if (preset === 'vanilla' || preset === 'custom' || preset === 'g1') return preset;
  if (preset === 'zgc') return !zgcSupported(javaMajor) || (memoryMb != null && memoryMb < ZGC_MIN_MB) || windowsTooOld(computer.platform ?? process.platform, computer.release ?? os.release()) ? 'g1' : 'zgc';
  return smoothFits({ javaMajor, memoryMb, ...computer }) ? 'zgc' : 'g1';
}

/** G1 flags for one Java version and heap size. */
function g1Flags({ javaMajor = 21, memoryMb = 4096 } = {}) {
  // Big regions keep the game's large buffers out of the slow "humongous" path; a small heap needs smaller ones.
  const region = memoryMb < 3072 ? '8M' : '16M';
  return RECOMMENDED.map((flag) => (flag.startsWith('-XX:G1HeapRegionSize=') ? `-XX:G1HeapRegionSize=${region}` : flag)).filter((flag) => javaMajor > 8 || flag !== '-XX:+UseFastUnorderedTimeStamps'); // that one does not exist in Java 8
}

/** ZGC flags: -XX:+ZGenerational only on Java 21 and 22 – later it is the only mode and the flag prints a warning. */
function zgcFlags({ javaMajor = 21 } = {}) {
  return ZGC.filter((flag) => flag !== '-XX:+ZGenerational' || javaMajor <= 22);
}

/**
 * The JIT compiler: by default Java never compiles a method longer than 8000 bytes of bytecode – such methods of the
 * game and of mods (world generation, rendering, big mixins) would run interpreted, slowly, for the whole session.
 * These let the optimising compiler take them and work on bigger pieces of code at once. Every flag exists in
 * Java 8–25 (NodeLimitFudgeFactor must stay within 2–40% of MaxNodeLimit: 8000 of 240000 is 3.3%).
 */
const JIT = ['-XX:-DontCompileHugeMethods', '-XX:MaxNodeLimit=240000', '-XX:NodeLimitFudgeFactor=8000'];

/**
 * Flags that help with any garbage collector. MetaspaceSize: Java begins with 20 MB for the classes it has loaded and cleans the
 * whole memory every time that is full – the game with mods loads 150 MB of them, which was a dozen pauses while it starts.
 */
function commonFlags({ javaMajor = 21, modCount = 0 } = {}) {
  const out = [...JIT, '-XX:MetaspaceSize=256M'];
  // Java 25: object headers shrink from 12 to 8 bytes – less memory for the game's millions of small objects.
  if (javaMajor >= 25) out.push('-XX:+UseCompactObjectHeaders');
  // Many mods = a lot of compiled code. When the code cache (240 MB by default) fills up, Java stops compiling
  // and the game gets slow for good. The space is only reserved, not used up front.
  if (modCount >= 150) out.push('-XX:ReservedCodeCacheSize=512M');
  else if (modCount >= 40) out.push('-XX:ReservedCodeCacheSize=400M');
  return out;
}

/**
 * The heap the game starts with (-Xms), in MB. With the tuned flags on a computer with memory to spare it is the
 * whole heap: Java then never stops to grow it in the middle of a game (every growth is a short stutter) and the
 * garbage collector plans with its full size from the first second. Memory is only reserved up front – Windows
 * hands the pages over as the game fills them. On computers with less than 12 GB (and with own flags) half, so the
 * game takes no more than it needs; „Domyślne Mojang” sets none, like the official launcher.
 */
function initialMemory({ preset = 'g1', maxMemory, totalMem }) {
  if (preset === 'vanilla') return undefined;
  const half = Math.max(512, Math.floor(maxMemory / 2 / 256) * 256);
  // A "12 GB" or "16 GB" computer reports a little less – hence 11.5.
  return ['recommended', 'g1', 'zgc'].includes(preset) && totalMem / 1024 ** 3 >= 11.5 ? maxMemory : Math.min(half, maxMemory);
}

/** Splits a flags string the way a shell would (quotes keep spaces). */
function splitArgs(text) {
  const out = [];
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let m;
  while ((m = re.exec(String(text ?? '')))) out.push(m[1] ?? m[2] ?? m[3]);
  return out;
}

/**
 * The extra JVM arguments for a launch (memory goes through minMemory / maxMemory of the launch options).
 * javaMajor: the Java the game starts with; memoryMb: the heap; modCount: enabled mods (for the code cache); cpuCores: the
 * processor's threads (left out: a computer nobody knows, „Zalecane” is the tuned G1).
 */
function jvmArgs({ preset = 'recommended', custom = '', javaMajor = 21, memoryMb = 4096, modCount = 0, cpuCores = null, platform = process.platform, release = os.release() } = {}) {
  const real = effectivePreset(preset, javaMajor, memoryMb, { cpuCores, modCount, platform, release });
  if (real === 'vanilla') return [...BASE];
  if (real === 'custom') return [...BASE, ...splitArgs(custom).filter((a) => !/^-Xm[sx]/i.test(a))];
  return [...BASE, ...(real === 'zgc' ? zgcFlags({ javaMajor }) : g1Flags({ javaMajor, memoryMb })), ...commonFlags({ javaMajor, modCount })];
}

/** Custom flags may set the memory themselves (-Xmx6G) – then the launcher leaves it alone. */
function memoryFromCustom(custom) {
  const m = /-Xmx(\d+)([gGmM])/.exec(String(custom ?? ''));
  if (!m) return null;
  return m[2].toLowerCase() === 'g' ? Number(m[1]) * 1024 : Number(m[1]);
}

module.exports = { recommendMemory, weakMemory, initialMemory, jvmArgs, effectivePreset, smoothFits, zgcSupported, splitArgs, memoryFromCustom, PRESETS, RECOMMENDED, ZGC, ZGC_MIN_MB, ZGC_MIN_THREADS, JIT };
