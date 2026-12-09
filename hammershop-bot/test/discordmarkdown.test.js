'use strict';

// Discord's markdown outside Discord (src/lib/discordMarkdown.js): a partner's description written for Discord shows on
// the website as the same formatting – safely: everything escaped, links https only – and as plain words in the launcher.
const test = require('node:test');
const assert = require('node:assert/strict');
const { toHtml, strip, forDiscord } = require('../src/lib/discordMarkdown');

test('toHtml: bold, italic, underline, strike, spoiler, code, links, headings, small text, quotes and lists', () => {
  assert.equal(toHtml('**a** *b* _c_ __d__ ~~e~~ ||f|| `g`'), '<strong>a</strong> <em>b</em> <em>c</em> <u>d</u> <s>e</s> f <code>g</code>');
  assert.equal(toHtml('# Duży\n## Średni\n-# mały\n> cytat\n>>> długi cytat\n- jeden\n* dwa\n1. trzy'), '<strong class="md-h">Duży</strong>\n<strong class="md-h">Średni</strong>\n<small>mały</small>\ncytat\ndługi cytat\n• jeden\n• dwa\n1. trzy');
  assert.equal(toHtml('[**Strona**](https://kraina.pl/a?x=1&y=2)'), '<a href="https://kraina.pl/a?x=1&amp;y=2" target="_blank" rel="noopener nofollow ugc"><strong>Strona</strong></a>');
  assert.equal(toHtml('Wejdź na https://kraina.pl/start. Albo <https://kraina.pl>!'), 'Wejdź na <a href="https://kraina.pl/start" target="_blank" rel="noopener nofollow ugc">https://kraina.pl/start</a>. Albo <a href="https://kraina.pl" target="_blank" rel="noopener nofollow ugc">https://kraina.pl</a>!');
  assert.equal(toHtml('```\n**nie pogrubione**\n```'), '<code>**nie pogrubione**</code>');
  assert.equal(toHtml('nick_z_podkreslnikiem 2*3*4 a * b'), 'nick_z_podkreslnikiem 2*3*4 a * b', 'stars and underscores inside words stay');
});

test('toHtml is safe: HTML escaped, links https only, Discord-only bits left out', () => {
  assert.equal(toHtml('<script>alert(1)</script> "x" & \'y\''), '&lt;script&gt;alert(1)&lt;/script&gt; &quot;x&quot; &amp; &#39;y&#39;');
  assert.equal(toHtml('[zły](javascript:alert(1)) [stary](http://kraina.pl)'), '[zły](javascript:alert(1)) [stary](http://kraina.pl)');
  // a quote never gets into an address: the link ends before it, the rest is plain escaped text
  assert.equal(toHtml('[x](https://a.pl" onmouseover="alert(1))'), '[x](<a href="https://a.pl" target="_blank" rel="noopener nofollow ugc">https://a.pl</a>&quot; onmouseover=&quot;alert(1))');
  assert.equal(toHtml('Hej <@123456789012345678> <#123456789012345678> <:hs:123456789012345678> <t:1700000000:R>!'), 'Hej    !');
  assert.equal(toHtml('a\u0000b'), 'ab');
  assert.equal(toHtml(null), '');
});

test('strip: the words without the markers, for the launcher', () => {
  assert.equal(strip('**Promo** – *najlepsze* __eventy__ ~~stare~~ ||sekret|| `kod`'), 'Promo – najlepsze eventy stare sekret kod');
  assert.equal(strip('# Nagłówek\n-# mały\n> cytat\n- punkt\n[Strona](https://kraina.pl) <https://x.pl>'), 'Nagłówek\nmały\ncytat\n• punkt\nStrona https://x.pl');
  assert.equal(strip('nick_z_podkreslnikiem 2*3'), 'nick_z_podkreslnikiem 2*3');
});

test('forDiscord: a code block left open is closed, everything else stays as typed', () => {
  assert.equal(forDiscord('**a** ```kod'), '**a** ```kod\n```');
  assert.equal(forDiscord('```kod```'), '```kod```');
  assert.equal(forDiscord('zwykły tekst'), 'zwykły tekst');
});
