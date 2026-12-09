'use strict';

/**
 * Discord's markdown outside Discord. Texts the team writes in the panel for Discord (a partner's description:
 * **pogrubienie**, *kursywa*, __podkreślenie__, ~~przekreślenie~~, `kod`, [link](https://…), # nagłówek, -# mały tekst,
 * > cytat, - lista) work on Discord as they are; the website shows the same formatting as HTML (toHtml), and places that
 * take only plain text – the launcher's featured card – get the words without the markers (strip).
 *
 * Discord-only bits the web cannot show (custom emojis, mentions, timestamps, slash-command links) are left out. Links
 * on the web are https only. Everything else is escaped first: nothing the panel sends ends up as HTML of its own.
 */

/** Custom emojis, user / role / channel mentions, slash-command links, timestamps. */
const DISCORD_ONLY = [/<a?:\w{1,32}:\d{15,25}>/g, /<(?:#|@[!&]?)\d{15,25}>/g, /<\/[\w -]{1,32}:\d{15,25}>/g, /<t:-?\d{1,13}(?::[tTdDfFR])?>/g];

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** A bare address ends before trailing punctuation – „wejdź na https://x.pl.” keeps the dot as text. */
const BARE_URL = /https:\/\/[^\s<>"'`]+/g;
const trimUrl = (url) => {
  let u = url.replace(/[.,!?:;]+$/, '');
  if (u.endsWith(')') && (u.match(/\(/g) ?? []).length < (u.match(/\)/g) ?? []).length) u = u.slice(0, -1);
  return u;
};
const isHttps = (url) => {
  try {
    return new URL(url).protocol === 'https:';
  } catch {
    return false;
  }
};

function withoutDiscordOnly(text) {
  let s = String(text ?? '').replace(/\u0000/g, '').replace(/\r\n?/g, '\n');
  for (const re of DISCORD_ONLY) s = s.replace(re, '');
  return s;
}

/** Bold, underline, strike, spoiler, italic – on text already escaped (the markers are plain ASCII, untouched by esc). */
function inline(s) {
  return s
    .replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, '<strong>$1</strong>')
    .replace(/__(?=\S)([\s\S]*?\S)__/g, '<u>$1</u>')
    .replace(/~~(?=\S)([\s\S]*?\S)~~/g, '<s>$1</s>')
    .replace(/\|\|(?=\S)([\s\S]*?\S)\|\|/g, '$1')
    .replace(/(^|[^\w*])\*(?=[^\s*])([^*\n]*?[^\s*])\*(?![\w*])/g, '$1<em>$2</em>')
    .replace(/(^|[^\w_])_(?=[^\s_])([^_\n]*?[^\s_])_(?![\w_])/g, '$1<em>$2</em>');
}

/** Headings, small text, quotes and lists, line by line (escaped text: „>” is „&gt;” by now). */
function lines(s) {
  return s
    .split('\n')
    .map((line) => {
      let m = /^[ \t]*#{1,3}[ \t]+(.*)$/.exec(line);
      if (m) return `<strong class="md-h">${m[1]}</strong>`;
      m = /^[ \t]*-#[ \t]+(.*)$/.exec(line);
      if (m) return `<small>${m[1]}</small>`;
      line = line.replace(/^[ \t]*&gt;(?:&gt;&gt;)?[ \t]?/, '');
      return line.replace(/^([ \t]*)[-*][ \t]+(?=\S)/, '$1• ');
    })
    .join('\n');
}

/**
 * Discord markdown → HTML for a page (keeps the lines: the element shows them with white-space: pre-line). Code and
 * links are taken out first, so nothing inside them is read as formatting.
 */
function toHtml(text) {
  const kept = [];
  const keep = (html) => `\u0000${kept.push(html) - 1}\u0000`;
  const link = (url, label) => `<a href="${esc(url)}" target="_blank" rel="noopener nofollow ugc">${label}</a>`;
  let s = withoutDiscordOnly(text)
    .replace(/```(?:[\w+-]{1,20}\n)?([\s\S]*?)```/g, (_, code) => keep(`<code>${esc(code.replace(/^\n|\n$/g, ''))}</code>`))
    .replace(/``([^`]+?)``|`([^`\n]+?)`/g, (_, a, b) => keep(`<code>${esc(a ?? b)}</code>`))
    .replace(/\[([^\]\n]{1,200})\]\(<?(https:\/\/[^\s)>]+)>?\)/g, (all, label, url) => (isHttps(url) ? keep(link(url, inline(esc(label)))) : all))
    .replace(/<(https:\/\/[^\s>]+)>/g, (all, url) => (isHttps(url) ? keep(link(url, esc(url))) : all))
    .replace(BARE_URL, (all) => {
      const url = trimUrl(all);
      return isHttps(url) ? keep(link(url, esc(url))) + esc(all.slice(url.length)) : all;
    });
  s = inline(lines(esc(s)));
  // (a link's label may hold code – kept inside kept – so twice)
  for (let i = 0; i < 2; i += 1) s = s.replace(/\u0000(\d+)\u0000/g, (_, n) => kept[Number(n)] ?? '');
  return s;
}

/** Discord markdown → the same words without the markers, for plain-text places (lines kept; squeeze them yourself). */
function strip(text) {
  return withoutDiscordOnly(text)
    .replace(/```(?:[\w+-]{1,20}\n)?([\s\S]*?)```/g, '$1')
    .replace(/\[([^\]\n]{1,200})\]\(<?(https?:\/\/[^\s)>]+)>?\)/g, '$1')
    .replace(/<(https?:\/\/[^\s>]+)>/g, '$1')
    .replace(/^[ \t]*(?:#{1,3}|-#)[ \t]+/gm, '')
    .replace(/^[ \t]*>(?:>>)?[ \t]?/gm, '')
    .replace(/^([ \t]*)[-*][ \t]+(?=\S)/gm, '$1• ')
    .replace(/\*\*|__|~~|\|\||`/g, '')
    .replace(/(^|[^\w*])\*(?=[^\s*])([^*\n]*?[^\s*])\*(?![\w*])/g, '$1$2')
    .replace(/(^|[^\w_])_(?=[^\s_])([^_\n]*?[^\s_])_(?![\w_])/g, '$1$2');
}

/**
 * The text on its way into a Discord message as markdown: a code block left open (or cut open) would swallow
 * everything after it in the same message – it is closed.
 */
function forDiscord(text) {
  const s = String(text ?? '');
  return (s.match(/```/g) ?? []).length % 2 ? `${s}\n\`\`\`` : s;
}

module.exports = { toHtml, strip, forDiscord };
