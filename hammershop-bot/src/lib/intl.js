'use strict';

/**
 * Date and number formatters, made once.
 *
 * `new Intl.DateTimeFormat(…)` – and `date.toLocaleString(locale, { … })`, which makes one inside – costs about 27 KB
 * of memory outside the JavaScript heap each time, and that memory is given back late or never: a formatter made per
 * request (the launcher's news, asked for by every open launcher every few minutes) grows the process until the
 * hosting kills it. So every place that formats a date takes its formatter from here: one per (locale, options) for
 * the life of the process.
 */

const made = new Map();
function cached(kind, Format, locale, options) {
  const key = `${kind}|${locale}|${JSON.stringify(options ?? {})}`;
  let format = made.get(key);
  if (!format) {
    format = new Format(locale, options);
    made.set(key, format);
  }
  return format;
}

/** Intl.DateTimeFormat for this locale and these options – the same object every time. */
const dateFormat = (locale, options) => cached('d', Intl.DateTimeFormat, locale, options);
/** Intl.NumberFormat for this locale and these options – the same object every time. */
const numberFormat = (locale, options) => cached('n', Intl.NumberFormat, locale, options);

const asDate = (when) => (when instanceof Date ? when : new Date(when));
/** date.toLocaleString(locale, options) / toLocaleDateString / toLocaleTimeString, without a new formatter per call. */
const dateText = (when, locale, options) => dateFormat(locale, options).format(asDate(when));
const dateParts = (when, locale, options) => Object.fromEntries(dateFormat(locale, options).formatToParts(asDate(when)).map((p) => [p.type, p.value]));

module.exports = { dateFormat, numberFormat, dateText, dateParts };
