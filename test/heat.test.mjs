import test from 'node:test';
import assert from 'node:assert/strict';
import { Terrain, HEAT } from '../src/terrain.js';

const idx = (t, x) => Math.round((x + t.width / 2) / t.cell) + Math.round(t.depth / 2 / t.cell) * t.vx;

test('Krater glüht in der Mitte am stärksten, außerhalb gar nicht', () => {
  const t = new Terrain({ seed: 1 });
  t.heights.fill(5);
  t.explode(0, 5, 0, 4);
  assert.ok(t.heat[idx(t, 0)] > 0.99, 'Mitte nicht heiß');
  assert.ok(t.heat[idx(t, 3.5)] > 0 && t.heat[idx(t, 3.5)] < t.heat[idx(t, 0)], 'Rand nicht schwächer');
  assert.equal(t.heat[idx(t, 10)], 0, 'weit weg glüht etwas');
  assert.equal(t.geometry.attributes.heat.array, t.heat, 'Attribut teilt sich nicht das Array');
});

test('Glut kühlt mit fester Halbwertszeit ab und verschwindet ganz', () => {
  const t = new Terrain({ seed: 1 });
  t.heights.fill(5);
  t.explode(0, 5, 0, 4);
  const h0 = t.heat[idx(t, 0)];
  for (let i = 0; i < 60; i++) t.coolDown(HEAT.halfLife / 60);
  assert.ok(Math.abs(t.heat[idx(t, 0)] - h0 / 2) < 0.01, 'nach einer Halbwertszeit nicht halb so heiß');
  let left = 1;
  for (let i = 0; i < 60 * 20 && left > 0; i++) left = t.coolDown(1 / 60);
  assert.equal(left, 0);
  assert.ok(t.heat.every((h) => h === 0));
});

test('Neue Insel: keine Glut vom letzten Spiel', () => {
  const t = new Terrain({ seed: 1 });
  t.explode(0, t.heightAt(0, 0), 0, 4);
  t.generate(2);
  assert.ok(t.heat.every((h) => h === 0));
  assert.equal(t.coolDown(0.1), 0);
});
