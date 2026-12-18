import test from 'node:test';
import assert from 'node:assert/strict';
import { WindParticles, WIND_BOX, SPEED_PER_WIND } from '../src/wind.js';
import { mulberry32 } from '../src/terrain.js';

const meanX = (w) => {
  let s = 0;
  for (let i = 0; i < w.count; i++) s += w.positions[i * 3];
  return s / w.count;
};

test('Teilchen treiben in Windrichtung, ungefähr mit der erwarteten Geschwindigkeit', () => {
  for (const wind of [4, -3]) {
    const w = new WindParticles(200, mulberry32(1));
    const before = Float32Array.from(w.positions);
    w.update(0.5, wind, 0);
    // Bewegung pro Teilchen; ein Sprung über den Kastenrand (Wrap-around) wird herausgerechnet
    const width = WIND_BOX.halfX * 2;
    let sum = 0;
    for (let i = 0; i < w.count; i++) {
      let d = w.positions[i * 3] - before[i * 3];
      if (d > width / 2) d -= width;
      else if (d < -width / 2) d += width;
      sum += d;
    }
    const drift = sum / w.count / 0.5;
    assert.equal(Math.sign(drift), Math.sign(wind), `Wind ${wind}: falsche Richtung`);
    assert.ok(
      Math.abs(drift - wind * SPEED_PER_WIND) < Math.abs(wind) * SPEED_PER_WIND * 0.6,
      `Wind ${wind}: Drift ${drift.toFixed(2)}`,
    );
  }
});

test('Teilchen bleiben im Kasten um die Kamera, auch nach langer Zeit und wenn die Kamera wandert', () => {
  const w = new WindParticles(150, mulberry32(2));
  for (let t = 0; t < 600; t++) w.update(1 / 30, 5, t * 0.2); // 20 s Sturm, Kamera fährt nach rechts
  const cx = 599 * 0.2;
  for (let i = 0; i < w.count; i++) {
    const x = w.positions[i * 3];
    const y = w.positions[i * 3 + 1];
    assert.ok(Math.abs(x - cx) <= WIND_BOX.halfX + 1e-6, `x außerhalb: ${x}`);
    assert.ok(y >= WIND_BOX.minY - 1 && y <= WIND_BOX.maxY + 1, `y außerhalb: ${y}`);
  }
});

test('Windstille: Teilchen schweben nur leicht', () => {
  const w = new WindParticles(200, mulberry32(3));
  const x0 = meanX(w);
  for (let t = 0; t < 30; t++) w.update(1 / 30, 0, 0);
  assert.ok(Math.abs(meanX(w) - x0) < 0.3);
});
