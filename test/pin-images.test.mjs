import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pinText, fetchDigest } from '../scripts/pin-images.mjs';

const fake = async (name, tag) =>
  'sha256:' +
  (name + tag)
    .padEnd(64, '0')
    .replace(/[^a-f0-9]/g, 'a')
    .slice(0, 64);

test('pin-images: Dockerfile und Trivy bekommen einen Digest, das eigene Image nicht', async () => {
  const docker = readFileSync('Dockerfile', 'utf8');
  const { text, changes } = await pinText(docker, fake);
  assert.equal(changes.length, 2);
  assert.match(text, /FROM node:22-alpine@sha256:[a-f0-9]{64} AS build/);
  assert.match(text, /FROM nginxinc\/nginx-unprivileged:[\w.-]+-alpine@sha256:[a-f0-9]{64} AS runtime/);

  const ci = readFileSync('.github/workflows/ci.yml', 'utf8');
  const r = await pinText(ci, fake);
  assert.deepEqual(
    r.changes.map((c) => c.image),
    ['aquasec/trivy:0.69.3'],
  );
  assert.match(r.text, /inselduell3d:ci\n/); // selbst gebautes Image bleibt ohne Digest
});

test('pin-images: zweiter Lauf ändert nichts, ein neuer Digest ersetzt den alten', async () => {
  const once = (await pinText('FROM node:22-alpine AS build', fake)).text;
  assert.equal((await pinText(once, fake)).changes.length, 0);
  const other = async () => 'sha256:' + 'b'.repeat(64);
  const again = await pinText(once, other);
  assert.equal(again.text, `FROM node:22-alpine@sha256:${'b'.repeat(64)} AS build`);
});

test('pin-images: ungültige Antwort von Docker Hub wird abgelehnt', async () => {
  const fetchFn = async (url) =>
    url.includes('auth')
      ? { ok: true, json: async () => ({ token: 't' }) }
      : { ok: true, headers: { get: () => 'kaputt' } };
  await assert.rejects(fetchDigest('node', '22-alpine', fetchFn), /kein gültiger Digest/);
});
