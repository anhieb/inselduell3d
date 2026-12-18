// ---------------------------------------------------------------------------
// SBOM (Software Bill of Materials) erzeugen und prüfen.
//
// Eine SBOM ist eine maschinenlesbare "Zutatenliste": welche Pakete in welcher
// Version im ausgelieferten Spiel stecken. Wird später eine Sicherheitslücke
// in einem Paket bekannt, sieht man anhand der SBOM sofort, ob man betroffen ist.
//
// Format: CycloneDX 1.5 (JSON), erzeugt mit dem in npm eingebauten "npm sbom".
// Nur Laufzeit-Pakete (--omit dev): Vite und Playwright landen nicht im Spiel.
//
// Zusätzlich: Lizenz-Prüfung. Erlaubt sind nur freizügige Lizenzen.
// Aufruf: npm run sbom   (schreibt nach dist/ wenn vorhanden, sonst ins Projekt)
// ---------------------------------------------------------------------------
import { execSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';

const ALLOWED_LICENSES = ['MIT', 'ISC', 'BSD-2-Clause', 'BSD-3-Clause', 'Apache-2.0', '0BSD'];

const json = execSync('npm sbom --sbom-format cyclonedx --omit dev', { encoding: 'utf8' });
const bom = JSON.parse(json);
const target = existsSync('dist') ? 'dist/sbom.cdx.json' : 'sbom.cdx.json';
writeFileSync(target, JSON.stringify(bom, null, 2));

const rows = bom.components.map((c) => {
  const licenses = (c.licenses ?? []).map((l) => l.license?.id ?? l.license?.name ?? l.expression).filter(Boolean);
  return { name: c.name, version: c.version, licenses };
});

console.log(`SBOM (CycloneDX ${bom.specVersion}) geschrieben: ${target}`);
console.table(rows.map((r) => ({ Paket: r.name, Version: r.version, Lizenz: r.licenses.join(', ') || '(unbekannt)' })));

const problems = rows.filter((r) => r.licenses.length === 0 || r.licenses.some((l) => !ALLOWED_LICENSES.includes(l)));
if (problems.length) {
  console.error(
    'Nicht erlaubte oder unbekannte Lizenzen:',
    problems.map((p) => `${p.name} (${p.licenses.join(', ') || '?'})`).join(', '),
  );
  process.exit(1);
}
console.log(`Lizenz-Prüfung ok: alle ${rows.length} Pakete haben eine erlaubte Lizenz.`);
