'use strict';

/**
 * The buyer's consent to get a digital product at once – and so to lose the right of withdrawal (regulamin §8,
 * art. 38 ust. 1 pkt 13 ustawy o prawach konsumenta). Every payment of Hammer+, młotki and the owner's offers asks for
 * it with a box that is never ticked in advance, right above the pay button:
 *   – the website's Hammer+ window (POST /api/shop/checkout, kind 'plus'),
 *   – the launcher's Sklep → „Hammer+ i młotki” (POST /api/launcher/shop/checkout: { pack | plan | offer }).
 * The server checks it, never only the page: a payment without `consent: true` is refused (400) and nothing is
 * opened at Stripe; an accepted one keeps the moment on the order (`consentAt`, ms).
 *
 * Launchers older than 2.0.1 have no box and send no `consent`. What was chosen: a pack of młotki (the only thing they
 * can pay for) is still opened for a launcher that names itself older than 2.0.1 in its User-Agent
 * ("Hammer-Launcher/<version> (hammershop.pl)" – src/web/launcher.js launcherVersion), with no `consentAt` on that
 * order; a launcher of 2.0.1 or newer, a request without a version, a Hammer+ plan and an offer (new in 2.0.1, also
 * the monthly subscription) always need the box. Stripe's own page says it too, under its Pay button (NOTE).
 */

const REFUSED = 'Zaznacz zgodę na natychmiastowe dostarczenie, żeby przejść do płatności.';
const NOTE = 'Produkt cyfrowy dostarczany od razu po płatności – zwrotów nie ma (regulamin §8).';
const FIRST_WITH_BOX = [2, 0, 1];

/** Is this launcher version ("1.0.9") older than the first one with the box? null / rubbish → false. */
function olderThanBox(version) {
  const m = /^(\d{1,4})\.(\d{1,4})\.(\d{1,4})$/.exec(String(version ?? ''));
  if (!m) return false;
  const v = m.slice(1).map(Number);
  for (let i = 0; i < 3; i++) if (v[i] !== FIRST_WITH_BOX[i]) return v[i] < FIRST_WITH_BOX[i];
  return false;
}

/** The line under Stripe's Pay button: the digital note first, then the payment's own line (Stripe takes 1200 characters). */
const withNote = (message) => [NOTE, String(message ?? '').trim()].filter(Boolean).join(' ').slice(0, 1200);

module.exports = { REFUSED, NOTE, FIRST_WITH_BOX, olderThanBox, withNote };
