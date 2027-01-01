/* /boost – back from Stripe after buying access in the app Hammer Boost (src/web/boostpay.js): is it paid, and the code to keep. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var params = new URLSearchParams(location.search);
  var kind = params.get('payment');
  var id = params.get('session_id');
  if (!kind || !$('boost-pay')) return;
  history.replaceState(null, '', location.pathname); // (the address holds the payment's number – not something to share or bookmark)
  function say(text, tone) { var n = $('boost-pay-state'); n.textContent = text; n.className = 'notice' + (tone ? ' ' + tone : ''); }
  if (kind === 'cancelled') return say('Nic nie zostało pobrane. Wróć do Hammer Boost, jeśli chcesz wybrać inaczej.');
  if (!id) return undefined;
  say('Sprawdzam płatność…');
  var tries = 0;
  function ask() {
    fetch('/api/boost/verify', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify({ sessionId: id }) }).then(function (res) {
      return res.json().then(function (d) {
        if (!res.ok) throw new Error(d.error);
        if (d.paid) {
          say('Zapłacone – dziękujemy! ' + (d.monthly ? 'Subskrypcja działa.' : 'Masz dostęp: ' + d.plan + '.'), 'ok');
          $('boost-pay-done').hidden = false;
          if (d.code) { $('boost-pay-code').textContent = d.code; $('boost-pay-code-box').hidden = false; }
          return undefined;
        }
        if (d.status !== 'pending') return say('Ta płatność nie doszła do skutku. Nic nie zostało pobrane – spróbuj ponownie w Hammer Boost.', 'bad');
        if (++tries < 20) return void setTimeout(ask, 3000);
        return say('Bank jeszcze nie potwierdził płatności. Gdy to zrobi, Hammer Boost odblokuje się sam.', 'warn');
      });
    }).catch(function (err) {
      if (++tries < 4) return void setTimeout(ask, 3000);
      return say((err && err.message) || 'Nie udało się sprawdzić płatności. Zajrzyj do Hammer Boost – odblokuje się sam.', 'warn');
    });
  }
  ask();
  $('boost-pay-copy').addEventListener('click', function () {
    var b = $('boost-pay-copy');
    navigator.clipboard.writeText($('boost-pay-code').textContent).then(function () { b.textContent = 'Skopiowane'; setTimeout(function () { b.textContent = 'Kopiuj'; }, 1600); }, function () { b.textContent = 'Zaznacz i skopiuj'; });
  });
})();
