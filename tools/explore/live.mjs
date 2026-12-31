/**
 * Live test: made-up tunes played into the browser's microphone, and the chord on the screen compared with the true
 * one five times a second. Runs in real time, about a minute and a half.
 *
 *   npx nx run ott-app:export && node tools/explore/live.mjs
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { madeUpTune } from '../../libs/react/playback/src/lib/made-up-tunes.ts';
import { HERE, PHONE, open, serve } from './app.mjs';
import { NAMES, plain, sound } from './synth.mjs';

const OUT = join(HERE, 'out', 'live');
/** part of a take's name, to run only those */
const only = process.argv[2] ?? '';
const TAKES = [
  { name: 'guitar', seed: 5, tonic: 2, mode: 'major', guitar: true },
  {
    name: 'guitar, slow phone',
    seed: 9,
    tonic: 9,
    mode: 'mixolydian',
    guitar: true,
    slow: 4,
  },
  { name: 'fiddle alone', seed: 7, tonic: 9, mode: 'dorian' },
];
await mkdir(OUT, { recursive: true });
const site = await serve();
await Promise.all(
  TAKES.filter((t) => t.name.includes(only)).map(
    async ({ name, slow, ...options }, i) => {
      const tune = madeUpTune({ barSeconds: 1.2, timesThrough: 2, ...options });
      const file = join(OUT, `${i}.wav`);
      await writeFile(file, sound(tune));
      const browser = await open('chromium', {
        args: [
          '--use-fake-device-for-media-stream',
          '--use-fake-ui-for-media-stream',
          `--use-file-for-fake-audio-capture=${file}%noloop`,
          '--autoplay-policy=no-user-gesture-required',
        ],
      });
      const page = await (
        await browser.newContext({ ...PHONE, permissions: ['microphone'] })
      ).newPage();
      page.on('pageerror', (e) => console.log(name, 'PAGE ERROR', e.message));
      try {
        await page.goto(`${site.url}/chords`);
        // fetch the part that listens first, as someone who has used it before would have
        await page.evaluate(async (first) => {
          const cache = await caches.open('ott-transcribe-v1');
          await cache.addAll([
            '/model/nmp.onnx',
            '/ort/ort-wasm-simd-threaded.wasm',
          ]);
          const real = navigator.mediaDevices.getUserMedia.bind(
            navigator.mediaDevices
          );
          navigator.mediaDevices.getUserMedia = async (c) => {
            const s = await real(c);
            // the clock starts from when the first note gets here, not from when we asked for it
            const ear = new AudioContext();
            const meter = ear.createAnalyser();
            meter.fftSize = 2048;
            window.source = ear.createMediaStreamSource(s); // or the browser may drop it
            window.source.connect(meter);
            const level = new Float32Array(2048);
            const opened = performance.now();
            const timer = setInterval(() => {
              meter.getFloatTimeDomainData(level);
              if (!level.some((v) => Math.abs(v) > 0.05)) return;
              window.began = performance.now() - first * 1000;
              window.late = (window.began - opened) / 1000;
              clearInterval(timer);
            }, 5);
            return s;
          };
        }, Math.min(...tune.heard.map((n) => n.startTimeSeconds)));
        await page.getByRole('button', { name: 'Follow along live' }).click();
        await page.waitForFunction(() => window.began);
        // only now, or the stopwatch above would start late too
        if (slow)
          await (
            await page.context().newCDPSession(page)
          ).send('Emulation.setCPUThrottlingRate', { rate: slow });
        const length = tune.chords[tune.chords.length - 1].end;
        const seen = page.evaluate(
          (until) =>
            new Promise((resolve) => {
              const out = [];
              const timer = setInterval(() => {
                const t = (performance.now() - window.began) / 1000;
                out.push([
                  t,
                  document.querySelector('main strong')?.textContent,
                  document.querySelector('main header p')?.textContent,
                ]);
                if (t > until) {
                  clearInterval(timer);
                  resolve(out);
                }
              }, 200);
            }),
          length
        );
        setTimeout(
          () =>
            page
              .screenshot({ path: join(OUT, `${i}-early.png`) })
              .catch(() => undefined),
          8000
        );
        setTimeout(
          () =>
            page
              .screenshot({ path: join(OUT, `${i}-later.png`) })
              .catch(() => undefined),
          60000
        );
        const said = await seen;
        await writeFile(
          join(OUT, `${i}.json`),
          JSON.stringify({ said, chords: tune.chords, parts: tune.parts })
        );
        const late = await page.evaluate(() => window.late);
        const thinking = (
          await page.evaluate(() =>
            performance.getEntriesByName('think').map((e) => e.duration)
          )
        ).sort((a, b) => a - b);
        const score = (from, to) => {
          const some = said.filter(([t]) => t >= from && t < to);
          const right = some.filter(([t, text]) => {
            const c = tune.chords.find((x) => x.start <= t && t < x.end);
            return (
              c &&
              plain(text) ===
                `${NAMES[parseInt(c.chord, 10)]}${
                  c.chord.endsWith('m') ? 'm' : ''
                }`
            );
          });
          return `${Math.round((100 * right.length) / some.length)}%`;
        };
        const [a1, a2, b1, b2, again] = tune.parts.map((p) => p.start);
        console.log(
          `${name}: first A ${score(a1, a2)}, second A ${score(
            a2,
            b1
          )}, first B ${score(b1, b2)}, second B ${score(
            b2,
            again
          )}, second time through ${score(
            again,
            length
          )}. Started ${late.toFixed(
            1
          )}s after the microphone opened (over 1 means don't trust this run). Each rethink ${Math.round(
            thinking[thinking.length >> 1]
          )} ms, slowest ${Math.round(
            thinking[thinking.length - 1]
          )}. Key at the end: ${said[said.length - 1][2]} (${
            NAMES[options.tonic]
          } ${options.mode})`
        );
      } catch (e) {
        console.log(
          name,
          'FAILED',
          e.message.split('\n')[0],
          (
            await page
              .locator('main')
              .innerText()
              .catch(() => '')
          ).slice(0, 200)
        );
      }
      await browser.close();
    }
  )
);
site.close();
