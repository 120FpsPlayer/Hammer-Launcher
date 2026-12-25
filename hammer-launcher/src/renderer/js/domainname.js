'use strict';
/* „Mój serwer”: what the name of a server becomes in its address – „Żółty Smok!” → „zolty-smok” (.hammerclient.com).
   Shared by the window (the preview while typing) and the main process (hostdomain.js); the website does the same
   (hammershop-bot/src/web/serveraddress.js cleanName – its launcher-contracts test keeps them equal). */

((root, make) => {
  if (typeof module === 'object' && module.exports) module.exports = make();
  else root.HS_DOMAIN = make();
})(typeof window === 'undefined' ? globalThis : window, () => {
  const MAX = 24;
  const MIN = 3;
  const LETTERS = { ł: 'l', ß: 'ss', đ: 'd', ø: 'o', æ: 'ae', œ: 'oe', ı: 'i' };
  const clean = (text) =>
    String(text ?? '')
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[łßđøæœı]/g, (c) => LETTERS[c])
      .replace(/['’`´]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, MAX)
      .replace(/-+$/, '');
  return { MAX, MIN, clean };
});
