'use strict';

/**
 * Which graphics card the game really draws on. Sodium writes it into the game's log as soon as the game's OpenGL
 * context is ready – "OpenGL Renderer: NVIDIA GeForce RTX 3060 Laptop GPU/PCIe/SSE2" – on every version, and nearly
 * every instance has Sodium (the optimiser puts it in). On a laptop with two cards Windows may still give Java the
 * weak one built into the processor: the game then runs at a fraction of its frames, while the official launcher's
 * Java – another program for Windows – may get the fast one. The launcher writes the Windows switch for its own Java
 * before every start (optimizer.setGpuPreference), but a setting in the NVIDIA / AMD panel can still win over it.
 *
 * rendererOf(line) → the card's name from one log line, or null.
 * judge(renderer, gpus) → { name, kind, strong, wrong }: kind as optimizer.classifyGpu; strong = the computer's
 *   fast card (from the launcher's own list) or null; wrong = the game draws on a weak card although a fast one is there.
 */

const { classifyGpu } = require('./optimizer');

// "[12:41:02] [Render thread/INFO]: OpenGL Renderer: …" (the launcher's own form of the game's log) or the plain console
// form "[12:41:02] [Render thread/INFO] (Sodium) OpenGL Renderer: …" – only at the start of a message, so a chat line
// ("…]: [CHAT] <nick> OpenGL Renderer: …") is never taken for it.
const RENDERER = /^(?:\[[\d:]+\] )?\[[^\]/]+\/INFO\](?: \([^)]*\))?:? OpenGL Renderer: (.+?)\s*$/;
const FAST = ['dedicated', 'highend'];
const WEAK = ['integrated', 'software'];

function rendererOf(line) {
  const m = RENDERER.exec(String(line ?? ''));
  const name = m ? m[1].trim().slice(0, 120) : '';
  return name || null;
}

/** The card's name as people know it: no "(R)", "(TM)", "/PCIe/SSE2" or driver details. */
function shortName(name) {
  return (
    String(name ?? '')
      .replace(/\((r|tm)\)/gi, '')
      .replace(/\/PCIe.*$|\/SSE2.*$/i, '')
      .replace(/^ANGLE \((.*)\)$/, '$1')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 60) || null
  );
}

function judge(renderer, gpus = []) {
  const kind = classifyGpu(renderer);
  const strong = [gpus].flat().filter(Boolean).find((n) => FAST.includes(classifyGpu(n))) ?? null;
  return { name: shortName(renderer), kind, strong: strong ? shortName(strong.replace(/^(NVIDIA|AMD|Intel) (?=\1\b)/i, '')) : null, wrong: Boolean(strong) && WEAK.includes(kind) };
}

module.exports = { rendererOf, judge, shortName };
