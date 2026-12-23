import * as THREE from 'three';
import { TARGET_SPEED } from './launcher.js';
import { WEAPONS } from './weapons.js';
import { fireRope } from './rope.js';

// ---------------------------------------------------------------------------
// Steuerung des aktiven Wurms durch einen Menschen (Tastatur, Maus, Touch-Knöpfe).
// Die KI steuert ihren Wurm im Spielkern selbst (world.js).
//
// input.js meldet nur rohe Tasten. Hier steht, was eine Taste im Spiel bedeutet,
// und wann sie erlaubt ist (z. B. Schießen nur in der Zielphase). Alles, was das Modul
// braucht, bekommt es beim Erzeugen übergeben (ctx) - es importiert keine Spielobjekte.
// ---------------------------------------------------------------------------

export const AIM = { speed: 1.2, min: -1.4, max: 1.48 }; // Radiant pro Sekunde, Grenzen (ca. -80 bis +85 Grad)

const LEFT = ['ArrowLeft', 'KeyA'];
const RIGHT = ['ArrowRight', 'KeyD'];
const UP = ['ArrowUp', 'KeyW'];
const DOWN = ['ArrowDown', 'KeyS'];

/**
 * @param {object} ctx
 * @param {{active: any, tm: any, paused: boolean}} ctx.state aktiver Wurm, Rundenstand, Pause
 * @param {import('./launcher.js').Launcher} ctx.launcher
 * @param {import('./terrain.js').Terrain} ctx.terrain
 * @param {THREE.Camera} ctx.camera
 * @param {any} ctx.rig Kamera (camera.js)
 * @param {any} ctx.hud
 * @param {any} ctx.sound
 * @param {any} ctx.menu
 * @param {import('./weapon-menu.js').WeaponMenu} ctx.weaponMenu
 * @param {Record<string, any>} ctx.params
 * @param {object} ctx.actions
 * @param {() => void} ctx.actions.resetPractice
 * @param {() => void} ctx.actions.pause
 * @param {(newIsland: boolean) => void} ctx.actions.startGame
 * @param {(point: THREE.Vector3, radius: number, damage: number) => void} ctx.actions.detonate
 * @param {() => THREE.Vector3|null} ctx.actions.focusPoint
 * @param {(weapon: any, team: any) => string} ctx.actions.weaponLabel
 */
/** Sekunden, die die Maus am Rand stehen muss, bevor die Kamera fährt */
const EDGE_DELAY = 0.25;

export function createControls(ctx) {
  const { state, launcher, terrain, camera, rig, hud, sound, menu, weaponMenu, params, actions } = ctx;
  const ray = new THREE.Raycaster();
  const humanTurn = () => state.active && !state.active.team.ai;
  const targeting = () => launcher.weapon.aim === 'target' && !launcher.shot;
  let edgeTime = 0; // wie lange die Maus schon am Bildschirmrand steht

  /** Waffenmenü öffnen bzw. schließen (Rechtsklick oder Taste B). */
  function toggleWeaponMenu() {
    if (weaponMenu.isOpen) return weaponMenu.close();
    const w = state.active;
    if (!humanTurn() || !state.tm.canFire || launcher.charging || launcher.shot) return;
    weaponMenu.open(w.team, launcher.weaponId, launcher.locked);
  }

  /** Ninja-Seil: einhaken oder loslassen (auch in der Luft und in der Rückzugszeit). */
  function toggleRope(w) {
    if (w.rope) {
      w.releaseRope();
      return;
    }
    const hit = fireRope(w.ropePoint, w.aimDir(), terrain);
    if (hit && w.attachRope(hit)) sound.jump();
    else hud.message('Kein Halt in Reichweite', 1);
  }

  /** Wahl aus dem Waffenmenü übernehmen. */
  function chooseWeapon(id) {
    const w = state.active;
    if (!humanTurn() || !state.tm.canFire) return;
    if (launcher.choose(id, w.team)) hud.message(`Waffe: ${actions.weaponLabel(launcher.weapon, w.team)}`, 1.2);
  }

  /** Einzelner Tastendruck. */
  function onPress(code) {
    if (menu.open && code === 'KeyM') {
      sound.toggleMute();
      return;
    }
    if (menu.open) {
      menu.handleKey(code); // im Menü nur Enter (starten) und Esc (weiter)
      return;
    }
    if (weaponMenu.handleKey(code)) return; // offenes Waffenmenü hat Vorrang (Zahlen, Esc)
    if (code === 'Escape') return actions.pause();
    const tm = state.tm;
    const w = state.active;
    switch (code) {
      case 'Space':
        // Am Seil löst die Leertaste immer das Seil, egal welche Waffe inzwischen gewählt ist
        if (humanTurn() && tm.canMove && (w.rope || launcher.weapon.tool)) {
          toggleRope(w);
          break;
        }
        if (!humanTurn() || !tm.canFire || !w.onGround) break;
        weaponMenu.close();
        if (launcher.weapon.aim === 'target') {
          // Luftschlag oder Teleporter: sofort. Teleporter-Ziel im Wasser wird abgelehnt.
          if (!launcher.strike(w, terrain) && launcher.weapon.canTarget) hud.message('Dort ist kein Land', 1.2);
        } else launcher.startCharge(null, w); // Schrotflinte/Dynamit feuern sofort, sonst laden
        break;
      case 'Enter':
        if (humanTurn() && tm.canMove && !launcher.charging && w.jump()) sound.jump();
        break;
      case 'Backspace':
        if (humanTurn() && tm.canMove && !launcher.charging && w.backflip()) sound.jump();
        break;
      case 'Tab':
        if (humanTurn() && tm.canFire && !launcher.charging)
          hud.message(`Waffe: ${actions.weaponLabel(launcher.cycleWeapon(w.team), w.team)}`, 1.2);
        break;
      case 'KeyB':
        toggleWeaponMenu();
        break;
      case 'KeyM':
        hud.message(sound.toggleMute() ? 'Ton aus' : 'Ton an', 1);
        break;
      case 'Digit1':
        params.camSide();
        break;
      case 'Digit2':
        params.camAngled();
        break;
      case 'Digit3':
        params.camTop();
        break;
      case 'KeyF':
        rig.track(actions.focusPoint, true); // zurück zum aktiven Wurm
        break;
      case 'KeyR':
        actions.resetPractice();
        break;
      case 'KeyN':
        actions.startGame(true); // neue Insel, sofort weiterspielen
        break;
    }
  }

  function onRelease(code) {
    if (state.paused) return;
    if (code === 'Space' && humanTurn()) launcher.fire(state.active);
  }

  /** Mausklick (x, y in -1..1). */
  function onClick(x, y) {
    if (weaponMenu.isOpen) return;
    ray.setFromCamera(new THREE.Vector2(x, y), camera);
    // Luftschlag: Klick setzt den Zielpunkt (Schnitt des Mausstrahls mit der Spielebene z = 0)
    if (humanTurn() && state.tm.canFire && targeting()) {
      const o = ray.ray.origin;
      const d = ray.ray.direction;
      if (Math.abs(d.z) > 1e-6) launcher.setTarget(o.x - (o.z / d.z) * d.x, terrain);
      return;
    }
    // Debug: Klick aufs Gelände = Explosion
    if (!params.debugClick || rig.mode !== 'orbit') return;
    const hit = terrain.raycast(ray.ray.origin, ray.ray.direction);
    if (hit) actions.detonate(hit.point, WEAPONS.bazooka.radius, WEAPONS.bazooka.damage);
  }

  /**
   * Gehaltene Tasten auswerten (einmal pro Bild). Das Ergebnis steht danach am Wurm
   * (moveDir, reelDir, aim) und gilt für alle Simulationsschritte dieses Bildes.
   * @param {number} dt
   * @param {import('./input.js').Input} input
   */
  function update(dt, input) {
    if (weaponMenu.isOpen) {
      if (state.active) {
        state.active.moveDir = 0;
        state.active.reelDir = 0;
      }
      edgeTime = 0;
      return;
    }
    // Kamera seitlich schieben (geht immer, auch während die KI am Zug ist):
    // Tasten Q/E oder Maus am Bildschirmrand (nach kurzer Verweilzeit, damit ein Vorbeiwischen nichts bewegt)
    const edge = params.edgePan && !menu.open && !weaponMenu.isOpen ? input.edge() : 0;
    edgeTime = edge ? edgeTime + dt : 0;
    const pan = input.axis(['KeyQ'], ['KeyE']) || (edgeTime > EDGE_DELAY ? edge : 0);
    if (pan) rig.pan(pan, dt);

    const w = state.active;
    if (!w || w.team.ai) return; // die KI steuert sich im Spielkern selbst
    const tm = state.tm;
    w.reelDir = 0;
    if (w.rope) {
      // Am Seil: links/rechts = Schwung holen, hoch/runter = Seil einziehen/ausfahren
      w.moveDir = tm.canMove ? input.axis(LEFT, RIGHT) : 0;
      w.reelDir = tm.canMove ? input.axis(UP, DOWN) : 0;
    } else if (tm.canFire && targeting()) {
      // Luftschlag gewählt: Pfeiltasten bewegen die Zielmarkierung statt des Wurms
      w.moveDir = 0;
      const x = launcher.ensureTarget(w, terrain);
      const axis = input.axis(LEFT, RIGHT);
      if (axis) launcher.setTarget(x + axis * TARGET_SPEED * dt, terrain);
    } else {
      w.moveDir = tm.canMove && !launcher.charging ? input.axis(LEFT, RIGHT) : 0;
      if (tm.canFire) w.aim = THREE.MathUtils.clamp(w.aim + input.axis(DOWN, UP) * AIM.speed * dt, AIM.min, AIM.max);
    }
  }

  return { onPress, onRelease, onClick, onRightClick: toggleWeaponMenu, chooseWeapon, update };
}
