import test from 'node:test';
import assert from 'node:assert/strict';
import { effectDefault, renderScale } from '../src/render-pipeline.js';

test('Bloom: an auf echter Grafikkarte, aus bei Software-Grafik, per Adresse erzwingbar', () => {
  assert.equal(effectDefault('', false), true);
  assert.equal(effectDefault('', true), false);
  assert.equal(effectDefault('?bloom=1', true), true);
  assert.equal(effectDefault('?debug&bloom=0', false), false);
  assert.equal(effectDefault('?reflect=1', true, 'reflect'), true);
  assert.equal(effectDefault('?bloom=1', true, 'reflect'), false, 'falscher Schlüssel gelesen');
});

test('Render-Auflösung: aus der Adresse, ungültige Werte ergeben volle Auflösung', () => {
  assert.equal(renderScale(''), 1);
  assert.equal(renderScale('?debug&scale=0.5'), 0.5);
  assert.equal(renderScale('?scale=0.1'), 1, 'zu klein');
  assert.equal(renderScale('?scale=3'), 1, 'zu groß');
  assert.equal(renderScale('?scale=abc'), 1);
});
