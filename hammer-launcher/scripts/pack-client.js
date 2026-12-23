#!/usr/bin/env node
'use strict';

/**
 * node scripts/pack-client.js [folder = resources/hammer-client]
 * What all Hammer Client jars have in common goes into one file, so the installer does not carry it 22 times
 * (src/main/clientpack.js – the launcher joins them again). Run on a copy of hammer-client/build/dist, never on it.
 */
const path = require('node:path');
const { split } = require('../src/main/clientpack');

const dir = path.resolve(process.argv[2] ?? path.join(__dirname, '..', 'resources', 'hammer-client'));
const mb = (n) => `${(n / 1024 / 1024).toFixed(1)} MB`;
const done = split(dir);
console.log(done ? `Hammer Client: ${done.entries} wspólnych plików w ${done.shared} – ${mb(done.before)} → ${mb(done.after)}` : 'Hammer Client: nie ma czego łączyć (już spakowany albo jeden plik).');
