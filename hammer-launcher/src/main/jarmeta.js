'use strict';

/**
 * Reads what a mod is from inside its .jar: fabric.mod.json, quilt.mod.json, META-INF/neoforge.mods.toml or
 * META-INF/mods.toml (Forge). Returns { id, name, version, description, authors, loader, depends, provides } or null –
 * `depends`: the ids of the mods it needs, `provides`: other ids it answers to (Fabric / Quilt only, [] otherwise).
 * A Fabric mod also has `needs` and `breaks`: { id: range } – which versions it wants and which it does not run with.
 */

const AdmZip = require('adm-zip');

/** Tiny TOML reader for the few fields of mods.toml we show (modId, version, displayName, description, authors). */
function readModsToml(text) {
  const out = {};
  let inMods = false;
  let lastKey = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    if (line.startsWith('[[')) {
      if (inMods && out.modId) break; // only the first [[mods]] entry
      inMods = line === '[[mods]]';
      continue;
    }
    if (line.startsWith('[')) {
      if (inMods && out.modId) break;
      inMods = false;
      continue;
    }
    const m = /^([\w-]+)\s*=\s*(.*)$/.exec(line);
    if (m) {
      lastKey = m[1];
      const key = inMods ? m[1] : `top.${m[1]}`;
      let value = m[2].trim();
      if (value.startsWith("'''") || value.startsWith('"""')) value = value.slice(3);
      value = value.replace(/^["']|["']$/g, '').replace(/\s+#.*$/, '');
      out[key] = value;
    } else if (lastKey && inMods && out[lastKey] !== undefined && !line.includes('=')) {
      out[lastKey] += ` ${line.replace(/'''|"""/g, '')}`;
    }
  }
  return out;
}

const object = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});

/** The Fabric mods packed inside a mod („jars” in its fabric.mod.json): [{ id, version, needs }] – theirs inside too. */
function readNested(file, depth = 0) {
  try {
    const zip = new AdmZip(file);
    const own = zip.getEntry('fabric.mod.json');
    if (!own || depth > 3) return [];
    const j = JSON.parse(own.getData().toString('utf8').replace(/^\uFEFF/, '').replace(/[\u0000-\u0019]+/g, ' '));
    return (Array.isArray(j.jars) ? j.jars : []).flatMap((x) => {
      const entry = typeof x?.file === 'string' ? zip.getEntry(x.file) : null;
      if (!entry) return [];
      const data = entry.getData();
      const meta = readJarMeta(data);
      return [...(meta?.id ? [meta.id, ...(meta.provides ?? [])].map((id) => ({ id, version: meta.version, needs: meta.needs ?? {} })) : []), ...readNested(data, depth + 1)];
    });
  } catch {
    return [];
  }
}

function readJarMeta(file) {
  let zip;
  try {
    zip = new AdmZip(file);
  } catch {
    return null;
  }
  const text = (name) => {
    const entry = zip.getEntry(name);
    return entry ? entry.getData().toString('utf8') : null;
  };
  try {
    const fabric = text('fabric.mod.json');
    if (fabric) {
      const j = JSON.parse(fabric.replace(/^﻿/, '').replace(/[\u0000-\u0019]+/g, ' '));
      return { id: j.id, name: j.name ?? j.id, version: j.version, description: j.description ?? '', authors: (j.authors ?? []).map((a) => (typeof a === 'string' ? a : a.name)).filter(Boolean), loader: 'fabric', depends: Object.keys(object(j.depends)), needs: object(j.depends), breaks: object(j.breaks), provides: (Array.isArray(j.provides) ? j.provides : []).filter((x) => typeof x === 'string') };
    }
    const quilt = text('quilt.mod.json');
    if (quilt) {
      const q = JSON.parse(quilt).quilt_loader ?? {};
      const depends = (Array.isArray(q.depends) ? q.depends : []).map((d) => (typeof d === 'string' ? d : d?.id)).filter((d) => typeof d === 'string');
      const provides = (Array.isArray(q.provides) ? q.provides : []).map((d) => (typeof d === 'string' ? d : d?.id)).filter((d) => typeof d === 'string');
      return { id: q.id, name: q.metadata?.name ?? q.id, version: q.version, description: q.metadata?.description ?? '', authors: Object.keys(q.metadata?.contributors ?? {}), loader: 'quilt', depends, provides };
    }
    for (const [name, loader] of [['META-INF/neoforge.mods.toml', 'neoforge'], ['META-INF/mods.toml', 'forge']]) {
      const toml = text(name);
      if (toml) {
        const t = readModsToml(toml);
        let version = t.version;
        if (version === '${file.jarVersion}') {
          const manifest = text('META-INF/MANIFEST.MF') ?? '';
          version = /Implementation-Version:\s*(\S+)/.exec(manifest)?.[1] ?? null;
        }
        return { id: t.modId, name: t.displayName ?? t.modId, version, description: (t.description ?? '').trim(), authors: t.authors ? [t.authors] : [], loader, depends: [], provides: [] };
      }
    }
  } catch {
    // a broken metadata file – show the file name instead
  }
  return null;
}

module.exports = { readJarMeta, readNested, readModsToml };
