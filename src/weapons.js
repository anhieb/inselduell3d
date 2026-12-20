import { ChoirBomb, simulateChoir, CHOIR_FUSE } from './choir.js';
import { Projectile, simulateShot } from './projectile.js';
import { Grenade, simulateGrenade, GRENADE } from './grenade.js';
import { PHYSICS } from './physics.js';
import { AirStrike, simulateAirStrike } from './airstrike.js';
import { ShotgunBlast, traceRay } from './shotgun.js';
import { ROPE } from './rope.js';
import { Teleport, canTeleportTo } from './teleport.js';
import { HomingMissile, simulateHoming } from './homing.js';

// ---------------------------------------------------------------------------
// Waffen: Werte und Verhalten an einer Stelle.
//   create()    erzeugt das echte Geschoss im Spiel
//   simulate()  rechnet den Flug ohne Grafik voraus (für die KI)
// Beide nutzen dieselbe Physikfunktion, damit Plan und Ausführung übereinstimmen.
//
// aim: 'angle'  = zielen mit Winkel (und Kraft, außer bei instant)
//      'drop'   = vor die Füße legen (Dynamit)
//      'target' = Zielpunkt wählen, keine Kraft (Luftschlag)
// instant: feuert sofort beim Drücken, ohne Aufladen
// shots:   Schüsse pro Runde (Standard 1)
// ammo:    Schuss pro Team und Spiel (Infinity = unbegrenzt)
// aiUse:   false = die KI benutzt diese Waffe (noch) nicht
// move:    bewegt den Wurm (Teleporter): keine Schussplanung, die KI nutzt ihn als Ausweg (planTeleportSteps)
// tool:    Werkzeug statt Waffe (Ninja-Seil): kein Schuss, die Runde läuft weiter
// canTarget: nur Waffen mit Zielpunkt: ist dieser Zielpunkt erlaubt? (Teleporter: nur Land)
// fireSound: Klang beim Auslösen (Name einer Methode in sound.js), fireMessage: kurze Meldung dazu
// icon:    kleines SVG für das Waffenmenü (viewBox 0 0 32 32)
// ---------------------------------------------------------------------------

export const WEAPONS = {
  bazooka: {
    id: 'bazooka',
    fireSound: 'launch',
    name: 'Bazooka',
    radius: 4.5,
    damage: 50,
    minSpeed: 8,
    maxSpeed: 40,
    usesWind: true,
    aim: 'angle',
    ammo: Infinity,
    info: 'Rakete, fliegt mit dem Wind',
    icon: '<path d="M4 20 L22 11 L27 13 L25 18 L7 25 Z" fill="#6b7a4b"/><path d="M22 11 L27 13 L25 18 Z" fill="#b03a2e"/><path d="M4 20 L1 19 L3 24 L7 25 Z" fill="#ffa030"/>',
    create: (start, vel) => new Projectile(start, vel),
    simulate: (start, vel, terrain, wind, hitTest) => simulateShot(start, vel, terrain, wind, PHYSICS.gravity, hitTest),
  },
  homing: {
    id: 'homing',
    fireSound: 'launch',
    name: 'Zielsuchende Rakete',
    // Weniger Wucht als die Bazooka, dafür treffsicher. Mit 45 Schaden lieferte sie in der Simulation
    // ein Drittel des gesamten Schadens (93 % Treffer); mit 32 / 3,5 noch 12 %.
    radius: 3.5,
    damage: 32,
    minSpeed: 8,
    maxSpeed: 30,
    usesWind: true, // bis zur Zielsuche
    aim: 'angle',
    ammo: 2,
    info: 'sucht nach 0,6 s den nächsten Gegner',
    icon: '<path d="M4 20 L22 11 L27 13 L25 18 L7 25 Z" fill="#6b7a4b"/><path d="M22 11 L27 13 L25 18 Z" fill="#2f7fd0"/><circle cx="25" cy="6" r="4" fill="none" stroke="#ff3b2f" stroke-width="1.6"/><path d="M25 1 V11 M20 6 H30" stroke="#ff3b2f" stroke-width="1.2"/>',
    create: (start, vel) => new HomingMissile(start, vel),
    simulate: (start, vel, terrain, wind, hitTest, ctx) => simulateHoming(start, vel, terrain, wind, hitTest, ctx),
  },
  grenade: {
    id: 'grenade',
    fireSound: 'throw',
    name: 'Granate',
    radius: 4,
    damage: 45,
    minSpeed: 6,
    maxSpeed: 30,
    usesWind: false,
    aim: 'angle',
    ammo: Infinity,
    info: 'prallt ab, Zünder 3 s, kein Wind',
    icon: '<circle cx="16" cy="18" r="9" fill="#3f5a2a"/><rect x="13" y="6" width="6" height="5" fill="#9a9a9a"/>',
    fuse: GRENADE.fuse,
    create: (start, vel) => new Grenade(start, vel),
    simulate: (start, vel, terrain) => simulateGrenade(start, vel, terrain),
  },
  choir: {
    id: 'choir',
    name: 'Chorbombe',
    fireSound: 'throw',
    radius: 5.25,
    damage: 58,
    minSpeed: 6,
    maxSpeed: 30,
    usesWind: false,
    aim: 'angle',
    ammo: 1,
    fuse: CHOIR_FUSE,
    info: 'Haftet am Boden, explodiert nach 3 s',
    icon: '<ellipse cx="16" cy="5" rx="8" ry="3" fill="none" stroke="#ffd457" stroke-width="2"/><circle cx="16" cy="20" r="10" fill="#5254aa" stroke="#ffd457" stroke-width="1.5"/><path d="M17 22V14L22 16" stroke="#fff1ae" stroke-width="2" fill="none"/><ellipse cx="14" cy="23" rx="4" ry="3" fill="#fff1ae"/>',
    create: (start, vel) => new ChoirBomb(start, vel),
    simulate: (start, vel, terrain) => simulateChoir(start, vel, terrain),
  },
  shotgun: {
    id: 'shotgun',
    fireSound: 'shotgun',
    name: 'Schrotflinte',
    radius: 1.3, // kleiner Krater
    damage: 36, // bei direktem Treffer ca. 25 Schaden
    minSpeed: 1, // nur die Richtung zählt
    maxSpeed: 1,
    range: 45,
    shots: 2,
    usesWind: false,
    aim: 'angle',
    instant: true,
    ray: true,
    ammo: Infinity,
    info: '2 Schüsse pro Runde, gerader Strahl',
    icon: '<rect x="3" y="14" width="22" height="3" fill="#2a2a2a"/><rect x="18" y="13" width="9" height="6" rx="1" fill="#7a5a3a"/><rect x="10" y="17" width="5" height="3" fill="#4a4a4a"/>',
    create: (start, vel) => new ShotgunBlast(start, vel, WEAPONS.shotgun.range),
    simulate: (start, vel, terrain, _wind, hitTest) => traceRay(start, vel, terrain, hitTest, WEAPONS.shotgun.range),
  },
  dynamite: {
    id: 'dynamite',
    fireSound: 'throw',
    fireMessage: 'Weg hier!',
    name: 'Dynamit',
    radius: 6,
    damage: 65,
    minSpeed: 1,
    maxSpeed: 1,
    fuse: 5,
    usesWind: false,
    aim: 'drop',
    instant: true,
    ammo: 1,
    info: 'ablegen und weglaufen, Zünder 5 s',
    icon: '<rect x="8" y="10" width="5" height="16" rx="1" fill="#c0392b"/><rect x="13.5" y="10" width="5" height="16" rx="1" fill="#d24a3a"/><rect x="19" y="10" width="5" height="16" rx="1" fill="#c0392b"/><path d="M16 10 Q18 5 22 4" stroke="#333" stroke-width="1.5" fill="none"/><circle cx="22.5" cy="4" r="2" fill="#ffc94a"/>',
    create: (start, vel) => new Grenade(start, vel, WEAPONS.dynamite.fuse, 'dynamite'),
    simulate: (start, vel, terrain) => simulateGrenade(start, vel, terrain, PHYSICS.gravity, WEAPONS.dynamite.fuse),
  },
  rope: {
    id: 'rope',
    name: 'Ninja-Seil',
    minSpeed: 1,
    maxSpeed: 1,
    range: ROPE.maxLength,
    usesWind: false,
    aim: 'angle',
    tool: true,
    ray: true, // Vorschau: gerade Linie
    ammo: Infinity,
    aiUse: false,
    info: 'Leertaste: einhaken/loslassen, ← → schwingen, ↑ ↓ Länge',
    icon: '<path d="M6 27 Q14 12 25 6" stroke="#6b5233" stroke-width="2" fill="none"/><path d="M25 6 L29 3 M25 6 L28 9 M25 6 L22 3" stroke="#9a9a9a" stroke-width="2"/>',
  },
  airstrike: {
    id: 'airstrike',
    fireSound: 'airstrike',
    fireMessage: 'Luftschlag angefordert!',
    name: 'Luftschlag',
    radius: 2.6, // pro Bombe
    damage: 15, // pro Bombe
    usesWind: true,
    aim: 'target',
    ammo: 1,
    info: '5 Bomben auf einen Zielpunkt',
    icon: '<path d="M3 14 L26 14 L29 16 L26 18 L3 18 Z" fill="#6f7f5a"/><rect x="12" y="7" width="5" height="18" fill="#6f7f5a"/><rect x="3" y="11" width="4" height="10" fill="#3d4635"/><rect x="13" y="23" width="3" height="5" rx="1.5" fill="#2f3438"/>',
    create: (targetX, dir, terrain) => new AirStrike(targetX, dir, terrain),
    simulate: (targetX, dir, terrain, wind, hitTest) => simulateAirStrike(targetX, dir, terrain, wind, hitTest),
  },
  teleport: {
    id: 'teleport',
    fireSound: 'pickup',
    name: 'Teleporter',
    usesWind: false,
    aim: 'target',
    ammo: 2,
    move: true, // bewegt den eigenen Wurm statt Schaden zu machen (die KI plant ihn eigens, ai.js)
    info: 'Ziel wählen, der Wurm springt dorthin (nur auf Land)',
    icon: '<circle cx="16" cy="16" r="11" fill="none" stroke="#7fd4ff" stroke-width="3"/><circle cx="16" cy="16" r="5" fill="#7fd4ff"/><path d="M16 1 V7 M16 25 V31 M1 16 H7 M25 16 H31" stroke="#c8f0ff" stroke-width="2"/>',
    canTarget: canTeleportTo,
    create: (targetX, _dir, terrain) => new Teleport(targetX, terrain),
  },
};

export const WEAPON_ORDER = [
  'bazooka',
  'grenade',
  'homing',
  'shotgun',
  'dynamite',
  'airstrike',
  'rope',
  'teleport',
  'choir',
];

/** Wie viele Schuss hat ein Team noch von dieser Waffe? (team.ammo wird pro Spiel gesetzt) */
export function ammoLeft(team, weaponId) {
  return team?.ammo?.[weaponId] ?? WEAPONS[weaponId].ammo;
}

/** Munition für ein neues Spiel. */
export function initialAmmo() {
  return Object.fromEntries(WEAPON_ORDER.map((id) => [id, WEAPONS[id].ammo]));
}
