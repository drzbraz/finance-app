import type { Transaction } from '../types.js';
import { normalize } from './normalize.js';

/**
 * A stable key for "the same merchant" across months: reference numbers, dates,
 * card suffixes and single-character fragments are ignored.
 * "NETFLIX.COM 12/11 *4821" and "Netflix.com" both give "netflix.com".
 */
export function descriptionKey(text: string): string {
  return normalize(text)
    .replace(/x{4,}\d*/g, ' ') // card suffixes, e.g. xxxx1234
    .replace(/[\d*#]/g, '') // digits, "*" and "#" markers
    .split(' ')
    .filter((word) => word.length > 1)
    .join(' ');
}

/** True when the date was entered in the app, not read from a spreadsheet cell. */
export function hasRealDate(t: Transaction): boolean {
  return !!t.date && !t.source;
}
