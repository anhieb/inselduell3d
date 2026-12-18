// ---------------------------------------------------------------------------
// Leistungsmessung im Spiel: Wie viel Zeit kostet ein Bild, und wofür?
//
// Gemessen wird die Zeit auf dem Prozessor (CPU) je Abschnitt, z. B. "Logik" (Physik, Regeln, KI)
// und "Zeichnen" (Befehle an die Grafikkarte). Die Arbeit der Grafikkarte selbst läuft
// gleichzeitig und wird hier NICHT erfasst. Ist das Spiel langsam, obwohl beide Werte klein sind,
// liegt der Engpass auf der Grafikkarte (z. B. Bloom, Spiegelung, Schatten).
//
// Werte werden geglättet (gleitender Mittelwert), damit die Anzeige nicht flackert,
// und zusätzlich wird der höchste Wert der letzten Sekunde gemerkt (Ruckler).
// ---------------------------------------------------------------------------

export class FrameStats {
  /**
   * @param {() => number} [now] Uhr in Millisekunden (für Tests austauschbar)
   * @param {number} [smoothing] Anteil des neuen Werts am Mittelwert (0..1)
   */
  constructor(now = () => performance.now(), smoothing = 0.1) {
    this.now = now;
    this.smoothing = smoothing;
    /** @type {Map<string, {avg: number, max: number, peak: number, start: number}>} */
    this.sections = new Map();
    this._peakAge = 0;
  }

  /** @param {string} name */
  begin(name) {
    let s = this.sections.get(name);
    if (!s) this.sections.set(name, (s = { avg: -1, max: 0, peak: 0, start: 0 }));
    s.start = this.now();
  }

  /** @param {string} name */
  end(name) {
    const s = this.sections.get(name);
    if (!s) return;
    const ms = this.now() - s.start;
    s.avg = s.avg < 0 ? ms : s.avg + (ms - s.avg) * this.smoothing;
    s.max = Math.max(s.max, ms);
  }

  /**
   * Einmal pro Bild aufrufen: merkt sich jede Sekunde den höchsten Wert und beginnt neu.
   * @param {number} dt Sekunden seit dem letzten Bild
   */
  tick(dt) {
    this._peakAge += dt;
    if (this._peakAge < 1) return;
    this._peakAge = 0;
    for (const s of this.sections.values()) {
      s.peak = s.max;
      s.max = 0;
    }
  }

  /**
   * @param {string} name
   * @returns {{avg: number, peak: number} | null} Millisekunden
   */
  get(name) {
    const s = this.sections.get(name);
    return s && s.avg >= 0 ? { avg: s.avg, peak: s.peak } : null;
  }

  /**
   * Kurzer Text für die Anzeige, z. B. "Logik 1.2 ms · Zeichnen 4.8 ms".
   * @param {string[]} names Reihenfolge der Abschnitte
   */
  format(names) {
    return names
      .map((n) => {
        const v = this.get(n);
        return v ? `${n} ${v.avg.toFixed(1)} ms` : null;
      })
      .filter(Boolean)
      .join(' · ');
  }
}
