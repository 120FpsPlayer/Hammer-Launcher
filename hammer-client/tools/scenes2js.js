'use strict';
/*
 * The light shows of the emotes (common/…/core/EmoteScenes.java) as JavaScript for the launcher's previews:
 *
 *     node tools/scenes2js.js            writes hammer-launcher/src/renderer/assets/emotes/scenes.js
 *     node tools/scenes2js.js --check    ends with 1 when that file is not what the Java says now
 *
 * EmoteScenes.java is written in simple Java on purpose (see its head comment), so a handful of replacements is enough. What stands
 * between „@native” and „@end” is left out: the launcher has its own of these (the prelude below – the pen, the sums, where a hand is).
 * Moments such as Emotes.CUP_FROM are looked up in the classes they come from.
 */
const fs = require('node:fs');
const path = require('node:path');

const CORE = path.join(__dirname, '..', 'common', 'src', 'main', 'java', 'pl', 'hammershop', 'client', 'core');
const OUT = path.join(__dirname, '..', '..', 'hammer-launcher', 'src', 'renderer', 'assets', 'emotes', 'scenes.js');
/** A text file with the line ends of Unix – Git on Windows writes its own ones. */
const read = (file) => fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');

const NUMBER = /(?<![\w.])(\d+(?:\.\d+)?|\.\d+)[fFdD]\b/g;
const strip = (code) => code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');

/** The constants of a class: { NAME: 'value as JavaScript' } – numbers, sums of them and lists. */
function constants(name) {
  const code = strip(read(path.join(CORE, `${name}.java`)));
  const found = {};
  for (const [, type, list] of code.matchAll(/static final (float|int|boolean)(?:\[\])* ([A-Z_][^;]*);/g)) {
    // several in one line: „A = 1f, B = 2f” – but not the commas inside of { }
    let depth = 0;
    let part = '';
    const parts = [];
    for (const c of list) {
      if ('{('.includes(c)) depth++;
      if ('})'.includes(c)) depth--;
      if (c === ',' && !depth) { parts.push(part); part = ''; } else part += c;
    }
    parts.push(part);
    for (const p of parts) {
      const m = /^\s*([A-Z_0-9]+)(?:\[\])*\s*=\s*([\s\S]+)$/.exec(p);
      if (m) found[m[1]] = m[2].replace(NUMBER, '$1').replace(/\((?:float|int)\)\s*/g, '').replace(/new float\[\]/g, '').replace(/\{/g, '[').replace(/\}/g, ']').trim();
    }
    void type;
  }
  return found;
}

function translate() {
  let code = read(path.join(CORE, 'EmoteScenes.java'));
  code = code.replace(/\/\/@native[\s\S]*?\/\/@end/, '');
  code = strip(code);
  const kept = new Map();
  const asked = new Set();
  code.replace(/\b(Emotes|CrewEmotes|BandEmotes)\.([A-Z_0-9]+)\b/g, (all, cls, id) => asked.add(`${cls}.${id}`));
  const lookup = (cls, id, seen = '') => {
    if (!kept.has(cls)) kept.set(cls, constants(cls));
    const v = kept.get(cls)[id];
    if (v === undefined || seen.includes(`|${id}|`)) throw new Error(`${cls}.${id}: not found`);
    return v.replace(/(?<![\w.'"])(?:(Emotes|CrewEmotes|BandEmotes)\.)?([A-Z][A-Z_0-9]+)\b/g, (all, c, n) => (c ? `(${lookup(c, n, `${seen}|${id}|`)})` : n in kept.get(cls) ? `(${lookup(cls, n, `${seen}|${id}|`)})` : all));
  };
  const moments = [...asked].sort().map((k) => {
    const [cls, id] = k.split('.');
    return `  const ${cls}_${id} = ${lookup(cls, id)};`;
  });
  code = code
    .replace(/\b(Emotes|CrewEmotes|BandEmotes)\.([A-Z_0-9]+)\b/g, '$1_$2')
    .replace(/package [^;]*;/, '')
    .replace(/import [^;]*;/g, '')
    .replace(/public final class EmoteScenes \{/, '')
    .replace(/\}\s*$/, '')
    .replace(/private EmoteScenes\(\) \{\s*\}/, '')
    .replace(NUMBER, '$1')
    .replace(/\((?:float|double)\)\s*/g, '')
    .replace(/\bFx\.(runs|hue|mix|argb)\b/g, '$1');
  // fields: lists, then plain ones
  code = code.replace(/(?:public|private)? ?static final int\[\] (\w+) = \{([^}]*)\};/g, 'const $1 = [$2];');
  code = code.replace(/(?:public|private)? ?static final int\[\] /g, 'const ');
  code = code.replace(/(?:public|private)? ?static final (?:int|float) /g, 'const ');
  code = code.replace(/private static (?:Fx\.Pen|float|int|String) ([^;(]*);/g, 'let $1;');
  // methods
  code = code.replace(/(?:private|public) static (?:void|float|int|boolean) (\w+)\(([^)]*)\) \{/g, (all, name, args) => `function ${name}(${args.replace(/(?:float|int|boolean|String|int\[\]|Fx\.Pen)\s+(\w+)/g, '$1')}) {`);
  // loops and locals
  code = code.replace(/for \((?:float|int)(?:\[\])? (\w+) : ((?:[^()]|\([^()]*\))+)\)/g, 'for (const $1 of $2)');
  code = code.replace(/\b(?:float|int|boolean) (?=[a-z]\w*\s*[=,;])/g, 'let ');
  // „case "x" -> call();”
  code = code.replace(/case "(\w+)" -> ([^;]+);/g, "case '$1': $2; break;");
  code = code.replace(/default -> \{\s*\}/g, 'default:');
  code = code.replace(/\bcontinue;/g, 'continue;');
  const left = /\b(?:float|int|boolean|static|private|String|new|void)\b|\d[fF]\b|\bFx\.|->/.exec(code.replace(/'[^']*'|"[^"]*"/g, ''));
  if (left) {
    const at = code.indexOf(left[0]);
    throw new Error(`this is not simple Java any more: ${code.slice(Math.max(0, at - 80), at + 80)}`);
  }
  code = code.split('\n').map((l) => l.replace(/\s+$/, '')).filter((l, i, all) => l || all[i - 1]).map((l) => (l ? l.slice(2) : l)).join('\n').replace(/\n{2,}/g, '\n').trim();
  return `${HEAD}${moments.join('\n')}\n  ${code}\n${TAIL}`.replace('let hs, hu, hf;', '');
}

const HEAD = `'use strict';
/* Generated by hammer-client/tools/scenes2js.js from core/EmoteScenes.java – the light shows of the emotes, the very ones of the game. Do not
   edit by hand; after a change there: node hammer-client/tools/scenes2js.js */
(function (make) {
  if (typeof module === 'object' && module.exports) module.exports = make;
  if (typeof window === 'object') window.HS_EMOTE_SCENES = make;
})(function (NATIVE) {
  const { sin, cos, sqrt, floor, idiv, argb, mix, hue, h, hits, runs, TAU } = NATIVE;
  let hs = 0, hu = 0, hf = 0;
  /** Where a point of the body is: the launcher's own answer. */
  function at(bone, t, px, py, pz) {
    const o = NATIVE.at(bone, t, px, py, pz);
    hs = o[0];
    hu = o[1];
    hf = o[2];
  }
`;
const TAIL = `  return function draw(pen, id, t, part, many, ahead, base) {
    p = pen;
    [x, y, z, lx, lz, nx, nz] = base;
    role = part;
    count = many;
    mid = ahead;
    show(id, t, NATIVE.length(id));
    pen.layer(0);
  };
});
`;

module.exports = { translate, OUT };
if (require.main === module) {
  const now = translate();
  if (process.argv.includes('--check')) {
    const is = fs.existsSync(OUT) ? read(OUT) : '';
    if (is !== now) {
      console.error('scenes.js is not what EmoteScenes.java says now – run: node hammer-client/tools/scenes2js.js');
      process.exit(1);
    }
  } else {
    fs.writeFileSync(OUT, now);
    console.log(`${OUT}: ${(now.length / 1024).toFixed(0)} KB`);
  }
}
