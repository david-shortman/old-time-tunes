import { spokenTime } from '../src/app/lib/repository';

describe('spokenTime', () => {
  const now = new Date(2026, 11, 23, 21, 0);
  const at = (day: number, h: number, min = 0) =>
    spokenTime(new Date(2026, 11, day, h, min).toISOString(), now);

  it('names the part of today', () => {
    expect(at(23, 8, 5)).toMatch(/^This morning, 8:05/);
    expect(at(23, 14)).toMatch(/^This afternoon/);
    expect(at(23, 19, 42)).toMatch(/^Tonight, 7:42/);
  });

  it('counts calendar days, not 24-hour spans', () => {
    expect(at(22, 23, 59)).toMatch(/^Yesterday/);
    expect(at(18, 20)).toMatch(/^Friday/);
    expect(at(10, 20)).toMatch(/^December 10/);
  });
});
