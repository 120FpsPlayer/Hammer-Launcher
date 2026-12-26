'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');
const AdmZip = require('adm-zip');
const { culprit, explain, exceptions, suspect } = require('../src/main/crashmod');
const { GameManager } = require('../src/main/launch');
const { tmpDir } = require('./helpers');

/** The head of a real report: „/totemTweaks” typed into the chat of 1.21.4 with Totem Tweaks 1.3.0 (26 December). */
const TOTEM = `---- Minecraft Crash Report ----
// Oops.

Time: 2026-12-26 09:52:41
Description: keyPressed event handler

java.lang.NoSuchMethodError: 'void net.minecraft.class_310.method_18858(java.lang.Runnable)'
\tat knot//net.pathdos.totemtweaks.command.SettingsCommand.run(SettingsCommand.java:27)
\tat knot//net.pathdos.totemtweaks.command.SettingsCommand.lambda$create$0(SettingsCommand.java:16)
\tat knot//com.mojang.brigadier.context.ContextChain.runExecutable(ContextChain.java:73)
\tat knot//net.fabricmc.fabric.impl.command.client.ClientCommandInternals.executeCommand(ClientCommandInternals.java:86)
\tat knot//net.minecraft.class_634.handler$zzl000$fabric-command-api-v2$onSendCommand(class_634.java:3697)
\tat knot//net.minecraft.class_408.method_25404(class_408.java:103)
\tat net.fabricmc.loader.impl.launch.knot.KnotClient.main(KnotClient.java:23)


A detailed walkthrough of the error, its code path and all known details is as follows:
---------------------------------------------------------------------------------------

-- System Details --
Details:
\tMinecraft Version: 1.21.4
\tGL Caps: Using framebuffer using OpenGL 3.2
\tIs Modded: Definitely; Client brand changed to 'fabric'
`;
const report = (body) => `---- Minecraft Crash Report ----\nDescription: Rendering overlay\n\n${body}\n\n\nA detailed walkthrough of the error, its code path and all known details is as follows:\n`;

function jar(file, meta, classes = [], inside = {}) {
  const zip = new AdmZip();
  zip.addFile('fabric.mod.json', Buffer.from(JSON.stringify({ schemaVersion: 1, ...meta })));
  for (const c of classes) zip.addFile(`${c.replace(/\./g, '/')}.class`, Buffer.from('x'));
  for (const [name, data] of Object.entries(inside)) zip.addFile(`META-INF/jars/${name}`, data);
  if (file) zip.writeZip(file);
  return zip.toBuffer();
}

function instance() {
  const dir = tmpDir();
  const mods = path.join(dir, 'mods');
  fs.mkdirSync(mods);
  jar(path.join(mods, 'totemtweaks.jar'), { id: 'totemtweaks', name: 'Totem Tweaks', version: '1.3.0' }, ['net.pathdos.totemtweaks.command.SettingsCommand']);
  jar(path.join(mods, 'bigmod.jar'), { id: 'bigmod', name: 'Big Mod', version: '2.0' }, ['com.big.Main'], { 'tiny.jar': jar(null, { id: 'tiny', version: '1' }, ['org.tiny.Paint']) });
  jar(path.join(mods, 'hammer-client.jar'), { id: 'hammerclient', name: 'Hammer Client', version: '3.0.3' }, ['pl.hammer.client.core.Hud']);
  fs.writeFileSync(path.join(mods, 'broken.jar'), 'not a zip');
  return dir;
}

test('the crash report names the mod: its class, a class packed inside it, or its code in a class of the game', () => {
  const dir = instance();
  assert.deepEqual(culprit(dir, TOTEM), { id: 'totemtweaks', name: 'Totem Tweaks', version: '1.3.0', file: 'totemtweaks.jar', sure: true, game: true });
  assert.deepEqual(culprit(dir, TOTEM.replace(/\n/g, '\r\n')).id, 'totemtweaks', 'Windows line ends');
  const packed = culprit(dir, report('java.lang.IllegalStateException: no\n\tat knot//net.minecraft.class_1.method_2(class_1.java:5)\n\tat knot//org.tiny.Paint.draw(Paint.java:9)'));
  assert.deepEqual([packed.id, packed.sure], ['bigmod', false], 'the mod that brought it along');
  const mixed = culprit(dir, report('java.lang.NullPointerException: x\n\tat java.base/java.util.Objects.requireNonNull(Objects.java:1)\n\tat knot//net.minecraft.class_310.handler$abc000$bigmod$tick(class_310.java:77)\n\tat knot//net.pathdos.totemtweaks.command.SettingsCommand.run(SettingsCommand.java:27)'));
  assert.equal(mixed.id, 'bigmod');
  // the root cause speaks first
  const caused = report('java.lang.RuntimeException: outer\n\tat knot//com.big.Main.a(Main.java:1)\nCaused by: java.lang.NoSuchFieldError: other\n\tat knot//net.pathdos.totemtweaks.command.SettingsCommand.run(SettingsCommand.java:27)\n\t... 12 more');
  assert.deepEqual(exceptions(caused).map((e) => e.type), ['java.lang.NoSuchFieldError', 'java.lang.RuntimeException']);
  assert.deepEqual([culprit(dir, caused).id, culprit(dir, caused).sure, culprit(dir, caused).game], ['totemtweaks', true, false]);
});

test('nobody is accused without a reason', () => {
  const dir = instance();
  const game = report('java.lang.IllegalStateException: no\n\tat knot//net.minecraft.class_1.method_2(class_1.java:5)\n\tat knot//net.minecraft.class_634.handler$zzl000$fabric-command-api-v2$onSendCommand(class_634.java:3697)\n\tat java.base/java.lang.Thread.run(Thread.java:1)');
  assert.equal(suspect(game), null, 'only the game and Fabric’s own code');
  assert.equal(culprit(dir, report('java.lang.Error: x\n\tat knot//com.unknown.Thing.go(Thing.java:1)')), null, 'no jar holds the class');
  for (const text of ['', null, 'no report at all', '---- Minecraft Crash Report ----\nDescription: x', report('')]) assert.equal(culprit(dir, text), null);
  assert.equal(culprit(tmpDir(), TOTEM), null, 'no mods folder');
  // an old Forge game without readable names
  assert.equal(culprit(dir, report('java.lang.NullPointerException\n\tat ave.run(SourceFile:12)')), null);
});

test('the player reads which mod it was – and never that it was the graphics card', async () => {
  const dir = instance();
  const child = new EventEmitter();
  Object.assign(child, { stdout: new PassThrough(), stderr: new PassThrough(), kill() {} });
  const games = new GameManager({ launchFn: async () => child });
  let end;
  games.on('state', (e) => (end = e));
  await games.start({ instance: { id: 'hs', dir, mcVersion: '1.21.4' }, options: {} });
  fs.mkdirSync(path.join(dir, 'crash-reports'));
  fs.writeFileSync(path.join(dir, 'crash-reports', 'crash-2026-12-26_09.52.41-client.txt'), TOTEM);
  child.stdout.write(TOTEM.slice(0, 700)); // (what the game prints arrives in pieces: the file is the whole of it)
  await new Promise((r) => setTimeout(r, 20));
  child.emit('exit', -1, null);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(end.state, 'crashed');
  assert.equal(end.crash.title, 'Zawinił mod „Totem Tweaks”');
  assert.match(end.crash.hints[0], /^Ta wersja moda \(1\.3\.0\) nie pasuje do Minecrafta 1\.21\.4 –/);
  assert.equal('unknown' in end.crash, false);
  assert.doesNotMatch(JSON.stringify(end.crash), /sterownik/);

  const crash = { title: 'x', hints: [], details: ['Rendering overlay'] };
  assert.equal(explain(crash, { id: 'bigmod', name: 'Big Mod', version: '2', sure: false }, '1.21.4').title, 'Najpewniej zawinił mod „Big Mod”');
  const ours = explain(crash, { id: 'hammerclient', name: 'Hammer Client', sure: true, game: true }, '1.21.4');
  assert.equal(ours.title, 'Zawiódł Hammer Client');
  assert.match(ours.hints[0], /Zgłoś błąd/);
});
