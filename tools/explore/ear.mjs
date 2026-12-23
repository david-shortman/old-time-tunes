/**
 * Ear test: would the player teach the right notes?
 * A learner taps through notes in order, so what counts is the order of pitches, not milliseconds.
 *
 *   node tools/explore/ear.mjs [part of a take's name]
 */
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { TAKES, bringIn, nameIt, open, saved, serve, workOut } from './app.mjs';
import { compare } from './compare.mjs';

const only = process.argv[2] ?? '';
const takes = (await readdir(TAKES))
  .filter((f) => f.endsWith('.wav') && f.includes(only))
  .map((f) => f.slice(0, -4));
const site = await serve();
const browser = await open();
const results = [];
const queue = [...takes];
const t0 = Date.now();
await Promise.all(
  Array.from({ length: 4 }, async () => {
    const page = await (await browser.newContext()).newPage();
    for (let take; (take = queue.shift()); ) {
      const truth = JSON.parse(
        await readFile(join(TAKES, `${take}.truth.json`))
      );
      try {
        const id = await bringIn(page, site.url, join(TAKES, `${take}.wav`));
        await nameIt(
          page,
          take,
          truth.key === 'A modal' ? 'A modal' : truth.key[0],
          truth.key[0] === 'A' ? 'AEAE' : 'GDAE'
        );
        const began = Date.now();
        await workOut(page, site.url, id);
        const seconds = (Date.now() - began) / 1000;
        const rec = await saved(page, id);
        results.push({
          take,
          tune: truth.tune,
          way: truth.way,
          seconds,
          truthKey: truth.key,
          key: rec.grid?.key,
          bpm: rec.grid?.bpm,
          ...compare(
            truth.notes.map((x) => x.pitch),
            rec.transcription.map((x) => x.pitchMidi)
          ),
          played: truth.notes.map((x) => x.pitch),
          got: rec.transcription.map((x) => x.pitchMidi),
        });
      } catch (e) {
        results.push({
          take,
          tune: truth.tune,
          way: truth.way,
          failed: e.message.split('\n')[0],
        });
      }
    }
  })
);
await browser.close();
site.close();
await writeFile(join(TAKES, 'ear.json'), JSON.stringify(results, null, 1));

const sum = (rs, k) => rs.reduce((s, r) => s + r[k], 0);
const ways = [...new Set(results.map((r) => r.way))];
console.log(
  'way       notes  wrong(octave)  missed  extra(before tune)  runs of 8 with nothing wrong  key right'
);
for (const w of ways) {
  const rs = results.filter((r) => r.way === w && !r.failed);
  if (!rs.length) continue;
  console.log(
    `${w.padEnd(9)} ${String(sum(rs, 'notes')).padStart(5)}  ${`${sum(
      rs,
      'wrong'
    )} (${sum(rs, 'octave')})`.padEnd(13)}  ${String(sum(rs, 'missed')).padEnd(
      6
    )}  ${`${sum(rs, 'extra')} (${sum(rs, 'before')})`.padEnd(18)}  ${`${sum(
      rs,
      'clean'
    )} of ${sum(rs, 'runs')}`.padEnd(28)}  ${
      rs.filter((r) => r.key === r.truthKey).length
    } of ${rs.length}`
  );
}
for (const r of results.filter((x) => x.failed))
  console.log('FAILED', r.take, r.failed);
console.log(
  `${results.length} takes in ${Math.round(
    (Date.now() - t0) / 1000
  )}s; slowest to work out ${Math.max(
    ...results.map((r) => r.seconds ?? 0)
  ).toFixed(1)}s`
);
