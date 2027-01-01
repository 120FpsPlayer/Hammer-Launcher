'use strict';

/**
 * „Programy w tle na bok”: while a game runs, everything else the player has open steps back (src/ps/calm.ps1) – the processor belongs to the game first.
 * What was done is written down before the game goes on, so a closed app, or one that fell over, gives everything back at its next start.
 *
 * Never touched: Windows' own desktop, what one talks or records with, anti-cheats, shops that run the game, and drivers of mice, pads and headsets –
 * a slow Discord or a slow mouse would be worse than a few frames. Browsers and music only step back, they keep their full speed.
 */

const fs = require('node:fs');
const { readJson, writeJson } = require('./store');

const exe = (names) => names.split(/\s*,\s*/).map((n) => `${n}.exe`);
const LEAVE = exe([
  // Windows
  'explorer, dwm, csrss, winlogon, wininit, fontdrvhost, sihost, ctfmon, taskhostw, audiodg, runtimebroker, applicationframehost, shellexperiencehost, startmenuexperiencehost, textinputhost, dllhost, conhost, powershell, cmd, lockapp, logonui, securityhealthsystray, smartscreen, gamebar, gamebarftserver, gamebarpresencewriter, xboxgamebarwidgets, useroobebroker, systemsettings, taskmgr',
  // talking, recording, streaming
  'discord, discordptb, discordcanary, teamspeak, ts3client_win64, teamspeak3, mumble, skype, ms-teams, teams, zoom, guilded, whatsapp, vencord, obs64, obs32, streamlabs obs, streamlabs desktop, xsplit.core, medal, medalencoder, outplayed, overwolf, owlclient, nvidia share, nvcontainer, nvidia overlay, nvidia web helper, nvsphelper64, nvidia app, nvidia broadcast, nvdisplay.container, radeonsoftware, amdow, amdrsserv, amdrssrcext, atieclxx, bandicam, action, voicemod, voicemoddesktop, krisp, steelseriessonar, soundpad, elgato wave link, wavelink, streamdeck, stream deck, camtasia, sharex',
  // shops and what guards games
  'steam, steamservice, gameoverlayui, gameoverlayui64, epicgameslauncher, epicwebhelper, eosoverlayrenderer-win64-shipping, riotclientservices, riotclientux, vgtray, vgc, battle.net, agent, upc, ubisoftconnect, uplaywebcore, eadesktop, eabackgroundservice, easteamproxy, origin, gogalaxy, rockstarservice, launcher, xboxpcapp, gamingservices, easyanticheat, easyanticheat_eos, beservice, bedaisy, faceitclient, faceit, faceitservice, gameguard, xigncode, denuvo, hammer launcher',
  // servers friends play on („Mój serwer” of Hammer Launcher is one)
  'java, javaw, playitd, playit, srcds, cs2server, fxserver',
  // mice, keyboards, pads, sound, clocks of the card, games in VR
  'lghub, lghub_agent, lghub_system_tray, lcore, razer synapse, razer central, razercortex, rzsynapse, razerappengine, icue, corsair.service, steelseriesgg, steelseriesengine, ngenuity, hyperx ngenuity, armourycrate, asus_framework, roccat_swarm, glorious core, wootility, ds4windows, rewasd, joytokey, autohotkey, autohotkeyu64, autohotkey64, x360ce, interception, vigem, nahimicservice, nahimic3, realtekhduniversalservice, rtkauduservice64, sonarpresets, voicemeeter, voicemeeterpro, voicemeeter8, equalizerapo, peace, msiafterburner, rtss, rtsshooksloader64, encoderserver, encoderserver64, fancontrol, hwinfo64, throttlestop, lossless scaling, losslessscaling, vrserver, vrmonitor, vrcompositor, ovrserver_x64, openvr, virtual desktop streamer, presentmon, capframex, parsecd, sunshine, moonlight, teamviewer, anydesk',
].join(', '));
const SOFT = exe('chrome, msedge, firefox, opera, opera_gx, brave, vivaldi, zen, arc, librewolf, waterfox, msedgewebview2, spotify, tidal, deezer, apple music, applemusic, itunes, foobar2000, aimp, vlc, mpc-hc64, mpc-be64, potplayermini64, wmplayer, netflix, cider, youtube music, hammer boost');

/** file: calm.json { list }. ps: sys.ps. */
function createCalm({ file, ps }) {
  const kept = () => [readJson(file, {}).list ?? []].flat();
  let queue = Promise.resolve();
  const inTurn = (fn) => (queue = queue.then(fn, fn));
  /** → how many programs stepped back in all. Called again during a game for what was opened meanwhile. */
  async function on({ pid, exes = [] }) {
    const before = kept();
    const r = await ps('calm', { do: 'on', game: pid, leave: [...LEAVE, ...exes], soft: SOFT, skip: before.map((x) => x.pid), slow: before.length > 0 }, { timeout: 45_000, urgent: !before.length }); // (looked at again in the middle of a game: then the game goes first)
    const list = [...before, ...[r?.list ?? []].flat()];
    writeJson(file, { list });
    return { programs: new Set(list.map((x) => x.name)).size, processes: list.length };
  }
  async function off() {
    const list = kept();
    if (!list.length) return { back: 0 };
    const r = await ps('calm', { do: 'off', list }, { timeout: 45_000, urgent: true });
    fs.rmSync(file, { force: true });
    fs.rmSync(`${file}.bak`, { force: true });
    return { back: [r?.list ?? []].flat().length };
  }
  return { on: (game) => inTurn(() => on(game)), off: () => inTurn(off) };
}

module.exports = { createCalm, LEAVE, SOFT };
