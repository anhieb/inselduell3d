import * as THREE from 'three';
import { textOn } from './teams.js';
import { $ } from './dom.js';

// ---------------------------------------------------------------------------
// HUD als HTML-Overlay: Namensschilder über den Würmern, schwebende
// Schadenszahlen, Lebensleisten pro Team und eine Meldungszeile.
// HTML statt 3D-Text: Schrift bleibt scharf und gleich groß, egal wie weit
// die Kamera weg ist. Die 3D-Position wird pro Frame auf den Bildschirm projiziert.
// ---------------------------------------------------------------------------

const STYLE = `
  #hud-layer { position: fixed; inset: 0; pointer-events: none; overflow: hidden; font-family: system-ui, sans-serif; }
  .wlabel { position: absolute; transform: translate(-50%, -100%); text-align: center; white-space: nowrap;
            font-size: calc(12px * var(--ui, 1)); font-weight: 600; color: var(--c); text-shadow: 0 1px 2px #000, 0 0 3px #000; }
  .wlabel .name { color: #fff; background: rgba(8,31,49,.86); padding: 1px 5px;
                  border-left: 3px solid var(--c); border-radius: 4px; text-shadow: none; }
  .wlabel .hp { display: inline-block; margin-top: 1px; padding: 0 5px; border-radius: 4px; color: #fff;
                background: var(--c); color: var(--fg, #fff); text-shadow: none; font-size: calc(11px * var(--ui, 1)); }
  .wlabel .arrow { display: none; font-size: calc(16px * var(--ui, 1)); color: #ffd36b; animation: bob 0.8s ease-in-out infinite alternate; }
  .wlabel.active .arrow { display: block; }
  @keyframes bob { from { transform: translateY(-4px); } to { transform: translateY(2px); } }
  .popup { position: absolute; transform: translate(-50%, -100%); font-weight: 800; font-size: calc(18px * var(--ui, 1));
           text-shadow: 0 1px 3px #000; white-space: nowrap; }
  #teams { position: fixed; left: 12px; top: 12px; display: flex; flex-direction: column; gap: 5px;
           padding: 8px 12px; background: rgba(10,20,30,0.66); border-radius: 8px; color: #fff; font-size: calc(12px * var(--ui, 1)); }
  #teams .t { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  #teams .bar { width: 120px; height: 8px; background: rgba(255,255,255,0.15); border-radius: 4px; overflow: hidden; }
  #teams .bar > div { height: 100%; background: var(--c); transition: width 0.4s; }
  #turn { position: fixed; top: 12px; left: 50%; transform: translateX(-50%); display: flex; align-items: center;
          gap: 14px; padding: 7px 14px; border-radius: 8px; background: rgba(10,20,30,0.72); color: #fff; font-size: calc(14px * var(--ui, 1)); }
  #turn:empty { display: none; }
  #turn .who { font-weight: 700; color: var(--c); white-space: nowrap; }
  #turn .time { font: 700 calc(20px * var(--ui, 1))/1 monospace; min-width: 2.2em; text-align: right; }
  #turn .time.low { color: #ff6b5a; }
  #turn .phase { font-size: calc(12px * var(--ui, 1)); opacity: 0.8; }
  #turn .weapon { font-size: calc(12px * var(--ui, 1)); padding: 2px 7px; border-radius: 4px; background: rgba(255,255,255,0.12); }
  #turn .flood { font-size: calc(12px * var(--ui, 1)); font-weight: 700; color: #7fd4ff; }
  #turn .flood:empty { display: none; }
  .fuse { position: absolute; transform: translate(-50%, -100%); font: 800 calc(18px * var(--ui, 1))/1 monospace; color: #fff;
          text-shadow: 0 1px 3px #000, 0 0 2px #000; }
  #turn .wind { display: flex; align-items: center; gap: 6px; font-size: calc(12px * var(--ui, 1)); }
  #turn .windbar { position: relative; width: 120px; height: 10px; background: rgba(255,255,255,0.15); border-radius: 5px; }
  #turn .windbar::after { content: ''; position: absolute; left: 50%; top: -2px; bottom: -2px; width: 1px; background: rgba(255,255,255,0.6); }
  #turn .windfill { position: absolute; top: 0; bottom: 0; border-radius: 5px; background: #7fd4ff; }
  #over { position: fixed; inset: 0; display: none; align-items: center; justify-content: center; flex-direction: column;
          gap: 10px; background: rgba(5,10,20,0.55); color: #fff; font-size: calc(40px * var(--ui, 1)); font-weight: 800; text-shadow: 0 2px 8px #000; }
  #over small { font-size: calc(16px * var(--ui, 1)); font-weight: 500; }
  #over table { border-collapse: collapse; font-size: calc(15px * var(--ui, 1)); font-weight: 500; text-shadow: none;
                background: rgba(10,18,28,0.85); border-radius: 12px; overflow: hidden; margin: 8px 0 4px; }
  #over th, #over td { padding: 7px 14px; text-align: right; }
  #over th { font-size: calc(12px * var(--ui, 1)); font-weight: 600; color: #a9b6c6; text-transform: uppercase; letter-spacing: 0.04em; }
  #over th:first-child, #over td:first-child { text-align: left; }
  #over tbody tr:nth-child(odd) { background: rgba(255,255,255,0.05); }
  #over .best { font-size: calc(16px * var(--ui, 1)); font-weight: 500; }
  #msg { position: fixed; top: 62px; left: 50%; transform: translateX(-50%); padding: 6px 14px; border-radius: 8px;
         background: rgba(10,20,30,0.66); color: #fff; font-size: calc(14px * var(--ui, 1)); white-space: nowrap; }
  #msg:empty { display: none; }
  body.big-ui { --ui: 1.35; }
  /* Zeitlupe: dunkler Rand wie bei einer Kamera-Vignette */
  body.slowmo::after { content: ''; position: fixed; inset: 0; pointer-events: none; z-index: 4;
                       box-shadow: inset 0 0 180px 40px rgba(0, 0, 0, 0.55); transition: opacity 0.2s; }
  @media (prefers-reduced-motion: reduce) { body.slowmo::after { display: none; } }
  #teams .bar { width: calc(120px * var(--ui, 1)); }
  @media (prefers-reduced-motion: reduce) { .wlabel .arrow { animation: none; } }
`;

export class Hud {
  constructor(camera) {
    this.camera = camera;
    const style = document.createElement('style');
    style.textContent = STYLE;
    document.head.appendChild(style);

    this.layer = document.createElement('div');
    this.layer.id = 'hud-layer';
    this.teamsEl = document.createElement('div');
    this.teamsEl.id = 'teams';
    this.msgEl = document.createElement('div');
    this.msgEl.id = 'msg';
    // Meldungen ("Waffe: Granate", "Ton aus", Sieger) liest ein Screenreader vor, ohne den Fokus zu ändern
    this.msgEl.setAttribute('role', 'status');
    this.msgEl.setAttribute('aria-live', 'polite');
    this.turnEl = document.createElement('div');
    this.turnEl.id = 'turn';
    this.overEl = document.createElement('div');
    this.overEl.id = 'over';
    this.overEl.setAttribute('aria-live', 'polite'); // Spielende und Statistik werden vorgelesen
    document.body.append(this.layer, this.teamsEl, this.turnEl, this.msgEl, this.overEl);
    this._turnKey = '';

    this.labels = new Map(); // worm -> {el, hpEl, lastHp}
    this.popups = [];
    this._v = new THREE.Vector3();
    this._msgTimer = 0;
  }

  setWorms(worms, teams) {
    this._turnKey = '';
    for (const { el } of this.labels.values()) el.remove();
    this.labels.clear();
    for (const w of worms) {
      const el = document.createElement('div');
      el.className = 'wlabel';
      el.style.setProperty('--c', w.team.color);
      el.style.setProperty('--fg', textOn(w.team.color));
      el.innerHTML = `<div class="arrow">▼</div><div class="name"></div><div class="hp"></div>`;
      $(el, '.name').textContent = `${w.team.symbol ?? ''} ${w.name}`.trim();
      this.layer.appendChild(el);
      this.labels.set(w, { el, hpEl: $(el, '.hp'), lastHp: -1 });
    }
    this.teamsEl.innerHTML = '';
    this.teamBars = teams.map((t) => {
      const row = document.createElement('div');
      row.className = 't';
      row.style.setProperty('--c', t.color);
      row.innerHTML = `<span></span><div class="bar"><div></div></div><b></b>`;
      $(row, 'span').textContent = `${t.symbol ?? ''} ${t.name}`.trim();
      this.teamsEl.appendChild(row);
      return { members: worms.filter((w) => w.team === t), score: $(row, 'b'), fill: $(row, '.bar > div') };
    });
  }

  /**
   * Rundenanzeige: wer ist dran, Restzeit, Phase, Wind.
   * @param {import('./game.js').TurnManager} tm
   */
  setTurn(tm, weaponName = '') {
    const w = tm.current;
    if (!w || tm.phase === 'over') {
      if (this.turnEl.firstChild) this.turnEl.replaceChildren();
      this._turnKey = '';
      return;
    }
    const key = `${tm.turnNumber}-${tm.wind}-${w.team.name}-${w.name}`;
    if (key !== this._turnKey) {
      this._turnKey = key;
      this.turnEl.innerHTML = `<span class="who"></span><span class="phase"></span><span class="time"></span>
        <span class="weapon"></span><span class="flood"></span><span class="wind">Wind <b></b><span class="windbar"><span class="windfill"></span></span></span>`;
      this.turnEl.style.setProperty('--c', w.team.color);
      $(this.turnEl, '.who').textContent = `${w.team.symbol ?? ''} ${w.name} (${w.team.name})`.trim();
      const fill = /** @type {HTMLElement} */ ($(this.turnEl, '.windfill'));
      const f = Math.min(1, Math.abs(tm.wind) / (tm.rules.windMax || 1)) * 50;
      $(this.turnEl, '.wind b').textContent = tm.wind === 0 ? '0' : (tm.wind < 0 ? '← ' : '→ ') + Math.abs(tm.wind);
      fill.style.left = tm.wind < 0 ? `${50 - f}%` : '50%';
      fill.style.width = `${f}%`;
      /** @type {HTMLElement} */ ($(this.turnEl, '.wind')).title = `Wind ${tm.wind}`;
    }
    updateText($(this.turnEl, '.weapon'), weaponName);
    updateText($(this.turnEl, '.flood'), tm.turnNumber >= tm.rules.suddenDeathTurn ? 'Flut' : '');
    const names = { aim: 'zielt', firing: 'Schuss', retreat: 'Rückzug', settle: '' };
    updateText($(this.turnEl, '.phase'), names[tm.phase] ?? '');
    const t = $(this.turnEl, '.time');
    const show = tm.phase === 'aim' || tm.phase === 'retreat';
    updateText(t, show ? (Number.isFinite(tm.timeLeft) ? String(Math.ceil(tm.timeLeft)) : '∞') : '');
    t.classList.toggle('unlimited', !Number.isFinite(tm.timeLeft));
    t.classList.toggle('low', show && tm.timeLeft <= 5);
  }

  /**
   * Endbildschirm. winner = undefined blendet ihn aus, null heißt Unentschieden.
   * @param {any} winner
   * @param {ReturnType<import('./stats.js').GameStats['summary']>} [summary] Statistik der Partie
   * @param {(weaponId: string) => string} [weaponName]
   */
  gameOver(winner, summary, weaponName = (id) => id) {
    this.overEl.style.display = winner === undefined ? 'none' : 'flex';
    if (winner === undefined) return;
    this.overEl.innerHTML = '';
    const title = document.createElement('div');
    title.textContent = winner ? `Team ${winner.name} gewinnt!` : 'Unentschieden';
    if (winner) title.style.color = winner.color;
    const result = document.createElement('section');
    const banner = document.createElement('div');
    banner.className = 'outcome';
    const humans = summary?.teams.filter((t) => !t.team.ai) ?? [];
    banner.textContent =
      winner && humans.length === 1 ? (winner === humans[0].team ? 'Sieg' : 'Niederlage') : 'Endstand';
    result.append(banner, title);
    this.overEl.append(result);
    if (summary) {
      const [table, best] = this._statsElements(summary, weaponName);
      const scores = document.createElement('div');
      scores.className = 'scores';
      scores.append(table);
      result.append(scores, best);
    }
    const hint = document.createElement('small');
    hint.textContent = 'N: neue Insel · Esc: Menü';
    const buttons = document.createElement('div');
    buttons.className = 'result-actions';
    for (const [label, action] of [
      ['Revanche', 'restart'],
      ['Neue Insel', 'island'],
      ['Hauptmenü', 'main'],
    ]) {
      const button = document.createElement('button');
      button.textContent = label;
      button.dataset.action = action;
      buttons.append(button);
    }
    result.append(buttons, hint);
  }

  /** Tabelle mit der Statistik je Team und der beste Wurm (nur textContent, kein HTML aus Daten). */
  _statsElements(summary, weaponName) {
    const table = document.createElement('table');
    table.className = 'stats';
    const head = table.createTHead().insertRow();
    for (const h of [
      'Team',
      'Schaden',
      'Erlitten',
      'Ausgeschaltet',
      'Treffer',
      'Lieblingswaffe',
      'Eigenschaden',
      'Schaden / Schuss',
    ]) {
      const th = document.createElement('th');
      th.textContent = h;
      head.appendChild(th);
    }
    const body = table.createTBody();
    for (const t of summary.teams) {
      const row = body.insertRow();
      const cells = [
        `${t.team.symbol ?? ''} ${t.team.name}`.trim(),
        String(t.damageDealt),
        String(t.damageTaken),
        String(t.kills),
        t.shots ? `${t.hits}/${t.shots} (${t.accuracy} %)` : '–',
        t.favorite ? weaponName(t.favorite) : '–',
        String(t.selfDamage),
        t.shots ? (t.damageDealt / t.shots).toFixed(1).replace('.', ',') : '–',
      ];
      cells.forEach((text, k) => {
        const td = row.insertCell();
        td.textContent = text;
        if (k === 0) td.style.color = t.team.color;
      });
    }
    const best = document.createElement('div');
    best.className = 'best';
    best.textContent = summary.best
      ? `Bester Wurm: ${summary.best.worm.name} (${summary.best.damage} Schaden) · ${summary.turns} ${summary.turns === 1 ? 'Runde' : 'Runden'}`
      : `${summary.turns} ${summary.turns === 1 ? 'Runde' : 'Runden'}`;
    return [table, best];
  }

  /** Zünder-Countdown über der Granate. pos = null blendet ihn aus. */
  setFuse(pos, seconds) {
    if (!this.fuseEl) {
      this.fuseEl = document.createElement('div');
      this.fuseEl.className = 'fuse';
      this.layer.appendChild(this.fuseEl);
    }
    const s = pos ? this._toScreen(pos.clone().setY(pos.y + 0.9)) : null;
    this.fuseEl.style.display = s ? '' : 'none';
    if (!s) return;
    this.fuseEl.style.left = `${s.x}px`;
    this.fuseEl.style.top = `${s.y}px`;
    this.fuseEl.textContent = String(Math.ceil(seconds));
  }

  message(text, seconds = 3) {
    this.msgEl.textContent = text;
    this._msgTimer = seconds;
  }

  /** Schwebende Zahl/Text an einer 3D-Position (z.B. "-34"). */
  popup(text, pos, color = '#ffffff') {
    const el = document.createElement('div');
    el.className = 'popup';
    el.textContent = text;
    el.style.color = color;
    this.layer.appendChild(el);
    this.popups.push({ el, pos: pos.clone(), t: 0 });
  }

  /** Projiziert einen Weltpunkt auf Pixel. Gibt null zurück, wenn er hinter der Kamera liegt. */
  _toScreen(p) {
    const v = this._v.copy(p).project(this.camera);
    if (v.z > 1) return null;
    return { x: (v.x * 0.5 + 0.5) * window.innerWidth, y: (-v.y * 0.5 + 0.5) * window.innerHeight };
  }

  update(dt, worms, active) {
    for (const w of worms) {
      const l = this.labels.get(w);
      if (!l) continue;
      const s = w.alive ? this._toScreen(w.head) : null;
      l.el.style.display = s ? '' : 'none';
      if (!s) continue;
      l.el.style.left = `${s.x}px`;
      l.el.style.top = `${s.y}px`;
      l.el.classList.toggle('active', w === active);
      if (l.lastHp !== w.hp) {
        l.hpEl.textContent = w.hp;
        l.lastHp = w.hp;
      }
    }

    for (let i = this.popups.length - 1; i >= 0; i--) {
      const p = this.popups[i];
      p.t += dt;
      p.pos.y += dt * 1.2;
      const s = this._toScreen(p.pos);
      if (p.t > 1.8 || !s) {
        p.el.remove();
        this.popups.splice(i, 1);
        continue;
      }
      p.el.style.left = `${s.x}px`;
      p.el.style.top = `${s.y}px`;
      p.el.style.opacity = String(Math.min(1, (1.8 - p.t) * 2));
    }

    if (this.teamBars) {
      const max = Math.max(1, ...this.teamBars.map((b) => b.members.reduce((sum, w) => sum + w.maxHp, 0)));
      for (const b of this.teamBars) {
        const total = b.members.reduce((a, w) => a + (w.alive ? w.hp : 0), 0);
        if (b.score.textContent === String(total)) continue;
        b.score.textContent = String(total);
        b.fill.style.width = `${(100 * total) / max}%`;
      }
    }

    if (this._msgTimer > 0) {
      this._msgTimer -= dt;
      if (this._msgTimer <= 0) this.msgEl.textContent = '';
    }
  }
}

function updateText(el, value) {
  if (el.textContent !== value) el.textContent = value;
}
