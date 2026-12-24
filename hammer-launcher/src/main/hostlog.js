'use strict';

/**
 * What a Minecraft server says in its console, read for „Mój serwer” (host.js). The words are the game's own and the same
 * from 1.8 to 26.x (the server always speaks English); every line here was seen on real servers of 1.20.1, 1.21.11 and
 * 26.4.1:
 *
 *   [21:53:41] [Server thread/INFO]: Done (9.784s)! For help, type "help"
 *   [21:59:47] [Server thread/INFO]: Obcy joined the game             (26.x puts „System chat: ” before it)
 *   [21:59:55] [Server thread/INFO]: Obcy left the game
 *   [21:58:49] [Server thread/INFO]: Disconnecting Obcy (/127.0.0.1:44442): You are not white-listed on this server!
 *   [21:58:59] [Server thread/INFO]: Disconnecting com.mojang.authlib.GameProfile@38fd9bb7[id=6818…,name=Obcy,…] (/127…): You are not white-listed …
 *   [21:59:47] [User Authenticator #1/INFO]: UUID of player Obcy is 6818c01f-209a-39e0-a712-4b0749ef1165
 *
 * A player can write anything into the chat – it is printed as „<Nick> text”, so a line counts only when the whole
 * message is exactly the game's sentence.
 */

const ANSI = /\x1b\[[0-9;?]*[ -/]*[@-~]/g;
/** „[12:34:56] [Server thread/INFO]: ”, Paper's „[12:34:56 INFO]: ”, Fabric's „[12:34:56] [main/INFO] (Minecraft) ”. */
const HEAD = /^\[(\d{1,2}:\d{2}:\d{2})(?: ([A-Z]+))?\](?: \[([^\]]*?)(?:\/([A-Z]+))?\])?(?: \(([^)]{1,60})\))?:? ?/;
const NAME = '[A-Za-z0-9_]{1,16}';
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

/** The game's own colour codes: Paper 1.12 with Mojang's console settings prints „§eKowal joined the game”. */
const SECTION = /§[0-9a-fk-orx]/gi;
/** One console line without colours and the prompt of Paper's console („> ”). */
const plain = (line) => String(line ?? '').replace(ANSI, '').replace(SECTION, '').replace(/^(?:> ?)+/, '').replace(/[\x00-\x08\x0b-\x1f]/g, '').trimEnd();

/** → { time, level, text } – the message without its header; a line without one (a stack trace) has time null. */
function split(line) {
  const text = plain(line);
  const m = HEAD.exec(text);
  if (!m) return { time: null, level: null, text };
  return { time: m[1], level: m[2] ?? m[4] ?? null, text: text.slice(m[0].length).replace(/^System chat: /, '') };
}

const JOINED = new RegExp(`^(${NAME})(?: \\(formerly known as ${NAME}\\))? joined the game$`);
const LEFT = new RegExp(`^(${NAME}) left the game$`);
const READY = /^Done \(\d+[.,]\d+s\)!/;
const KNOWN = new RegExp(`^UUID of player (${NAME}) is (${UUID})$`);
const DENIED = [
  new RegExp(`^Disconnecting (${NAME}) \\(.*\\): You are not white-?listed on this server!?$`),
  new RegExp(`^Disconnecting com\\.mojang\\.authlib\\.GameProfile@\\w+\\[id=(?:(${UUID})|<null>),name=(${NAME}),.*\\] \\(.*\\): You are not white-?listed on this server!?$`),
];

/**
 * What a line means: { ready: true } | { joined: name } | { left: name } | { denied: name, uuid? } (not on the white
 * list) | { known: name, uuid } | { saved: true } (a save-all is done) | null.
 */
function meaning(line) {
  const { time, text } = split(line);
  if (!time || text.length > 600) return null;
  let m;
  if (READY.test(text)) return { ready: true };
  if ((m = JOINED.exec(text))) return { joined: m[1] };
  if ((m = LEFT.exec(text))) return { left: m[1] };
  if ((m = KNOWN.exec(text))) return { known: m[1], uuid: m[2] };
  if ((m = DENIED[0].exec(text))) return { denied: m[1], uuid: null };
  if ((m = DENIED[1].exec(text))) return { denied: m[2], uuid: m[1] ?? null };
  if (/^Saved the (?:game|world)$/.test(text)) return { saved: true };
  return null;
}

/**
 * Why a server stopped by itself, in one Polish sentence with what to do – read from the end of its console.
 * `port` is the one it was to use. null when nothing known is in there.
 */
const REASONS = [
  [/FAILED TO BIND TO PORT|Address already in use|BindException/i, ({ port }) => `Port ${port} jest zajęty przez inny program – pewnie działa już drugi serwer Minecrafta. Zamknij go albo ustaw tu inny port.`],
  [/Could not reserve enough space|insufficient memory for the Java Runtime|errno=1455|Out of swap space/i, () => 'Komputerowi zabrakło pamięci na serwer. Zamknij inne programy albo ustaw serwerowi mniej pamięci.'],
  [/java\.lang\.OutOfMemoryError/, () => 'Serwerowi skończyła się pamięć. Ustaw mu więcej pamięci w Ustawieniach serwera.'],
  [/UnsupportedClassVersionError|requires running the server with Java/i, () => 'Ten serwer potrzebuje innej wersji Javy. Kliknij „Napraw pliki serwera” w Ustawieniach serwera.'],
  [/Incompatible mods found|Some of your mods are incompatible|Mod resolution encountered an incompatible mod set/i, () => 'Mody się nie zgadzają – któryś nie pasuje do tej wersji albo brakuje mu innego moda. Konsola wymienia, o który chodzi.'],
  [/environment type SERVER|only on the client|has wrong side|client-only/i, () => 'W folderze mods jest mod, który działa tylko w grze, a nie na serwerze. Wyłącz go w zakładce z modami.'],
  [/world was (?:last )?saved (?:in|with|by) a newer version|Cannot (?:load|downgrade)|This server.*newer version of Minecraft|DataVersion.*newer/i, () => 'Ten świat był otwarty w nowszej wersji Minecrafta, a serwer jest starszy. Zmień wersję serwera na nowszą albo przywróć kopię świata.'],
  [/session\.lock|DirectoryLock|already locked|another instance/i, () => 'Świat tego serwera jest otwarty w innym programie – możliwe, że poprzedni serwer jeszcze się zamyka. Poczekaj chwilę i spróbuj ponownie.'],
  [/You need to agree to the EULA/i, () => 'Serwer czeka na zgodę na regulamin Minecrafta (EULA).'],
  [/No space left on device|not enough space on the disk/i, () => 'Na dysku zabrakło miejsca. Zwolnij trochę miejsca i uruchom serwer ponownie.'],
  [/Unable to access jarfile|Invalid or corrupt jarfile|ZipException/i, () => 'Plik serwera jest uszkodzony albo zniknął (czasem zabiera go antywirus). Kliknij „Napraw pliki serwera” w Ustawieniach serwera.'],
];
function explain(lines, { port = 25565 } = {}) {
  const text = lines.map((l) => plain(typeof l === 'string' ? l : l.line)).join('\n');
  for (const [re, say] of REASONS) if (re.test(text)) return say({ port });
  return null;
}

/** The colour of a line in the window's console: 'warn' | 'error' | null. */
const levelOf = (line) => {
  const { level, time, text } = split(line);
  if (level === 'WARN') return 'warn';
  if (level === 'ERROR' || level === 'FATAL') return 'error';
  return !time && /^\s*(?:at |Caused by:|\S+(?:Exception|Error)\b)/.test(text) ? 'error' : null;
};

module.exports = { plain, split, meaning, explain, levelOf, NAME };
