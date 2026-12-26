'use strict';

/**
 * Which mod closed the game? The crash report says it in a language nobody but a programmer reads: the classes that were running when
 * it happened, the last one first. The first of them that is neither Java's, the game's nor a loader's belongs to somebody – and the
 * jars in mods/ know to whom. Players take a crash for a fault of the launcher or of their graphics card, so the launcher names the mod.
 * (26 December: „/totemTweaks” closed the game on 1.21.4 – Totem Tweaks 1.3.0 calls a method this version does not have.)
 */

const fs = require('node:fs');
const path = require('node:path');
const AdmZip = require('adm-zip');
const { readJarMeta } = require('./jarmeta');

/** Java, the game, the loaders and what they bring along: nobody's mod. */
const COMMON = /^(?:java|javax|jdk|sun|com\.sun|com\.mojang|net\.minecraft|net\.fabricmc|org\.quiltmc|net\.minecraftforge|net\.neoforged|cpw\.mods|org\.spongepowered|com\.llamalad7|org\.lwjgl|io\.netty|it\.unimi|com\.google|org\.apache|org\.slf4j|org\.joml|oshi|org\.objectweb|kotlin|kotlinx|scala|joptsimple|com\.ibm)\./;
/** Code a mod put into a class of the game carries the mod's id: handler$abc000$modid$name. */
const MIXED_IN = /\$[a-z]{3}\d{3}\$([a-z][a-z0-9_-]+)\$/;
/** Errors of a mod made for another version: what it calls is not there. */
const MISSING = /^java\.lang\.(?:NoSuchMethodError|NoSuchFieldError|NoClassDefFoundError|ClassNotFoundException|AbstractMethodError|IncompatibleClassChangeError|IllegalAccessError)$/;

/** The exceptions at the head of a crash report, the root cause first: [{ type, message, frames: [{ cls, method }] }]. */
function exceptions(report) {
  const head = /^Description: .*\n([\s\S]*?)(?:\n\s*\n\s*A detailed walkthrough|\n-- |$(?![\s\S]))/m.exec(String(report ?? '').replace(/\r/g, ''))?.[1] ?? '';
  const out = [];
  for (const line of head.split('\n')) {
    const frame = /^\s+at (?:[^\s(]*\/)?([\w.$]+)\.([\w$<>-]+)\(/.exec(line);
    if (frame) out.at(-1)?.frames.push({ cls: frame[1], method: frame[2] });
    else {
      const e = /^(?:Caused by: )?((?:[\w$]+\.)+[\w$]+)(?:: (.*))?$/.exec(line);
      if (e) out.push({ type: e[1], message: e[2] ?? '', frames: [] });
    }
  }
  return out.reverse();
}

/** Whose code was running: { cls } or { id } of the first foreign one, and `sure` – it asked for something that is not there itself. */
function suspect(report) {
  for (const e of exceptions(report)) {
    const at = e.frames.findIndex((f) => !COMMON.test(f.cls) && f.cls.includes('.'));
    const mixed = e.frames.findIndex((f) => COMMON.test(f.cls) && MIXED_IN.test(f.method) && !/^fabric-/.test(MIXED_IN.exec(f.method)[1]));
    if (at < 0 && mixed < 0) continue;
    const own = at >= 0 && (mixed < 0 || at < mixed);
    const first = own ? at : mixed;
    const top = e.frames.findIndex((f) => !/^(?:java|javax|jdk|sun)\./.test(f.cls));
    const sure = MISSING.test(e.type) && first === top;
    return { ...(own ? { cls: e.frames[first].cls } : { id: MIXED_IN.exec(e.frames[first].method)[1] }), sure, game: sure && /net[./]minecraft[./]|\bclass_\d+|\bmethod_\d+|\bfield_\d+/.test(e.message) };
  }
  return null;
}

/** Does this jar – or one packed inside it – hold the class? */
function holds(file, entry, depth = 0) {
  try {
    const zip = new AdmZip(file);
    if (zip.getEntry(entry)) return true;
    return depth < 2 && zip.getEntries().some((e) => /^META-INF\/(?:jars|jarjar)\/[^/]+\.jar$/.test(e.entryName) && holds(e.getData(), entry, depth + 1));
  } catch {
    return false; // not a jar, or a damaged one
  }
}

/** The mod of this instance that the crash report points at: { id, name, version, file, sure, game } or null. */
function culprit(dir, report) {
  const found = suspect(report);
  if (!found) return null;
  const folder = path.join(dir, 'mods');
  let files;
  try {
    files = fs.readdirSync(folder).filter((f) => /\.jar$/i.test(f));
  } catch {
    return null;
  }
  const entry = found.cls && `${found.cls.replace(/\./g, '/')}.class`;
  for (const file of files) {
    const full = path.join(folder, file);
    if (entry && !holds(full, entry)) continue;
    const meta = readJarMeta(full);
    if (!entry && !(meta?.id && [meta.id, ...(meta.provides ?? [])].includes(found.id))) continue;
    const text = (x, max) => String(x ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
    return { id: meta?.id ?? null, name: text(meta?.name, 60) || file.replace(/\.jar$/i, ''), version: text(meta?.version, 40) || null, file, sure: found.sure, game: found.game };
  }
  return null;
}

/** The launcher's explanation with the mod named in it – for a crash nothing else explains (crash.js). */
function explain(crash, mod, mcVersion) {
  if (mod.id === 'hammerclient') return { ...crash, title: 'Zawiódł Hammer Client', hints: ['To nasz błąd, nie Twojego komputera. Kliknij „Zgłoś błąd” – dostaniemy log i to naprawimy.'], mod: mod.id };
  return {
    ...crash,
    title: mod.sure ? `Zawinił mod „${mod.name}”` : `Najpewniej zawinił mod „${mod.name}”`,
    hints: [
      mod.game ? `Ta wersja moda (${mod.version ?? mod.file}) nie pasuje do Minecrafta ${mcVersion} – z Twoim komputerem wszystko jest w porządku.` : 'To nie wina Twojego komputera ani karty graficznej – gra zamknęła się w kodzie tego moda.',
      'Zaktualizuj go w zakładce Mody. Gdy nie ma nowszej wersji albo to nic nie daje: Mody → Przeglądaj → „Wersje i opis” i wybierz starszą.',
      'Szybko i na pewno: wyłącz ten mod przełącznikiem w zakładce Mody.',
    ],
    mod: mod.id ?? mod.name,
  };
}

module.exports = { exceptions, suspect, culprit, explain };
