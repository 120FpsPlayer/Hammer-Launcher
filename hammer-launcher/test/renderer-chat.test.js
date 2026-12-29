'use strict';

/* Czat (src/renderer/views/chat.js) in Chromium on the fake launcher of scripts/preview.js: writing, groups, what is new, an
   invitation to a game, and what somebody else wrote never being anything but text. Needs Playwright's Chromium – skipped without it. */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
let chromium = null;
let mock = null;
let PAGE = null;
let available = false;
try {
  ({ chromium } = require('playwright'));
  ({ mock, PAGE } = require('../scripts/preview'));
  available = fs.existsSync(chromium.executablePath());
} catch {
  // Playwright is a development tool – a machine without it still runs every other test
}
const skip = available ? false : 'Chromium (Playwright) is not installed here – npx playwright install chromium';
const asset = (file) => JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'renderer', 'assets', file), 'utf8'));
const DICTIONARY = JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'renderer', 'i18n', 'en.json'), 'utf8'));
const DM = `d_${'1'.repeat(16)}`;
const GROUP = `g_${'2'.repeat(16)}`;

let browser = null;
async function withChat({ width = 1240, height = 780, lang = 'pl', before = {} } = {}, walk) {
  const page = await browser.newPage({ viewport: { width, height } });
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  try {
    await page.addInitScript(([capes, cosmetics, itemskins, styles, more]) => Object.assign(window, { __capes: capes, __cosmetics: cosmetics, __itemskins: itemskins, __styles: styles }, more), [asset('capes/capes.json'), asset('cosmetics/cosmetics.json'), asset('itemskins/itemskins.json').items, asset('styles/styles.json'), before]);
    await page.addInitScript(mock);
    if (lang === 'en') await page.addInitScript((dict) => (window.hs.i18n = { ...window.hs.i18n, lang: 'en', dict }), DICTIONARY);
    await page.goto(PAGE, { timeout: 40000 }); // (a machine busy with other things)
    await page.waitForSelector('#app:not(.booting)');
    const acts = () => page.evaluate(() => window.__chatActs ?? []);
    // (Znajomi and Czat are the two tabs of one place)
    const nav = async (id) => (await page.locator(`.nav-item[data-page="${['friends', 'chat'].includes(id) ? 'friends' : id}"]`).click(), ['friends', 'chat'].includes(id) && page.locator(`#subtabs .subtab[data-page="${id}"]`).click());
    await walk({ page, acts, nav, badge: page.locator('.nav-item[data-page="friends"] .nav-badge'), open: (id) => page.locator(`.chat-room[data-room="${id}"]`).click() });
    assert.deepEqual(errors, [], 'no errors in the page');
  } finally {
    await page.close();
  }
}

const walks = [];
const ui = (name, walk) => walks.push([name, walk]);

ui('the number in the menu, reading a conversation, writing: the message is there at once; one that did not go can be sent again', async () => {
  await withChat({}, async ({ page, acts, nav, badge, open }) => {
    assert.equal(await badge.textContent(), '2');
    await nav('chat');
    await open(GROUP);
    await page.locator('.chat-msg', { hasText: 'wbijajcie' }).waitFor();
    await badge.waitFor({ state: 'detached' }); // read, because it is on the screen
    assert.deepEqual((await acts()).filter(([a]) => a === 'read').map(([, x]) => x.room), [GROUP]);
    assert.deepEqual(await page.locator('.chat-sys').allTextContents(), ['HammerGracz zakłada grupę „Ekipa z survivala”']);
    await page.locator('.chat-input').fill('  już idę  ');
    await page.keyboard.press('Enter');
    await page.locator('.chat-msg.mine:not(.sending)', { hasText: 'już idę' }).waitFor();
    assert.equal(await page.locator('.chat-msg', { hasText: 'już idę' }).count(), 1);
    assert.equal(await page.locator('.chat-input').inputValue(), '');
    // Shift+Enter is a new line; too long cannot go
    await page.locator('.chat-input').fill('a');
    await page.keyboard.press('Shift+Enter');
    assert.equal(await page.locator('.chat-input').inputValue(), 'a\n');
    await page.locator('.chat-input').fill('x'.repeat(501));
    assert.deepEqual([await page.locator('.chat-left').textContent(), await page.locator('.chat-send').isDisabled()], ['-1', true]);
    await page.locator('.chat-input').fill('nie dojdzie');
    await page.evaluate(() => (window.__chatFail = true));
    await page.keyboard.press('Enter');
    await page.locator('.chat-msg.failed .chat-fail').waitFor();
    await page.evaluate(() => (window.__chatFail = false));
    await page.locator('.chat-fail button', { hasText: 'Wyślij ponownie' }).click();
    await page.locator('.chat-msg.failed').waitFor({ state: 'detached' });
    assert.equal(await page.locator('.chat-msg', { hasText: 'nie dojdzie' }).count(), 1);
    // what was typed waits while another conversation is open
    await page.locator('.chat-input').fill('szkic');
    await open(DM);
    assert.equal(await page.locator('.chat-input').inputValue(), '');
    await open(GROUP);
    assert.equal(await page.locator('.chat-input').inputValue(), 'szkic');
  });
});

ui('a new message: a toast on another page with „Odpisz”, none for the open conversation; what somebody wrote stays text', async () => {
  await withChat({}, async ({ page, nav, badge, open }) => {
    await nav('servers');
    await page.evaluate(([id]) => window.__chatSay(id, 'c', '<img src=x onerror=window.__hacked=1> <b>hej</b> https://example.com/a?b=1.'), [DM]);
    const toast = page.locator('.toast.chat');
    assert.match(await toast.textContent(), /CelinaPL<img src=x onerror=window\.__hacked=1> <b>hej<\/b>/);
    await page.waitForFunction(() => document.querySelector('.nav-item[data-page="friends"] .nav-badge')?.textContent === '3');
    await toast.locator('button', { hasText: 'Odpisz' }).click();
    await page.locator('.chat-head b', { hasText: 'CelinaPL' }).waitFor();
    const said = page.locator('.chat-msg').last();
    assert.match(await said.textContent(), /<b>hej<\/b> https:\/\/example\.com\/a\?b=1\./);
    assert.equal(await page.locator('.chat-flow img, .chat-flow .chat-words b').count(), 0);
    assert.equal(await page.evaluate(() => window.__hacked), undefined);
    // somebody else's link is asked about, with the whole address
    await said.locator('.chat-link').click();
    assert.equal(await page.locator('.modal .chat-link-ask').textContent(), 'https://example.com/a?b=1');
    await page.keyboard.press('Escape');
    await page.evaluate(() => document.querySelectorAll('.toast').forEach((t) => t.remove()));
    await page.evaluate(([id]) => window.__chatSay(id, 'c', 'a tu bez dymka'), [DM]);
    await page.locator('.chat-msg', { hasText: 'a tu bez dymka' }).waitFor();
    assert.equal(await page.locator('.toast.chat').count(), 0);
    await open(GROUP);
    assert.equal(await page.locator('.chat-msg', { hasText: 'a tu bez dymka' }).count(), 0);
  });
});

ui('„Napisz” beside a friend, a new group, its people and settings', async () => {
  await withChat({}, async ({ page, acts, nav }) => {
    await nav('friends');
    await page.locator('.friends .friend', { hasText: 'Kuba_Gra' }).locator('.friend-write').click();
    await page.locator('.chat-head b', { hasText: 'Kuba_Gra' }).waitFor();
    await page.locator('.chat-input').fill('siema');
    await page.locator('.chat-send').click();
    await page.locator('.chat-room.on[data-room]', { hasText: 'Kuba_Gra' }).waitFor(); // a conversation from now on
    await page.locator('.chat-new').click();
    const go = page.locator('.modal-foot .btn.primary');
    assert.equal(await go.isDisabled(), true);
    await page.locator('.modal input.input').fill('Budowlańcy');
    await page.locator('.modal .chat-icons button').nth(2).click();
    await page.locator('.modal .chat-pick-row', { hasText: 'Ala_Buduje' }).click();
    await page.locator('.modal .chat-pick-row', { hasText: 'CelinaPL' }).click();
    await go.click();
    await page.locator('.chat-head b', { hasText: 'Budowlańcy' }).waitFor();
    assert.deepEqual((await acts()).find(([a]) => a === 'group')[1], { name: 'Budowlańcy', icon: 'crown', members: ['a'.repeat(32), 'c'.repeat(32)] });
    await page.locator('.chat-head button', { hasText: 'Osoby' }).click();
    assert.match(await page.locator('.chat-group').textContent(), /3 osoby.*HammerGraczZałożyciel grupy/);
    await page.locator('.chat-group .friend', { hasText: 'CelinaPL' }).locator('button').click();
    await page.locator('.modal .btn.danger', { hasText: 'Usuń' }).last().click();
    await page.locator('.chat-group .friend', { hasText: 'CelinaPL' }).waitFor({ state: 'detached' });
    await page.locator('.chat-group button', { hasText: 'Dodaj osobę' }).click();
    await page.locator('.menu button', { hasText: 'Bartek2010' }).click();
    await page.locator('.chat-group .friend', { hasText: 'Bartek2010' }).waitFor();
  });
});

ui('an invitation to a game goes out with the server and its version, and the other one is joined with a click', async () => {
  await withChat({}, async ({ page, nav, open }) => {
    await nav('chat');
    await open(DM);
    await page.locator('.chat-write button[title="Zaproś do gry"]').click();
    await page.locator('.modal .chat-place', { hasText: 'Mój survival' }).click();
    const card = page.locator('.chat-msg.mine .chat-join');
    assert.match(await card.textContent(), /Twoje zaproszenie do gry.*Mój survival.*Minecraft 1\.21\.8/);
    assert.equal(await card.locator('button').count(), 0, 'one does not join oneself');
    await open(GROUP);
    await page.locator('.chat-join button', { hasText: 'Dołącz' }).click();
    await page.locator('.modal .invite-head').waitFor();
    assert.match(await page.locator('.modal').textContent(), /mc\.hypixel\.net/);
  });
});

ui('report, delete, mute, block – each says what it does and asks when it cannot be undone', async () => {
  await withChat({}, async ({ page, acts, nav, badge, open }) => {
    await nav('chat');
    await open(GROUP);
    await badge.waitFor({ state: 'detached' }); // read first: a talk scrolled up at once stays unread, and shows its number, not the bell
    const more = async (text, item) => {
      const m = page.locator('.chat-msg', { hasText: text });
      await m.hover();
      await m.locator('.chat-more').click();
      await page.locator('.menu button', { hasText: item }).click();
    };
    await more('no siema', 'Zgłoś wiadomość');
    assert.match(await page.locator('.modal').textContent(), /no siema.*Innych rozmów nie widzi/s);
    assert.equal(await page.locator('.modal-foot .btn.primary').isDisabled(), true);
    await page.locator('.chat-reasons label', { hasText: 'Spam' }).click();
    await page.locator('.modal-foot .btn.primary').click();
    await page.locator('.toast', { hasText: 'Dziękujemy' }).waitFor();
    await more('ja mogę po 18', 'Usuń u wszystkich');
    await page.locator('.chat-msg.mine .gone', { hasText: 'Wiadomość usunięta' }).waitFor();
    await page.locator('.chat-head button[title="Więcej"]').click();
    await page.locator('.menu button', { hasText: 'Wycisz rozmowę' }).click();
    await page.locator('.chat-room.on .chat-room-side svg').waitFor();
    await open(DM);
    await page.locator('.chat-head button[title="Więcej"]').click();
    await page.locator('.menu button', { hasText: 'Zablokuj' }).click();
    assert.match(await page.locator('.modal').textContent(), /Zablokować CelinaPL\?/);
    await page.locator('.modal .btn.danger').click();
    await page.locator('.toast', { hasText: 'Zablokowano.' }).waitFor();
    const done = (await acts()).filter(([a]) => a !== 'read');
    assert.deepEqual(done.map(([a]) => a), ['report', 'delete', 'mute', 'block']);
    assert.equal(done[0][1].reason, 'spam');
  });
});

ui('the chat off, a ban, no internet, a website without the chat, friends not switched on – each with its own words', async () => {
  await withChat({}, async ({ page, nav, open }) => {
    await nav('friends');
    await page.locator('details.privacy > summary').click(); // (Prywatność is one folded line)
    const row = page.locator('.set-row', { hasText: 'Czat ze znajomymi' });
    await row.locator('label, .switch, input').first().click();
    await page.locator('.friend-write').first().waitFor({ state: 'detached' });
    await nav('chat');
    await page.locator('.chat-intro h2', { hasText: 'Czat jest wyłączony' }).waitFor();
    await page.locator('.chat-intro button', { hasText: 'Włącz czat' }).click();
    await open(DM);
    await page.evaluate(() => ((window.__chatStatus = 'offline'), window.__chatTell()));
    await page.locator('.chat-note', { hasText: 'Brak połączenia' }).waitFor();
    await page.evaluate(() => ((window.__chatStatus = 'on'), (window.__chatBan = 'Nie możesz teraz pisać na czacie. Jeśli to pomyłka, napisz do nas na Discordzie.'), window.__chatTell()));
    await page.locator('.chat-cannot', { hasText: 'Nie możesz teraz pisać' }).waitFor();
    assert.equal(await page.locator('.chat-input').count(), 0);
    await page.evaluate(() => ((window.__chatBan = null), (window.__chatStatus = 'missing'), window.__chatTell()));
    await page.locator('.chat-intro h2', { hasText: 'Czat ruszy już niedługo' }).waitFor();
  });
  await withChat({ before: { __chatFriendsOn: false } }, async ({ page, nav }) => {
    await nav('chat');
    await page.locator('.chat-intro button', { hasText: 'Włącz znajomych i czat' }).waitFor();
  });
});

ui('fits the smallest window and a narrow one, and speaks English', async () => {
  for (const [width, height] of [[1040, 660], [700, 700]]) {
    await withChat({ width, height }, async ({ page, nav, open }) => {
      await nav('chat');
      await open(GROUP);
      await page.locator('.chat-msg', { hasText: 'wbijajcie' }).waitFor();
      const measure = () => page.evaluate(() => {
        const v = document.getElementById('view');
        const w = document.querySelector('.chat-write').getBoundingClientRect();
        return { wide: v.scrollWidth > v.clientWidth, tall: v.scrollHeight > v.clientHeight + 1, inside: w.bottom <= innerHeight && w.width > 200 };
      });
      let box = await measure();
      for (let i = 0; i < 20 && box.tall; i += 1) box = (await page.waitForTimeout(100), await measure()); // (the page still slides in: that counts as height)
      assert.deepEqual(box, { wide: false, tall: false, inside: true }, `${width}×${height}`);
      if (width < 760) {
        await page.locator('.chat-back').click();
        await page.locator('.chat-rooms').waitFor();
      }
    });
  }
  await withChat({ lang: 'en' }, async ({ page, nav, open }) => {
    await nav('chat');
    await open(GROUP);
    await page.locator('.chat-sys', { hasText: 'HammerGracz creates the group' }).waitFor();
    assert.match(await page.locator('.chat-head').textContent(), /3 people · 2 online/);
    await page.locator('.chat-input').fill('ok');
    await page.keyboard.press('Enter');
    await page.locator('.chat-room.on small', { hasText: 'You:' }).waitFor();
  });
});

test('Czat in the launcher’s window', { skip }, async (t) => {
  browser = await chromium.launch();
  try {
    for (const [name, walk] of walks) await t.test(name, walk);
  } finally {
    await browser.close();
  }
});
