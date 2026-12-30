'use strict';

/** The way a person goes to a tab of /admin: its part on top (Sklep, Gracze …), then the tab itself (a part with one tab has no second row). */
async function openTab(page, name) {
  const part = await page.evaluate((n) => document.querySelector(`#nav [data-tab="${n}"]`).closest('.nav-sub').dataset.of, name);
  await page.locator(`#nav [data-group="${part}"]`).click();
  const tab = page.locator(`#nav [data-tab="${name}"]`);
  if (await tab.isVisible()) await tab.click();
}

/** On a laptop the parts stand on one line and so do the tabs of the open part → [lines of the parts, lines of the tabs]. */
const navLines = (page) => page.evaluate(() => ['#nav-groups button', '.nav-sub:not([hidden]) button'].map((q) => new Set([...document.querySelectorAll(q)].map((b) => b.offsetTop)).size));

module.exports = { openTab, navLines };
