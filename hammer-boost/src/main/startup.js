'use strict';

/**
 * What starts together with Windows. Switched off the way the Task Manager does it (…\StartupApproved): the program and its own entry
 * stay, Windows just does not start it. So it can be switched on again here or in the Task Manager.
 */

const fs = require('node:fs');
const path = require('node:path');

const RUN = 'Software\\Microsoft\\Windows\\CurrentVersion\\Run';
const RUN32 = 'Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Run';
const APPROVED = 'Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved';
const APPROVED_HKLM = { run: `HKLM\\${APPROVED}\\Run`, run32: `HKLM\\${APPROVED}\\Run32`, folder: `HKLM\\${APPROVED}\\StartupFolder` };
const APPROVED_HKCU = { run: `HKCU\\${APPROVED}\\Run`, folder: `HKCU\\${APPROVED}\\StartupFolder` };

const cleanApproved = (v) => (v?.type === 'REG_BINARY' && /^[0-9A-F]{8,48}$/i.test(v.data ?? '') ? { type: 'REG_BINARY', data: v.data } : null);
/** An even first byte = on (that is how Windows reads it); nothing written down = on. */
const isOn = (v) => !v || !(parseInt(v.data?.slice(0, 2), 16) & 1);
const mark = (on, now = Date.now()) => {
  if (on) return { type: 'REG_BINARY', data: '020000000000000000000000' };
  const t = (BigInt(now) + 11644473600000n) * 10000n; // when it was switched off, as Windows counts time
  const b = Buffer.alloc(12);
  b.writeUInt32LE(3, 0);
  b.writeBigUInt64LE(t, 4);
  return { type: 'REG_BINARY', data: b.toString('hex').toUpperCase() };
};
/** The program in a line like „"C:\…\Discord.exe" --start” */
const exeOf = (line) => /^\s*"([^"]+)"/.exec(line)?.[1] ?? /^\s*(.+?\.exe)\b/i.exec(line)?.[1] ?? line.trim();

/** What we can say about programs one meets there: does a player need it at every start? */
const KNOWN = [
  [/onedrive/i, 'Kopia plików w chmurze. Wyłącz, jeśli jej nie używasz.', 'off'],
  [/teams/i, 'Przyda się w szkole i pracy, w grach tylko zajmuje pamięć.', 'off'],
  [/discord/i, 'Otworzysz go sam, kiedy będzie potrzebny.', 'maybe'],
  [/steam/i, 'Odpali się sam razem z grą ze Steama.', 'off'],
  [/epicgames/i, 'Odpali się sam razem z grą z Epica.', 'off'],
  [/riotclient|vanguard|vgtray/i, 'Valorant bez tego nie ruszy.', 'keep'],
  [/spotify/i, 'Otworzysz go sam, kiedy będzie potrzebny.', 'off'],
  [/edge|chrome|opera|brave/i, 'Przeglądarka otworzy się i bez tego.', 'off'],
  [/adobe|creative cloud|ccxprocess/i, 'Aktualizacje Adobe. Do grania niepotrzebne.', 'off'],
  [/securityhealth|defender/i, 'Ochrona Windowsa. Zostaw.', 'keep'],
  [/realtek|rtk|nahimic|audio/i, 'Dźwięk. Lepiej zostaw.', 'keep'],
  [/synapse|razer|icue|corsair|logi|lghub|steelseries|hyperx/i, 'Ustawienia myszy, klawiatury i słuchawek.', 'maybe'],
  [/wallpaper/i, 'Ruchoma tapeta. Potrafi zabrać kilka FPS.', 'off'],
  [/hammer/i, 'Nasze.', 'keep'],
];
const adviceFor = (text) => {
  const k = KNOWN.find(([re]) => re.test(text));
  return k ? { note: k[1], advice: k[2] } : { note: '', advice: 'maybe' };
};

/** reg: createRegistry(); elevate: for entries of all users. env: APPDATA, ProgramData. */
function createStartup({ reg, elevate, env = process.env, now = Date.now }) {
  const folders = () => [
    { where: 'folder', all: false, dir: env.APPDATA && path.join(env.APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup') },
    { where: 'folder', all: true, dir: env.ProgramData && path.join(env.ProgramData, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'StartUp') },
  ].filter((x) => x.dir);
  async function list() {
    const [me, all, all32, okMe, okMeF, ok, ok32, okF] = await Promise.all([`HKCU\\${RUN}`, `HKLM\\${RUN}`, `HKLM\\${RUN32}`, APPROVED_HKCU.run, APPROVED_HKCU.folder, APPROVED_HKLM.run, APPROVED_HKLM.run32, APPROVED_HKLM.folder].map((k) => reg.key(k)));
    const out = [];
    const add = (where, everybody, name, command, approved) => {
      const exe = exeOf(command);
      out.push({ id: `${everybody ? 'all' : 'me'}:${where}:${name}`, where, all: everybody, name, exe, on: isOn(approved), ...adviceFor(`${name} ${exe}`) });
    };
    for (const v of me.values()) add('run', false, v.name, v.data, okMe.get(v.name.toLowerCase()));
    for (const v of all.values()) add('run', true, v.name, v.data, ok.get(v.name.toLowerCase()));
    for (const v of all32.values()) add('run32', true, v.name, v.data, ok32.get(v.name.toLowerCase()));
    for (const f of folders()) {
      let names = [];
      try {
        names = fs.readdirSync(f.dir).filter((n) => /\.(lnk|exe|bat|cmd|vbs|url)$/i.test(n));
      } catch {
        // no such folder
      }
      for (const n of names) add('folder', f.all, n, path.join(f.dir, n), (f.all ? okF : okMeF).get(n.toLowerCase()));
    }
    return out.sort((a, b) => a.name.localeCompare(b.name, 'pl'));
  }
  async function set(id, on) {
    const item = (await list()).find((x) => x.id === id);
    if (!item) throw new Error('Nie ma już takiego wpisu.');
    const value = mark(on, now());
    if (item.all) {
      const r = await elevate([{ do: 'startup', where: item.where, name: item.name, value }]);
      if (r.cancelled) throw Object.assign(new Error(r.why), { code: 'CANCELLED' });
      if (r[0]?.error) throw new Error(r[0].error);
    } else await reg.set(APPROVED_HKCU[item.where], item.name, value);
    return list();
  }
  return { list, set };
}

module.exports = { createStartup, APPROVED_HKLM, APPROVED_HKCU, cleanApproved, isOn, mark, exeOf, adviceFor };
