import { findKey } from './chord-chart';
import { madeUpTune } from './made-up-tunes';
import { settle } from './settle';

describe('settling on where the parts are', () => {
  const tune = madeUpTune({
    seed: 11,
    tonic: 2,
    mode: 'major',
    guitar: true,
    barSeconds: 1.2,
  });

  it('comes out the same every time, with the parts where they were played', async () => {
    const l = await settle(tune.melody, tune.heard);
    expect((await settle(tune.melody, tune.heard)).pulse).toEqual(l.pulse);
    const { sections } = findKey(l).layout;
    for (const { label, start } of tune.parts)
      expect(
        sections.some(
          (s) => s.label === label && Math.abs(l.pulse[s.from] - start) < 0.2
        )
      ).toBe(true);
  });

  it('copes with next to nothing', async () => {
    const l = await settle(tune.melody.slice(0, 9), tune.melody.slice(0, 9));
    expect(l.pulse.length).toBeGreaterThan(0);
  });
});
