import type { Transaction } from '../types.js';
import { normalize } from './normalize.js';

/**
 * A stable key for "the same merchant" across months: reference numbers, dates,
 * card suffixes and fragments without letters are ignored.
 * "NETFLIX.COM 12/11 *4821" and "Netflix.com" both give "netflix.com";
 * "NETFLIX 05/12/2026" and "Netflix 12-11-2026" both give "netflix".
 *
 * Returns "" when the text has no letters left (e.g. "12-11-2026"). Callers must
 * treat "" as "no key" and skip grouping on it.
 */
export function descriptionKey(text: string): string {
  return normalize(text)
    .replace(/x{4,}\d*/g, ' ') // card suffixes, e.g. xxxx1234
    .replace(/[\d*#]/g, '') // digits, "*" and "#" markers
    .replace(/[^\p{L}.\s]/gu, ' ') // other punctuation separates words: "-eleven" -> " eleven"
    .split(' ')
    .map((word) => word.replace(/^\.+|\.+$/g, '')) // "ELEVEN." and "eleven" are the same merchant
    .filter((word) => word.length > 1 && /\p{L}/u.test(word))
    .join(' ');
}

/** True when the date was entered in the app, not read from a spreadsheet cell. */
export function hasRealDate(t: Transaction): boolean {
  return !!t.date && !t.source;
}
