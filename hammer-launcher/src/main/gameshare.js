'use strict';

/**
 * „Zrzut → link w grze” (Hammer Client 2.7): under „Zrzut zapisany” in the game's chat Hammer Client offers
 * „[Kopiuj obrazek]” and „[Wyślij do galerii]” – only when this launcher said it can (launcherFile's `share: true`).
 * A click writes config/hammerclient-share.json into the instance:
 *
 *   { id, action: 'copy' | 'gallery', file: <the screenshot's absolute path>, at: <ms> }
 *
 * While the game runs the launcher looks for it about once a second, does the job and answers in
 * config/hammerclient-share-done.json:  { id, ok, reason? }  (reason: a short Polish line for the chat).
 *
 * Only a PNG straight in that instance's own screenshots folder is ever touched, and a request older than two minutes
 * is dropped (a game that was closed meanwhile). No Electron here: copying and uploading come in as functions.
 */

const fs = require('node:fs');
const path = require('node:path');

const REQUEST = 'hammerclient-share.json';
const ANSWER = 'hammerclient-share-done.json';
const MAX_AGE_MS = 2 * 60 * 1000;
const NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}\.png$/;
const ID = /^[0-9a-f]{1,16}$/;

/**
 * The game's request in this instance, checked: { id, action, name } – or null (none, half-written, too old, or
 * pointing anywhere else than a screenshot of this instance). A bad request is removed, so it is not read again.
 */
function readRequest(instanceDir, now = Date.now()) {
  const file = path.join(instanceDir, 'config', REQUEST);
  let raw;
  try {
    raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    if (err?.code !== 'ENOENT' && err instanceof SyntaxError === false) remove(file);
    return null; // missing, or still being written – the game moves it into place whole, so seldom
  }
  remove(file);
  if (!raw || typeof raw !== 'object') return null;
  const id = typeof raw.id === 'string' && ID.test(raw.id) ? raw.id : null;
  const action = raw.action === 'copy' || raw.action === 'gallery' ? raw.action : null;
  const at = Number.isFinite(raw.at) ? raw.at : 0;
  if (!id || !action || now - at > MAX_AGE_MS || at - now > MAX_AGE_MS) return null;
  const shots = path.resolve(instanceDir, 'screenshots');
  const wanted = typeof raw.file === 'string' ? path.resolve(raw.file) : '';
  const name = path.basename(wanted);
  if (!NAME.test(name) || path.dirname(wanted) !== shots) return null;
  return { id, action, name, file: path.join(shots, name) };
}

function remove(file) {
  try {
    fs.rmSync(file, { force: true });
  } catch {
    // the next look tries again
  }
}

function writeAnswer(instanceDir, answer) {
  const dir = path.join(instanceDir, 'config');
  const tmp = path.join(dir, `${ANSWER}.tmp`);
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(tmp, JSON.stringify(answer));
    fs.renameSync(tmp, path.join(dir, ANSWER));
    return true;
  } catch {
    return false;
  }
}

/** A short reason for the chat out of whatever went wrong (no paths, no stack, at most 120 characters). */
function reasonOf(err) {
  const text = String(err?.message ?? err ?? '').replace(/[A-Za-z]:\\[^\s)]*|\/[^\s)]*\//g, '').replace(/\s+/g, ' ').trim();
  return text.length > 120 ? `${text.slice(0, 119)}…` : text;
}

/**
 * Does what the game asked once, if it asked: copy(file) puts the picture on the clipboard, upload(name) sends it to
 * the community gallery (both may be async and throw). Returns the answer written, or null when there was nothing.
 */
async function handleOnce(instanceDir, { copy, upload }, now = Date.now()) {
  const req = readRequest(instanceDir, now);
  if (!req) return null;
  let answer;
  try {
    if (!fs.existsSync(req.file)) throw new Error('nie ma już tego zrzutu');
    if (req.action === 'copy') await copy(req.file);
    else await upload(req.name);
    answer = { id: req.id, ok: true };
  } catch (err) {
    answer = { id: req.id, ok: false, reason: reasonOf(err) || 'coś poszło nie tak' };
  }
  writeAnswer(instanceDir, answer);
  return answer;
}

/**
 * Looks for the game's requests in this instance every `every` ms until stop() – call it when the game starts and
 * stop it when the game closes. One request at a time; an old answer is cleared at the start.
 */
function watch(instanceDir, actions, { every = 1000 } = {}) {
  remove(path.join(instanceDir, 'config', REQUEST));
  remove(path.join(instanceDir, 'config', ANSWER));
  let busy = false;
  const timer = setInterval(() => {
    if (busy) return;
    busy = true;
    handleOnce(instanceDir, actions)
      .catch(() => null)
      .finally(() => {
        busy = false;
      });
  }, every);
  timer.unref?.();
  return () => clearInterval(timer);
}

module.exports = { readRequest, handleOnce, watch, REQUEST, ANSWER, MAX_AGE_MS };
