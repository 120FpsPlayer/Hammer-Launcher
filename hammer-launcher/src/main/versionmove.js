'use strict';

/**
 * Nowa wersja gry w instancji: mods made for the old Minecraft stop the new one from starting (Fabric refuses a mod
 * for another game version, or the game crashes). Before the first start on the new version every switched-on mod
 * is matched to it:
 *   - a mod Modrinth knows with a build for the new game version and loader → replaced by that build, through a
 *     restore point (updates.js) – „Cofnij ostatnią aktualizację” in the Mods tab brings the old files back,
 *   - a mod whose file is already that build (one jar for several versions) → stays,
 *   - a mod with no build for the new version, one Modrinth does not know (copied in by hand) or one whose new build
 *     could not be downloaded → switched off (".disabled", never deleted) and named to the player.
 * Hammer Client's own jar is the launcher's business (hammerclient.js – it swaps the jar per version) and is left
 * alone, like mods the player had switched off. Resource packs and shader packs stay: an older pack still loads.
 *
 * The instance remembers where its files came from (`contentFrom`, "<mc>|<loader>", set by instances.update when the
 * version or loader changes); launch runs this once and then forgets it. Without Modrinth (no connection) it throws –
 * the start is refused with a clear message and tried again next time, rather than a game that cannot start.
 */

const { loadersFor } = require('./modrinth');
const { FILE: HAMMER_CLIENT_JAR } = require('./hammerclient');

const keyOf = (instance) => `${instance.mcVersion}|${instance.loader}`;

/** True when the files of the instance were made for another game version or loader than it has now. */
function needsMatching(instance) {
  return Boolean(instance?.contentFrom) && instance.contentFrom !== keyOf(instance) && instance.loader !== 'vanilla';
}

/**
 * Matches the mods of `instance` to its game version. Returns { updated: [titles], disabled: [titles], point }:
 * `point` is the restore point of the replaced files (null when nothing was replaced).
 */
async function matchMods({ content, modrinth, updates, instance, onProgress, now }) {
  await Promise.resolve()
    .then(() => content.identify?.(instance, 'mod'))
    .catch(() => null); // names and Modrinth links for files copied in by hand – best effort
  const mods = content.list(instance, 'mod').filter((m) => m.enabled && m.file !== HAMMER_CLIENT_JAR);
  if (!mods.length) return { updated: [], disabled: [], point: null };
  onProgress?.({ label: `Dopasowanie modów do Minecrafta ${instance.mcVersion}`, done: 0, total: mods.length });
  const hashes = [...new Set(mods.map((m) => m.sha1).filter(Boolean))];
  // Throws without a connection: nothing has been touched yet.
  const latest = await modrinth.updates(hashes, { loaders: loadersFor('mod', instance.loader, instance.mcVersion), gameVersions: [instance.mcVersion] });
  const replace = [];
  const off = [];
  for (const m of mods) {
    const build = m.sha1 ? latest[m.sha1] : null;
    if (!build) off.push(m);
    else if (!(build.files ?? []).some((f) => f.hashes?.sha1 === m.sha1)) replace.push({ type: 'mod', file: m.file, title: m.title, current: m.versionNumber, latest: { id: build.id, versionNumber: build.version_number } });
  }
  let point = null;
  const updated = [];
  if (replace.length) {
    const res = await updates.apply(instance, replace, { onProgress, now });
    point = res.point;
    const done = new Set(res.updated.map((u) => u.file));
    for (const r of replace) {
      if (done.has(r.file)) updated.push(r.title);
      else off.push(mods.find((m) => m.file === r.file)); // still the old build – it must not start with the new game
    }
  }
  const disabled = [];
  for (const m of off) {
    try {
      content.setEnabled(instance, 'mod', m.file, false);
      disabled.push(m.title);
    } catch {
      // a file that cannot be renamed (open elsewhere) – the game will name it if it gets in the way
    }
  }
  onProgress?.({ label: `Dopasowanie modów do Minecrafta ${instance.mcVersion}`, done: mods.length, total: mods.length });
  return { updated, disabled, point };
}

/** One line for the player about what matchMods did – null when nothing changed. */
function summary(result, mcVersion) {
  const parts = [];
  if (result.updated.length) parts.push(`zaktualizowano ${result.updated.length} ${result.updated.length === 1 ? 'mod' : result.updated.length % 10 >= 2 && result.updated.length % 10 <= 4 && (result.updated.length % 100 < 12 || result.updated.length % 100 > 14) ? 'mody' : 'modów'}`);
  if (result.disabled.length) {
    const names = result.disabled.slice(0, 4).join(', ') + (result.disabled.length > 4 ? ` i ${result.disabled.length - 4} innych` : '');
    parts.push(`wyłączono ${names} – nie mają wersji na Minecrafta ${mcVersion} (włączysz je w zakładce Mody, gdy się pojawią)`);
  }
  return parts.length ? `Mody dopasowane do Minecrafta ${mcVersion}: ${parts.join('; ')}.` : null;
}

module.exports = { matchMods, needsMatching, summary, keyOf };
