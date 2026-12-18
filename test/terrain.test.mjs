import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Terrain, MAX_SLOPE } from '../src/terrain.js';
import { Projectile } from '../src/projectile.js';

const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg ?? ''} erwartet ${b}, war ${a}`);

test('Terrain ist pro Seed deterministisch und unterscheidet sich zwischen Seeds', () => {
  const a = new Terrain({ seed: 7 });
  const b = new Terrain({ seed: 7 });
  const c = new Terrain({ seed: 8 });
  assert.deepEqual(a.heights, b.heights);
  assert.notDeepEqual(a.heights, c.heights);
});

test('Terrain: Inselform - Rand unter Wasser, Mitte trocken, alle Werte endlich', () => {
  for (const seed of [1, 7, 42, 1234, 9999]) {
    const t = new Terrain({ seed });
    assert.ok(t.heights.every(Number.isFinite), `seed ${seed}: nicht-endliche Hoehe`);
    for (let i = 0; i < t.vx; i++) {
      assert.ok(t.heights[i] < t.waterLevel, `seed ${seed}: Rand (z=0) nicht unter Wasser`);
      assert.ok(t.heights[(t.vz - 1) * t.vx + i] < t.waterLevel, `seed ${seed}: Rand (z=max) nicht unter Wasser`);
    }
    for (let j = 0; j < t.vz; j++) {
      assert.ok(t.heights[j * t.vx] < t.waterLevel, `seed ${seed}: linker Rand nicht unter Wasser`);
      assert.ok(t.heights[j * t.vx + t.nx] < t.waterLevel, `seed ${seed}: rechter Rand nicht unter Wasser`);
    }
    // Spielbereich (Mittellinie z=0, x in -40..40) bleibt über Wasser
    for (let x = -40; x <= 40; x += 1) {
      assert.ok(t.heightAt(x, 0) > 1, `seed ${seed}: Spielbereich bei x=${x} zu tief (${t.heightAt(x, 0).toFixed(2)})`);
    }
  }
});

test('heightAt: trifft Gitterpunkte exakt und interpoliert bilinear', () => {
  const t = new Terrain({ seed: 7 });
  const i = 100;
  const j = 20;
  const x = -t.width / 2 + i * t.cell;
  const z = -t.depth / 2 + j * t.cell;
  near(t.heightAt(x, z), t.heights[j * t.vx + i], 1e-4, 'Gitterpunkt');
  const mid =
    (t.heights[j * t.vx + i] +
      t.heights[j * t.vx + i + 1] +
      t.heights[(j + 1) * t.vx + i] +
      t.heights[(j + 1) * t.vx + i + 1]) /
    4;
  near(t.heightAt(x + t.cell / 2, z + t.cell / 2), mid, 1e-4, 'Zellmitte');
  assert.equal(t.heightAt(1000, 0), t.floorY, 'ausserhalb der Karte = Meeresboden');
});

test('explode: schneidet Krater mit richtiger Tiefe, hebt nie Gelaende an, laesst Umgebung unberuehrt', () => {
  const t = new Terrain({ seed: 7 });
  const before = Float32Array.from(t.heights);
  const cx = 0;
  const cz = 0;
  const cy = t.heightAt(cx, cz);
  const r = 4;
  const res = t.explode(cx, cy, cz, r);
  assert.ok(res.changed && res.removed > 0);

  near(t.heightAt(cx, cz), cy - r, 0.35, 'Kraterboden');
  let lowered = 0;
  for (let k = 0; k < t.heights.length; k++) {
    assert.ok(t.heights[k] <= before[k] + 1e-6, 'Hoehe wurde angehoben');
    if (t.heights[k] < before[k] - 1e-6) lowered++;
    const i = k % t.vx;
    const j = Math.floor(k / t.vx);
    const d = Math.hypot(-t.width / 2 + i * t.cell - cx, -t.depth / 2 + j * t.cell - cz);
    // Innerhalb von 3.2 * Radius darf das Gelände nachrutschen (Böschung), weiter draußen nicht
    if (d > r * 3.2 + 2 * t.cell) assert.equal(t.heights[k], before[k], 'Hoehe weit ausserhalb des Kraters veraendert');
  }
  assert.ok(lowered > 50, `zu wenige Vertices abgesenkt: ${lowered}`);
});

test('explode am steilen Hang: Boeschungswinkel verhindert senkrechte Schaechte', () => {
  const t = new Terrain({ seed: 7 });
  // Künstliche Steilwand (Steigung 3 = 72 Grad), unabhängig vom Level-Generator.
  // Ohne Böschungswinkel entstünde hier ein senkrechter Schacht auf der Bergseite.
  const bestX = 0;
  for (let j = 0; j < t.vz; j++) {
    for (let i = 0; i < t.vx; i++) t.heights[j * t.vx + i] = 30 + 3 * (-t.width / 2 + i * t.cell);
  }

  const before = Float32Array.from(t.heights);
  const r = 4.5;
  const cy = t.heightAt(bestX, 0);
  t.explode(bestX, cy, 0, r);

  const limStraight = MAX_SLOPE * t.cell + 1e-3;
  const limDiagonal = limStraight * Math.SQRT2;
  const outside = (k) => {
    const i = k % t.vx;
    const j = Math.floor(k / t.vx);
    return Math.hypot(-t.width / 2 + i * t.cell - bestX, -t.depth / 2 + j * t.cell) >= r;
  };
  let checked = 0;
  for (let j = 1; j < t.vz - 1; j++) {
    for (let i = 1; i < t.vx - 1; i++) {
      const k = j * t.vx + i;
      if (t.heights[k] === before[k] || !outside(k)) continue;
      for (const [di, dj] of [
        [1, 0],
        [0, 1],
        [1, 1],
        [1, -1],
      ]) {
        const n = (j + dj) * t.vx + (i + di);
        if (t.heights[n] === before[n] || !outside(n)) continue; // nur zwei veränderte Vertices außerhalb der Kugel
        const lim = di !== 0 && dj !== 0 ? limDiagonal : limStraight;
        assert.ok(
          Math.abs(t.heights[k] - t.heights[n]) <= lim,
          `Wand zu steil (${Math.abs(t.heights[k] - t.heights[n]).toFixed(2)} > ${lim.toFixed(2)})`,
        );
        checked++;
      }
    }
  }
  assert.ok(checked > 20, `zu wenige Paare geprueft: ${checked}`);
});

test('explode: Explosion in der Luft aendert nichts, Meeresboden ist eine harte Untergrenze', () => {
  const t = new Terrain({ seed: 7 });
  const before = Float32Array.from(t.heights);
  const air = t.explode(0, t.heightAt(0, 0) + 30, 0, 4);
  assert.equal(air.changed, false);
  assert.deepEqual(t.heights, before);

  for (let n = 0; n < 30; n++) t.explode(0, t.floorY, 0, 10);
  assert.ok(
    t.heights.every((h) => h >= t.floorY - 1e-6),
    'unter Meeresboden abgetragen',
  );
});

test('Mesh bleibt konsistent: Position-Y = Hoehen, Normalen normiert und nach oben', () => {
  const t = new Terrain({ seed: 7 });
  t.explode(10, t.heightAt(10, 0), 0, 5);
  const pos = t.geometry.attributes.position;
  const nor = t.geometry.attributes.normal;
  for (let k = 0; k < t.heights.length; k++) {
    near(pos.getY(k), t.heights[k], 1e-5, 'Position');
    const len = Math.hypot(nor.getX(k), nor.getY(k), nor.getZ(k));
    near(len, 1, 1e-4, 'Normalenlaenge');
    assert.ok(nor.getY(k) > 0, 'Normale zeigt nach unten');
  }
  // Alle Dreiecke müssen nach oben zeigen (Windung gegen den Uhrzeigersinn von oben gesehen).
  // THREE.Triangle.getNormal nutzt dieselbe Konvention wie der Renderer für Vorderseiten.
  const idx = t.geometry.index;
  const v = (n) => new THREE.Vector3(pos.getX(idx.getX(n)), pos.getY(idx.getX(n)), pos.getZ(idx.getX(n)));
  const normal = new THREE.Vector3();
  for (let n = 0; n < idx.count; n += 3) {
    new THREE.Triangle(v(n), v(n + 1), v(n + 2)).getNormal(normal);
    assert.ok(normal.y > 0, `Dreieck ${n / 3} zeigt nach unten`);
  }
});

test('raycast: trifft die Oberflaeche, verfehlt das Meer ausserhalb der Karte', () => {
  const t = new Terrain({ seed: 7 });
  const down = new THREE.Vector3(0, -1, 0);
  const hit = t.raycast(new THREE.Vector3(5, 60, 1), down);
  assert.ok(hit);
  near(hit.point.y, t.heightAt(5, 1), 0.01, 'Treffer-Hoehe');
  assert.equal(t.raycast(new THREE.Vector3(500, 60, 0), down), null);
  // Schräger Strahl, wie ihn die Kamera schickt
  const oblique = t.raycast(new THREE.Vector3(0, 40, 80), new THREE.Vector3(0, -0.4, -1));
  assert.ok(oblique && t.inBounds(oblique.point.x, oblique.point.z));
});

test('raycast sieht den Krater nach einer Explosion', () => {
  const t = new Terrain({ seed: 7 });
  const down = new THREE.Vector3(0, -1, 0);
  const before = t.raycast(new THREE.Vector3(0, 60, 0), down).point.y;
  t.explode(0, before, 0, 4);
  const after = t.raycast(new THREE.Vector3(0, 60, 0), down).point.y;
  near(after, before - 4, 0.4, 'Kraterboden per Raycast');
});

test('Projektil: ballistische Flugbahn stimmt mit der Formel ueberein', () => {
  const t = new Terrain({ seed: 7 });
  const g = 18;
  const p = new Projectile(new THREE.Vector3(0, 80, 0), new THREE.Vector3(20, 20, 0));
  let apex = p.pos.y;
  let result = null;
  for (let n = 0; n < 2000 && !result; n++) {
    result = p.update(1 / 60, t, 0, g);
    apex = Math.max(apex, p.pos.y);
  }
  near(apex, 80 + (20 * 20) / (2 * g), 0.3, 'Scheitelhoehe');
  assert.ok(result && ['terrain', 'water'].includes(result.type), 'kein Aufschlag');
  assert.ok(result.point.x > 20, 'flog nicht nach rechts');
});

test('Projektil: Wind lenkt seitlich ab, Wasser-Treffer wird erkannt', () => {
  const t = new Terrain({ seed: 7 });
  const fly = (wind) => {
    const p = new Projectile(new THREE.Vector3(-60, 20, 0), new THREE.Vector3(10, 10, 0));
    let r = null;
    for (let n = 0; n < 3000 && !r; n++) r = p.update(1 / 60, t, wind);
    return r;
  };
  const calm = fly(0);
  const gust = fly(6);
  assert.ok(gust.point.x > calm.point.x + 1, 'Rueckenwind traegt nicht weiter');
  // Start weit links über dem Meer, kurzer Wurf -> Wasser
  const sea = new Projectile(new THREE.Vector3(-69, 5, 0), new THREE.Vector3(2, 2, 0));
  let r = null;
  for (let n = 0; n < 1000 && !r; n++) r = sea.update(1 / 60, t);
  assert.equal(r.type, 'water');
});
