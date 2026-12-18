import test from 'node:test';
import assert from 'node:assert/strict';
import { FrameStats } from '../src/perf.js';

/** Uhr, die nur weiterläuft, wenn der Test es sagt */
function fakeClock() {
  let t = 0;
  return { now: () => t, advance: (ms) => (t += ms) };
}

test('Leistungsmessung: Abschnitte werden gemessen und geglättet', () => {
  const clock = fakeClock();
  const s = new FrameStats(clock.now, 0.5);
  assert.equal(s.get('Logik'), null, 'vor der ersten Messung kein Wert');

  s.begin('Logik');
  clock.advance(4);
  s.end('Logik');
  assert.equal(s.get('Logik')?.avg, 4, 'erster Wert direkt übernommen');

  s.begin('Logik');
  clock.advance(8);
  s.end('Logik');
  assert.equal(s.get('Logik')?.avg, 6, 'halb alter, halb neuer Wert');
  assert.equal(s.format(['Logik', 'Zeichnen']), 'Logik 6.0 ms');
});

test('Leistungsmessung: Spitzenwert der letzten Sekunde (Ruckler)', () => {
  const clock = fakeClock();
  const s = new FrameStats(clock.now);
  for (const ms of [2, 2, 30, 2]) {
    s.begin('Zeichnen');
    clock.advance(ms);
    s.end('Zeichnen');
    s.tick(0.3);
  }
  assert.equal(s.get('Zeichnen')?.peak, 30, 'nach einer Sekunde steht der Ruckler als Spitze da');
  for (let i = 0; i < 4; i++) {
    s.begin('Zeichnen');
    clock.advance(2);
    s.end('Zeichnen');
    s.tick(0.3);
  }
  assert.equal(s.get('Zeichnen')?.peak, 2, 'eine Sekunde später ist er vergessen');
});
