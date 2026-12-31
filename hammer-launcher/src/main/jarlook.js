'use strict';

/**
 * „Skaner modów” (modscan.js): a quick look into a jar for a small, known set of bad signs. No antivirus – it knows only what is written
 * here, all of it public knowledge about the thieves that have gone round in Minecraft mods; a clever new one passes. So it never says „safe”.
 *
 * Two rules keep it honest: a sign of level 'danger' is something no real mod does (checked against hundreds of the most downloaded mods of
 * Modrinth – no false alarm; run the check again after a change to a rule), and everything that a real mod MAY do is only a 'note' – shown beside a file nobody
 * knows, never an alarm.
 *
 *   danger  fractureiser   the virus of June 2023: its addresses and names, or the way it calls its second part
 *           hidden         a class name (or an address, next to code that loads other code) written letter by letter, so that nobody finds it
 *           tokens         looks into the place where Discord (and Chrome) keep the sign-in: „Local Storage\leveldb”
 *           session        reads the Minecraft sign-in in the same class that knows a Discord webhook
 *           passwords      looks for a browser's saved passwords or cookies, or a wallet of a cryptocurrency
 *           powershell     has PowerShell (or a script packed inside) download something
 *           autostart      writes itself into what starts with Windows
 *   note    program        a program or a script for Windows (.exe, .bat, .ps1 …) packed inside – some honest mods have one, too
 *           webhook        can write to a Discord channel
 */

const zlib = require('node:zlib');

/** Counted up with every change to a rule: what was looked at with the old ones is looked at again. */
const RULES = 1;
const MAX_ENTRY = 24 * 1024 * 1024; // one class or packed jar – more is no class (and no trap made of zeros)
const MAX_ALL = 1024 * 1024 * 1024;
const DEEP = 3; // jars in jars in jars
const SLICE_MS = 10; // so long at a time, then the launcher's window has its turn

const LEVEL = { fractureiser: 'danger', hidden: 'danger', tokens: 'danger', session: 'danger', passwords: 'danger', powershell: 'danger', autostart: 'danger', program: 'note', webhook: 'note' };

/** Every rule begins with one of these words – a class without any of them is done with at once. */
const WORDS = /webhooks|leveldb|User Data|exodus\.wallet|Electrum\\+wallets|powershell|CurrentVersion\\+Run|Programs\\+Startup|85\.217\.144\.130|skyrage\.de|files-8ie\.pages\.dev|nekoclient|nekoinjector|libWebGL64|\(Ljava\/lang\/String;Ljava\/lang\/String;ILjava\/lang\/String;\)V/i;
const WEBHOOK = /discord(?:app)?\.com\/api\/(?:v\d+\/)?webhooks/i;
/** The Minecraft sign-in, as mods for Fabric, Forge and the old versions call it. */
const SIGN_IN = /\b(?:getAccessToken|method_1674|m_92547_|func_148254_d|func_111286_b|getSessionID)\b/;
const DOWNLOADS = /DownloadFile|DownloadString|DownloadData|Invoke-WebRequest|Start-BitsTransfer/i;
const SCRIPT = /\.(?:bat|cmd|ps1|vbs|vbe|js|jse|wsf|hta)$/;

/** 'h' 't' 't' 'p' (or 'j' 'a' 'v' 'a') put into an array one letter after another: dup, the place, the letter, store – as bytes and as chars. */
const letters = (word, store) => Buffer.from([...word].flatMap((c, i) => [0x59, 0x03 + i, 0x10, c.charCodeAt(0), store]));
const [HIDDEN_CLASS, HIDDEN_ADDRESS] = ['java', 'http'].map((w) => [letters(w, 0x54), letters(w, 0x55)]);

/** What one class – or a script packed inside – shows: [sign, …]. */
function lookClass(bytes, { script = false } = {}) {
  const signs = [];
  const text = bytes.latin1Slice();
  const spelled = (words) => !script && words.some((w) => bytes.includes(w));
  // (an address alone is no sign: Axiom spells the one of its own licence so – it is one with code that loads other code)
  if (spelled(HIDDEN_CLASS) || (text.includes('ClassLoader') && text.includes('java/lang/reflect/Method') && spelled(HIDDEN_ADDRESS))) signs.push('hidden');
  if (!WORDS.test(text) && !script) return signs;
  if (/85\.217\.144\.130|skyrage\.de|files-8ie\.pages\.dev|dev[./]neko[./]neko(?:client|injector)|libWebGL64\.jar/i.test(text)) signs.push('fractureiser');
  // its first part, as the code it leaves in a mod's own class: a class loader made by its name, an address in four parts, a method called by its name
  if (text.includes('(Ljava/lang/String;Ljava/lang/String;ILjava/lang/String;)V') && text.includes('(Ljava/lang/String;ZLjava/lang/ClassLoader;)Ljava/lang/Class;') && text.includes('java/lang/reflect/Constructor') && text.includes('java/lang/reflect/Method') && text.includes('java/net/URL') && text.includes('([B)V')) signs.push('fractureiser');
  if (/Local Storage[\\/]+leveldb/i.test(text)) signs.push('tokens');
  if (WEBHOOK.test(text)) signs.push(SIGN_IN.test(text) ? 'session' : 'webhook');
  if ((/User Data/.test(text) && /Login Data|Local State|\\+Cookies/.test(text)) || /exodus\.wallet|Electrum\\+wallets/i.test(text)) signs.push('passwords');
  if ((script || /powershell/i.test(text)) && DOWNLOADS.test(text)) signs.push('powershell'); // (only running it is no sign: FancyMenu asks it what song is playing)
  if (/CurrentVersion\\+Run\b|Programs\\+Startup/i.test(text)) signs.push('autostart');
  return [...new Set(signs)];
}

/** The files of a zip: [{ name, method, size, packed, at }] – null when it is none we can read. */
function entriesOf(buf) {
  let end = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 66_000); i -= 1) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      end = i;
      break;
    }
  }
  if (end < 0) return null;
  const out = [];
  let at = buf.readUInt32LE(end + 16);
  while (at + 46 <= buf.length && buf.readUInt32LE(at) === 0x02014b50) {
    const name = buf.readUInt16LE(at + 28);
    out.push({ name: buf.toString('utf8', at + 46, at + 46 + name), method: buf.readUInt16LE(at + 10), packed: buf.readUInt32LE(at + 20), size: buf.readUInt32LE(at + 24), at: buf.readUInt32LE(at + 42) });
    at += 46 + name + buf.readUInt16LE(at + 30) + buf.readUInt16LE(at + 32);
  }
  return out;
}
function dataOf(buf, e) {
  if (e.at + 30 > buf.length || buf.readUInt32LE(e.at) !== 0x04034b50) return null;
  const from = e.at + 30 + buf.readUInt16LE(e.at + 26) + buf.readUInt16LE(e.at + 28);
  const raw = buf.subarray(from, from + e.packed);
  try {
    return e.method === 0 ? raw : e.method === 8 ? zlib.inflateRawSync(raw, { maxOutputLength: MAX_ENTRY }) : null;
  } catch {
    return null; // damaged, or far bigger than it says: the game would not read it either
  }
}

/**
 * Looks through a jar: { signs: [{ id, level, where }], readable } – each sign once, with the first place it was found. Gives the turn away every few
 * milliseconds, so a folder of a hundred mods never holds the window.
 */
async function lookIntoJar(bytes, { turn = () => new Promise((r) => setImmediate(r)), sliceMs = SLICE_MS } = {}) {
  const found = new Map();
  const add = (id, where) => found.has(id) || found.set(id, { id, level: LEVEL[id], where });
  let slice = Date.now();
  let all = 0;
  const rest = async () => {
    if (Date.now() - slice < sliceMs) return;
    await turn();
    slice = Date.now();
  };
  async function walk(buf, inside, depth) {
    const entries = entriesOf(buf);
    if (!entries) return false;
    for (const e of entries) {
      const name = e.name.toLowerCase();
      const where = `${inside}${e.name}`;
      const isScript = SCRIPT.test(name);
      if (/\.(?:exe|scr|lnk)$/.test(name) || (isScript && !/\.js$/.test(name))) add('program', where);
      const isClass = /\.class\/?$/.test(name); // („x.class/” – a trick to hide a class from programs that look for names)
      const isJar = /\.(?:jar|zip)$/.test(name) && depth < DEEP;
      if ((!isClass && !isJar && !isScript) || all > MAX_ALL) continue;
      const data = dataOf(buf, e);
      if (!data) continue;
      all += data.length;
      if (isJar) await walk(data, `${where} → `, depth + 1);
      else if (isScript || (data.length > 4 && data.readUInt32BE(0) === 0xcafebabe)) for (const id of lookClass(data, { script: isScript })) add(id, where);
      await rest();
    }
    return true;
  }
  const readable = await walk(bytes, '', 0);
  return { signs: [...found.values()].sort((a, b) => (a.level === 'danger' ? 0 : 1) - (b.level === 'danger' ? 0 : 1)), readable };
}

module.exports = { lookIntoJar, lookClass, RULES, LEVEL };
