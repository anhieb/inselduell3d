// ---------------------------------------------------------------------------
// Container-Images auf ihren Digest festlegen (sha256:...).
//
//   npm run pin-images            Digests holen und in Dockerfile und ci.yml eintragen
//   npm run pin-images -- --check nur anzeigen, nichts ändern
//
// Warum: Ein Tag wie "node:22-alpine" ist nur ein Name. Der Herausgeber (oder ein Angreifer mit
// seinem Zugang) kann ihn jederzeit auf ein anderes Image zeigen lassen. Ein Digest ist die
// Prüfsumme des Inhalts: Ändert sich auch nur ein Byte, passt er nicht mehr, und Docker bricht ab.
//
// Der Tag bleibt zur Lesbarkeit stehen: "node:22-alpine@sha256:abc...". Docker nutzt dann den Digest.
// Später hält Dependabot (package-ecosystem: docker) die Digests im Dockerfile aktuell.
//
// Braucht nur Node und Internet (Docker Hub), kein installiertes Docker.
// ---------------------------------------------------------------------------

import { readFileSync, writeFileSync } from 'node:fs';

/** Dateien und die Images darin. Nur offizielle Images von Docker Hub. */
const FILES = ['Dockerfile', '.github/workflows/ci.yml'];
/** Selbst gebaute Images: gibt es auf Docker Hub nicht, bleiben unverändert */
const LOCAL = new Set(['inselduell3d']);
const IMAGE_RE =
  /(?<prefix>FROM\s+|docker run\s[^\n]*?\s)(?<name>[a-z][a-z0-9._/-]*):(?<tag>[A-Za-z0-9._-]+)(?:@sha256:[a-f0-9]{64})?/g;

/**
 * Digest eines Images auf Docker Hub (der Index über alle Plattformen, wie "docker pull" ihn nutzt).
 * @param {string} name z. B. "node" oder "nginxinc/nginx-unprivileged"
 * @param {string} tag z. B. "22-alpine"
 */
export async function fetchDigest(name, tag, fetchFn = fetch) {
  const repo = name.includes('/') ? name : `library/${name}`;
  const auth = await fetchFn(`https://auth.docker.io/token?service=registry.docker.io&scope=repository:${repo}:pull`);
  if (!auth.ok) throw new Error(`Anmeldung bei Docker Hub fehlgeschlagen (${auth.status})`);
  const { token } = await auth.json();
  const res = await fetchFn(`https://registry-1.docker.io/v2/${repo}/manifests/${tag}`, {
    method: 'HEAD',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: [
        'application/vnd.oci.image.index.v1+json',
        'application/vnd.docker.distribution.manifest.list.v2+json',
        'application/vnd.docker.distribution.manifest.v2+json',
      ].join(', '),
    },
  });
  if (!res.ok) throw new Error(`${name}:${tag} nicht gefunden (${res.status})`);
  const digest = res.headers.get('docker-content-digest');
  if (!/^sha256:[a-f0-9]{64}$/.test(digest ?? '')) throw new Error(`${name}:${tag}: kein gültiger Digest erhalten`);
  return digest;
}

/**
 * Ersetzt alle Image-Angaben im Text durch "name:tag@digest".
 * @param {string} text
 * @param {(name: string, tag: string) => Promise<string>} digestOf
 * @returns {Promise<{ text: string, changes: { image: string, digest: string }[] }>}
 */
export async function pinText(text, digestOf) {
  const found = [...text.matchAll(IMAGE_RE)];
  const changes = [];
  let out = text;
  for (const m of found) {
    const { prefix, name, tag } = /** @type {Record<string, string>} */ (m.groups);
    if (LOCAL.has(name)) continue;
    const digest = await digestOf(name, tag);
    const pinned = `${prefix}${name}:${tag}@${digest}`;
    if (m[0] !== pinned) changes.push({ image: `${name}:${tag}`, digest });
    out = out.replace(m[0], pinned);
  }
  return { text: out, changes };
}

// Direkt aufgerufen: Dateien bearbeiten
if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('pin-images.mjs')) {
  const check = process.argv.includes('--check');
  const cache = new Map();
  const digestOf = async (name, tag) => {
    const key = `${name}:${tag}`;
    if (!cache.has(key)) cache.set(key, await fetchDigest(name, tag));
    return cache.get(key);
  };
  let total = 0;
  for (const file of FILES) {
    const before = readFileSync(file, 'utf8');
    const { text, changes } = await pinText(before, digestOf);
    for (const c of changes) console.log(`${file}: ${c.image} -> ${c.digest}`);
    total += changes.length;
    if (!check && text !== before) writeFileSync(file, text);
  }
  console.log(
    total ? (check ? `${total} Änderung(en) möglich.` : `${total} Image(s) festgelegt.`) : 'Alles schon aktuell.',
  );
}
