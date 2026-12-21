import { describe, expect, it } from 'vitest';
import { descriptionKey, hasRealDate } from '../src/text/key.js';
import { tx } from './helpers.js';

describe('descriptionKey', () => {
  it('ignores reference numbers, dates and card suffixes', () => {
    expect(descriptionKey('NETFLIX.COM 12/11 *4821')).toBe(descriptionKey('Netflix.com'));
  });

  it('ignores leading and trailing dots on words', () => {
    expect(descriptionKey('ELEVEN.')).toBe(descriptionKey('eleven'));
    expect(descriptionKey('Pingo Doce. Lisboa')).toBe('pingo doce lisboa');
  });

  it('drops digits and short words', () => {
    expect(descriptionKey('Spotify P0A1B2')).toBe('spotify pab');
  });

  it('strips accents, case and extra spaces', () => {
    expect(descriptionKey('Água  Lisboa')).toBe('agua lisboa');
  });

  it('drops card suffixes like xxxx1234', () => {
    expect(descriptionKey('Pingo Doce xxxx1234')).toBe(descriptionKey('pingo doce'));
  });

  it('drops # markers', () => {
    expect(descriptionKey('Uber #23 Trip')).toBe('uber trip');
  });

  it('drops full dates with slash or dash separators (regression)', () => {
    expect(descriptionKey('NETFLIX 05/12/2026')).toBe('netflix');
    expect(descriptionKey('Netflix 12-11-2026')).toBe('netflix');
    expect(descriptionKey('NETFLIX 05/12/2026')).toBe(descriptionKey('Netflix 12-11-2026'));
  });

  it('turns punctuation between words into a separator (7-Eleven -> eleven)', () => {
    expect(descriptionKey('7-Eleven')).toBe('eleven');
    expect(descriptionKey('-eleven')).toBe('eleven');
  });

  it('returns an empty string when nothing is left', () => {
    expect(descriptionKey('  12 * 34 # /  ')).toBe('');
  });
});

describe('hasRealDate', () => {
  it('is true for a date typed in the app (no source cell)', () => {
    expect(hasRealDate({ ...tx(), date: '2026-11-12' })).toBe(true);
  });

  it('is false when the date came from a spreadsheet cell', () => {
    expect(hasRealDate({ ...tx(), date: '2026-11-12', source: { sheet: 'x', cell: 'C5' } })).toBe(false);
  });

  it('is false without a date', () => {
    expect(hasRealDate({ ...tx(), date: undefined })).toBe(false);
  });
});
