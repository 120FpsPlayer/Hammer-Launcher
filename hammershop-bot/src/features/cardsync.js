'use strict';

/**
 * The Hammer Launcher server's cards follow the bot's texts by themselves: a minute after every start the bot compares
 * each card /zbuduj posted with what it would post now (src/builder/refresh.js refreshChanged – a fingerprint of the
 * card is stored with it) and edits the changed ones IN PLACE – no new messages, nothing a person wrote is touched.
 * So a „Wdróż” that changes a text in src/builder/content.launcher.js, launcherinfo.js, the roles card,
 * config.launcher.json or regulamin-launcher.md reaches Discord without /zbuduj tylko:panels. Channel topics the layout
 * changed follow too, while they still read as the bot wrote them (layout.launcher.js `topicWas`), and so do channel
 * names the layout changed, while the channel still has the bot's old name (`nameWas` – #⭐ hammer-plus-i-młotki).
 *
 * Only on the launcher's server (BOT_PROFILE=launcher); a server whose cards were never tracked, or one being built
 * right now, is skipped. The first start after this existed edits every card once (none had a fingerprint yet).
 */

const db = require('../lib/db');
const hooks = require('../lib/hooks');
const profile = require('../lib/profile');

const START_DELAY_MS = 60_000; // after the start-up work (emojis, the 🤝 Ping partnerski role and its #role card, panels)

let running = false;

/** Every server the bot built: its changed cards and topics. → [{ guild, res }] of the servers where something changed. */
async function syncAll(client) {
  if (running) return [];
  running = true;
  const changed = [];
  try {
    const { refreshChanged } = require('../builder/refresh');
    const busy = require('../builder/session').running;
    for (const guild of client?.guilds?.cache?.values?.() ?? []) {
      if (!db.build(guild.id) || busy.has(guild.id) || guild.available === false) continue;
      const res = await refreshChanged(guild).catch((err) => ({ channels: 0, edited: 0, sent: 0, topics: 0, names: 0, errors: [err?.message ?? String(err)] }));
      if (res.channels || res.topics || res.names) {
        console.log(`🔄 ${guild.name}: karty odświeżone na miejscu – ${res.channels} kanał(y), ${res.edited} wiadomości${res.sent ? `, wysłane ponownie: ${res.sent}` : ''}${res.topics ? `, nowe opisy kanałów: ${res.topics}` : ''}${res.names ? `, nowe nazwy kanałów: ${res.names}` : ''}.`);
        changed.push({ guild, res });
      }
      if (res.errors?.length) console.warn(`🔄 ${guild.name}: nie wszystkie karty dało się odświeżyć – ${res.errors.slice(0, 3).join(' · ')}`);
      // tickets open since before a new look of their card (tickets.js LOOK)
      await require('../tickets/tickets').redrawOpenTickets(guild).catch((err) => console.warn(`🎫 ${guild.name}: karty otwartych ticketów –`, err?.message ?? err));
    }
  } finally {
    running = false;
  }
  return changed;
}

hooks.on('ready', (client) => {
  if (!profile.launcher) return;
  setTimeout(() => syncAll(client).catch((err) => console.warn('🔄 Karty:', err?.message ?? err)), START_DELAY_MS).unref?.();
});

module.exports = { syncAll, START_DELAY_MS };
