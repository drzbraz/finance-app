import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { UpdateSettingsDto } from './update-settings.dto.js';

const errorsFor = (body: object) => validate(plainToInstance(UpdateSettingsDto, body));

describe('UpdateSettingsDto lastReportSeen', () => {
  it('accepts a YYYY-MM month', async () => {
    await expect(errorsFor({ lastReportSeen: '2026-11' })).resolves.toEqual([]);
  });

  it('is optional', async () => {
    await expect(errorsFor({})).resolves.toEqual([]);
  });

  it.each(['2026-1', '2026-11-01', 'nov', 202611])('rejects %j', async (value) => {
    const errors = await errorsFor({ lastReportSeen: value });
    expect(errors.map((e) => e.property)).toEqual(['lastReportSeen']);
  });
});
