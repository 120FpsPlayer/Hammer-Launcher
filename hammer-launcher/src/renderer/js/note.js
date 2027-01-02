'use strict';

/*
 * „Powiadomienie nad grą” (note.html): the texts from the page's address as plain text, a short chime, the time bar
 * running out, and a click that tells the launcher (the address gets #open – src/main/overlaynote.js listens for it).
 */
(() => {
  const q = new URLSearchParams(location.search);
  const ms = Math.min(20000, Math.max(2000, Number(q.get('ms')) || 7000));
  document.getElementById('note-title').textContent = q.get('title') || '';
  document.getElementById('note-body').textContent = q.get('body') || '';
  const note = document.getElementById('note');
  if (q.get('kind') === 'gift') note.classList.add('gift'); // „Masz prezent!” – golden, a gift in place of the hammer
  if (q.get('kind') === 'update') note.classList.add('update'); // „Nowa aktualizacja” – an arrow beside the hammer
  if (q.get('kind') === 'wish') note.classList.add('wish'); // „Taniej z Twojej listy życzeń” – a heart beside the hammer
  if (q.get('kind') === 'live') note.classList.add('live'); // going live: what becomes of the chat window – a red dot
  const bar = document.getElementById('note-bar');
  bar.animate([{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }], { duration: ms, easing: 'linear', fill: 'forwards' });
  setTimeout(() => note.classList.add('out'), ms - 400);
  if (q.get('sound') === '1') {
    try {
      const chime = new Audio('assets/audio/notify.ogg');
      chime.volume = 0.6;
      chime.play().catch(() => {});
    } catch {
      // no sound on this system – the note is still there
    }
  }
  document.addEventListener('click', () => {
    location.hash = 'open';
  });
})();
