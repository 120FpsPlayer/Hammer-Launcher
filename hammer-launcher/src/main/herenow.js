'use strict';

/**
 * „Kto jest teraz online” (the owner, 30 December): the team's panel shows by nickname who has the launcher open and who is in a game. While
 * the window is open, or a game runs, the launcher says so every two minutes with the account's own session – the state, whether Hammer
 * Client is in the game and which Minecraft it is; never a server, a world or anything else (hammershop-bot/src/web/herenow.js keeps it in
 * memory for five minutes). „Niewidoczny” in Znajomi is for friends – the team sees everybody
 * (the owner, 30 December; the switch and the privacy page say so). A launcher that only sits in the
 * tray says nothing, and nothing here ever waits for the network or shows an error.
 *
 * createHere({ call(method, path, json, { as }), account(), accountOf(instanceId), instance(id) → { mcVersion, client }, games, open() })
 *   → { beat(), start(), stop() }
 */
const EVERY = 2 * 60_000;
const REST_MAX = 15; // beats left out in a row when nobody answers (offline, an expired sign-in, a website from before this): 1, 2, 4 … 15 = half an hour

function createHere({ call, account, accountOf = () => null, instance = () => null, games, open = () => true, every = EVERY, timers = { setInterval, clearInterval } }) {
  const playing = new Set(); // the real games that run now (an FPS test is none)
  let timer = null;
  let said = null; // { id, state } – what the website holds of us
  let last = Promise.resolve();
  let failed = 0;
  let rest = 0;

  function now() {
    if (typeof games.isRunning === 'function') for (const id of [...playing]) if (!games.isRunning(id)) playing.delete(id);
    const id = [...playing].at(-1);
    if (id) {
      const i = instance(id) ?? {};
      return { id: accountOf(id) ?? account()?.id ?? null, body: { state: 'game', client: i.client === true, version: String(i.mcVersion ?? '') } };
    }
    return open() ? { id: account()?.id ?? null, body: { state: 'launcher' } } : { id: null, body: null };
  }

  const tell = (id, body) => Promise.resolve(call('PUT', '/here', body, { as: id })).then(() => true, () => false); // offline, or a website from before this

  /** Says how it is now – and takes back what is no longer so (another account, the window closed). One after another, never two at once. */
  function beat() {
    if (!timer) return last; // (nobody started it: not a word)
    last = last.then(async () => {
      const { id, body } = now();
      if (said && said !== id) {
        await tell(said, { state: 'gone' });
        said = null;
      }
      if (!id || !body) return;
      const heard = await tell(id, body);
      if (heard) said = id;
      failed = heard ? 0 : failed + 1;
      rest = heard ? 0 : Math.min(REST_MAX, 2 ** Math.min(failed - 1, 4));
    });
    return last;
  }

  games.on('state', (e) => {
    if (!e?.instanceId || e.benchmark) return;
    if (e.state === 'running') playing.add(e.instanceId);
    else if (e.state === 'exited' || e.state === 'crashed') playing.delete(e.instanceId);
    else return;
    beat();
  });

  return {
    beat,
    start() {
      if (timer) return;
      timer = timers.setInterval(() => (rest > 0 ? (rest -= 1) : beat()), every);
      timer?.unref?.();
      beat();
    },
    stop() {
      timers.clearInterval(timer);
      timer = null;
    },
  };
}

module.exports = { createHere, EVERY, REST_MAX };
