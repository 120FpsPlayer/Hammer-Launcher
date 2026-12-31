'use strict';

/**
 * Writes src/renderer/js/icons.js: the same icons as Hammer Launcher's – filled ones from Font Awesome Free (CC BY 4.0) and the light line ones of the
 * rail (24×24, a stroke of 2), drawn by us.      node scripts/gen-icons.js
 */

const fs = require('node:fs');
const path = require('node:path');

const FA = path.join(path.dirname(require.resolve('@fortawesome/fontawesome-free/package.json')), 'svgs', 'solid');
const FILLED = {
  start: 'rocket', games: 'gamepad', tweaks: 'sliders', ping: 'signal', clean: 'broom', fps: 'gauge-high', history: 'clock-rotate-left', settings: 'gear', bolt: 'bolt', play: 'play', check: 'check', close: 'xmark', plus: 'plus', down: 'chevron-down', back: 'chevron-left',
  monitor: 'desktop', mouse: 'computer-mouse', net: 'ethernet', wifi: 'wifi', ram: 'memory', gpu: 'fan', disk: 'hard-drive', battery: 'battery-half', shield: 'shield-halved', power: 'power-off', rocket: 'rocket', globe: 'globe', warning: 'triangle-exclamation', home: 'house', route: 'route', server: 'server', cpu: 'microchip', info: 'circle-info', copy: 'copy', refresh: 'arrows-rotate', trash: 'trash-can', undo: 'arrow-rotate-left', volume: 'volume-high', 'volume-off': 'volume-xmark', eye: 'eye', link: 'arrow-up-right-from-square', folder: 'folder-open', hammer: 'hammer', myth: 'ban', image: 'image', bulb: 'lightbulb', programs: 'layer-group',
};
const LINES = {
  start: ['M12 3c3.4 2.6 5 6 5 9.6L14.6 16H9.4L7 12.6C7 9 8.600 5.600 12 3z', 'M12 8.400a1.500 1.500 0 1 0 0 3 1.500 1.500 0 0 0 0-3z', 'M7.200 12.400L4.500 15.200V19l4-2.400M16.800 12.400l2.700 2.800V19l-4-2.400M12 18.500V21'],
  games: ['M7.500 7h9a5 5 0 0 1 4.900 4l.8 4.500a2.500 2.500 0 0 1-4.400 2L15.700 15H8.300l-2.100 2.500a2.500 2.500 0 0 1-4.400-2L2.600 11a5 5 0 0 1 4.900-4z', 'M8 9.600v3M6.500 11.100h3M15.300 10h.01M17.400 12h.01'],
  tweaks: ['M5 4v7M5 15v5M12 4v3M12 11v9M19 4v9M19 17v3', 'M3 13h4M10 9h4M17 15h4'],
  ping: ['M3 12h4l2.600-6.500 4.300 13L16.600 12H21'],
  clean: ['M11 4l1.900 5.100L18 11l-5.100 1.900L11 18l-1.900-5.100L4 11l5.100-1.900z', 'M19 3.500v4M17 5.500h4M18.500 16.500v4M16.500 18.500h4'],
  fps: ['M4.500 17.500a9 9 0 1 1 15 0', 'M12 14l4-5.500', 'M12 14h.01'],
  history: ['M4 5v5h5', 'M4.600 10A8 8 0 1 1 4 14', 'M12 8.500V13l3 1.800'],
  settings: ['M12 8.800a3.200 3.200 0 1 0 0 6.400 3.200 3.200 0 0 0 0-6.400z', 'M12 3v3M12 18v3M3 12h3M18 12h3M5.600 5.600l2.100 2.100M16.300 16.300l2.100 2.100M18.400 5.600l-2.100 2.100M7.700 16.300l-2.100 2.100'],
  bolt: ['M13 3L5 14h6l-1 7 8-11h-6z'], play: ['M7 4l13 8-13 8z'],
};
const out = {};
for (const [name, file] of Object.entries(FILLED)) {
  const raw = fs.readFileSync(path.join(FA, `${file}.svg`), 'utf8');
  out[name] = [raw.match(/viewBox="([^"]+)"/)[1], [...raw.matchAll(/<path[^>]* d="([^"]+)"/g)].map((m) => m[1])];
}
fs.writeFileSync(path.join(__dirname, '..', 'src', 'renderer', 'js', 'icons.js'), `'use strict';\n/* Made by scripts/gen-icons.js – filled: Font Awesome Free (CC BY 4.0, https://fontawesome.com). */\nwindow.HB_ICONS = ${JSON.stringify(out)};\nwindow.HB_LINES = ${JSON.stringify(LINES)};\n`);
console.log(Object.keys(out).length, 'ikon,', Object.keys(LINES).length, 'liniowych');
