'use strict';

/**
 * Agent – the Discord side of src/web/agent.js (Hammer Launcher's server only, BOT_PROFILE=launcher):
 *   - a ticket „Pomoc z launcherem” or „Zgłoś błąd” (not the one a launcher report opens – that report is counted
 *     itself) and every report from the launcher's „Zgłoś błąd” button (src/features/bugreports.js → fromReport) become
 *     signals; the form's nick fields never leave the ticket,
 *   - an alert (several players about the same thing within an hour) goes to #📋 logi-serwera – what, how many, the
 *     anonymised excerpts – and wakes the owner's Claude agent when AGENT_FIRE_URL / AGENT_FIRE_TOKEN are set,
 *   - outages the status checks confirmed are noted for the agent's inbox (the #📶 status alarm itself stays in
 *     statusalarm.js).
 */

const hooks = require('../lib/hooks');
const profile = require('../lib/profile');
const { COLORS } = require('../lib/theme');
const { embed, sendLog } = require('../lib/utils');
const agent = require('../web/agent');
const status = require('../web/status');

const TICKET_TYPES = new Set(['support', 'bug']);
const PRIVATE_FIELD = /nick|discord|e-?mail|kontakt|zaproszenie|link/i;

/** The alert on the team's log channel – and whether the agent was woken. */
async function announce(guild, alert, fired) {
  const signals = agent.inbox(alert.at - agent.WINDOW_MS - 1).signals.filter((s) => s.topic === alert.topic).slice(-5);
  const woke = fired.fired
    ? `🤖 Agent Claude dostał sygnał i sprawdza przyczynę – odpisze w swojej rozmowie${fired.session ? ` ([otwórz](${fired.session}))` : ''}.`
    : fired.reason === 'limit'
      ? '-# Agent Claude nie został obudzony: dzisiejszy limit pobudek się skończył (oszczędza Twój plan Claude). Sprawdzi to przy najbliższym zaplanowanym przeglądzie.'
      : fired.reason === 'error'
        ? '-# Nie udało się obudzić agenta Claude (adres albo token w AGENT_FIRE_URL / AGENT_FIRE_TOKEN?). Sprawdzi to przy najbliższym zaplanowanym przeglądzie.'
        : '-# Agent Claude nie jest podłączony (AGENT_FIRE_URL / AGENT_FIRE_TOKEN w .env) – zobaczy to przy zaplanowanym przeglądzie, jeśli ma dostęp do /api/agent/inbox.';
  const lines = signals.filter((s) => s.excerpt).map((s) => `> ${s.excerpt.replace(/\n/g, ' ')}`);
  await sendLog(guild, {
    embeds: [
      embed(COLORS.warning)
        .setTitle(`🤖 Możliwy problem: ${alert.label}`)
        .setDescription([`**${alert.count} zgłoszenia** w ${alert.minutes} min – kilka osób pisze o tym samym.`, lines.length ? `\n${lines.join('\n')}` : '', `\n${woke}`].join('\n').slice(0, 4000)),
    ],
  }).catch(() => null);
}

async function note(guild, input) {
  if (!profile.launcher) return null;
  const { alert } = agent.record(input);
  if (!alert) return null;
  const fired = await agent.fire(alert).catch(() => ({ fired: false, reason: 'error' }));
  if (guild) await announce(guild, alert, fired);
  return { alert, fired };
}

/** A report from the launcher's „Zgłoś błąd” (bugreports.deliver). */
function fromReport(guild, report) {
  const sys = report?.system ?? {};
  const os = sys.system ?? sys.os ?? sys.System ?? sys.OS ?? null;
  return note(guild, { source: 'report', kind: report?.kind ?? null, text: report?.text ?? '', launcher: report?.version ?? null, game: report?.game ?? null, os: typeof os === 'string' ? os : null });
}

hooks.on('ticketOpened', async ({ guild, ticket, type }) => {
  if (!profile.launcher || !TICKET_TYPES.has(type?.id) || ticket?.launcherReport) return;
  const answers = (ticket?.answers ?? []).filter((a) => a && !PRIVATE_FIELD.test(a.label ?? ''));
  const version = answers.find((a) => /wersj/i.test(a.label ?? ''))?.value ?? '';
  const text = answers
    .filter((a) => !/wersj/i.test(a.label ?? ''))
    .map((a) => a.value)
    .filter(Boolean)
    .join(' — ');
  await note(guild, { source: 'ticket', kind: type.id === 'bug' ? 'bug' : null, text, ...agent.versionsOf(version) });
});

/** Confirmed outages → the agent's inbox (once each). */
function noteOutages(now = Date.now()) {
  if (!profile.launcher) return 0;
  let n = 0;
  for (const i of status.openIncidents()) if (agent.noteOutage(i, { now, label: status.component(i.component)?.label })) n += 1;
  return n;
}
hooks.every('agentOutages', 60_000, () => noteOutages(), 60_000);

module.exports = { fromReport, note, noteOutages, announce };
