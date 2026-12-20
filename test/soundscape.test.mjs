import test from 'node:test';
import assert from 'node:assert/strict';
import { menuMusic, weather } from '../src/soundscape.js';
import { mixLevels } from '../src/sound.js';

test('Tonregler: gültige Null bleibt erhalten, fehlerhafte Pegel werden ersetzt', () => {
  assert.deepEqual(mixLevels({ music: 0, ambient: -1, effects: 2 }), { music: 0, ambient: 0.5, effects: 1 });
  assert.deepEqual(mixLevels({ music: NaN, ambient: '1', effects: 0.4 }), { music: 0.4, ambient: 0.5, effects: 0.4 });
});
test('Klanglandschaften unterscheiden sich, Wind reagiert in beide Richtungen', () => {
  const calm = weather('Wiese', 0, 0);
  assert.equal(calm.birds, true);
  assert.ok(weather('Wüste', 0, 5).surf < calm.surf);
  assert.ok(weather('Winter', 0, 5).cutoff < calm.cutoff);
  assert.deepEqual(weather('Wiese', -5, 5), weather('Wiese', 5, 5));
  assert.ok(weather('Wiese', -5, 5).gust > calm.gust);
  assert.deepEqual(weather('Wiese', 10, 5), weather('Wiese', 5, 5));
});
test('Menümusik hat ein Signal mit Reserve und eine stetige Schleifengrenze', () => {
  const samples = menuMusic();
  let peak = 0;
  for (const v of samples) peak = Math.max(peak, Math.abs(v));
  assert.ok(peak > 0.08 && peak < 0.7);
  assert.ok(Math.abs(samples[0] - samples.at(-1)) < 0.01);
});
