'use strict';

/** The computer, for the Optimisation tab: RAM, CPU, system (and the GPU and the monitor from Electron when available). */

const os = require('node:os');

/** A monitor's refresh rate as a whole number of Hz (59.94 → 60) – null when it is not a believable one. */
function refreshRate(value) {
  const n = Math.round(Number(value));
  return Number.isFinite(n) && n >= 24 && n <= 1000 ? n : null;
}

/**
 * gpu: the card's name, or { name, devices: [names of every graphics card] } on computers with more than one.
 * display: { refreshHz } of the main monitor (Electron's screen), or null.
 */
function systemInfo(gpu = null, display = null) {
  const cpus = os.cpus();
  const card = gpu && typeof gpu === 'object' ? gpu : { name: gpu, devices: [] };
  return {
    platform: process.platform,
    arch: process.arch,
    osRelease: os.release(),
    totalMem: os.totalmem(),
    freeMem: os.freemem(),
    cpuModel: cpus[0]?.model?.trim() ?? 'Nieznany procesor',
    cpuCores: cpus.length,
    gpu: card.name || card.devices?.[0] || null,
    gpus: [...new Set([card.name, ...(card.devices ?? [])].filter(Boolean))],
    refreshHz: refreshRate(display?.refreshHz),
  };
}

module.exports = { systemInfo, refreshRate };
