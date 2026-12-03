'use strict';

require('./helpers/setup');
const test = require('node:test');
const assert = require('node:assert/strict');
const f = require('../src/features/chatfilter');

test('swearing and slurs are caught – also spaced, leetspeak, accents, small caps, Cyrillic and markdown', () => {
  for (const t of ['kurwa', 'k u r w a', 'KURWĄ', 'sh1t', 'ｆｕｃｋ', 'ᴋᴜʀᴡᴀ', 'spierdalaj', 'n1gg3r', 'fuuuuck', '||kurwa||', '**f**uck', 'блять', 'hurensohn', 'putain', 'f.u.c.k']) {
    assert.ok(f.findBadWord(t), t);
  }
  assert.equal(f.findBadWord('nigger').kind, 'slur');
  assert.equal(f.findBadWord('kurwa').kind, 'profanity');
});

test('normal words pass', () => {
  for (const t of ['assassin', 'Scunthorpe', 'cocktail', 'class pass', 'Nigeria', 'snigger', 'ile kosztuje netflix?', 'pedał od roweru', 'ciotka', 'kurier', 'as soon as', 'I am a fan', 'skurczybyk', 'blat stołu', 'pula nagród', 'Fukushima']) {
    assert.equal(f.findBadWord(t), null, t);
  }
});

test('links are found, GIFs and normal dots are not links', () => {
  for (const t of ['https://x.com', 'check example.com', 'discord.gg/abc', 'www.test', 'example . com', 'example(dot)com', 'hxxps://bad', 'bit.ly/x']) assert.ok(f.findLink(t), t);
  for (const t of ['https://tenor.com/view/x-gif-1', '4.99', 'e.g. this', 'v1.2.3', 'image.png', 'ok.thanks', 'np. itd.', '5 p.m.', 'o 20.30', 'sure. it works']) assert.equal(f.findLink(t), null, t);
  assert.ok(f.findLink('https://tenor.com/x', { allowGifs: false }));
  assert.equal(f.findLink('see mysite.com', { allowedDomains: ['mysite.com'] }), null);
});

test('ordinary Polish chat on a Minecraft server is left alone: packs, numbers, mentions, the project\'s own address', () => {
  const { findBadWord, findLink, allowedDomains } = require('../src/features/chatfilter');
  const fine = [
    'najwyższa pora na update', 'wieczorową porą gram', 'jakie paki polecacie do pvp?', 'texture paki', 'pak!', 'ale kox!',
    'mam 455 fps', 'wersja 4.5.5', 'samsung a55', 'gramy 5v5', 'o 5:55 będę', 'pros and cons', 'ukrop', 'daj buzi', 'fita',
    'hej <@1234554551234567890> co tam', '<#1126455000000000000> tam pisz', 'super <:hammer:1300455123456789012>', '<@&455000000000000000> ping',
  ];
  for (const text of fine) assert.equal(findBadWord(text), null, text);
  // …and what it is there for still does not get through, however it is dressed up.
  const blocked = ['kurwa', 'k u r w a', 'kurrrwa', 'kurwaaa', 'sh!t', 'a$$', '4ss', 'f.u.c.k', 'fuuuck', 'shiiit', 'assssshole', 'n1gger', 'niggger', 'n!gger', 'b!tch', 'ty chuju', 'сука'];
  for (const text of blocked) assert.ok(findBadWord(text), text);

  // Links on #czat: the site itself and the places every answer points to are not „a link”; a missing space is not one either.
  const { env } = require('../src/env');
  const before = env.web.publicUrl;
  env.web.publicUrl = 'https://hammerclient.com';
  try {
    const domains = [...allowedDomains(), 'minecraft.net', 'modrinth.com'];
    assert.ok(allowedDomains().includes('hammerclient.com'), 'the own site is always allowed');
    for (const text of ['pobierz z hammerclient.com', 'https://hammerclient.com/hammer-plus', 'wejdź na minecraft.net', 'mody z modrinth.com/mod/sodium', 'ok.gg', 'no.to gramy']) assert.equal(findLink(text, { allowedDomains: domains }), null, text);
    for (const text of ['discord.gg/abc', 'zobacz evil-site.ru/free', 'bit.ly/xyz', 'wp.pl/abc', 'www.cos.pl', 'hammerclient.com.evil.ru']) assert.ok(findLink(text, { allowedDomains: domains }), text);
  } finally {
    env.web.publicUrl = before;
  }
});
