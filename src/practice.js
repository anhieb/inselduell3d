// Eine Übung umfasst mehrere Versuche auf derselben Insel.
// Der Fortschritt gehört zur Sitzung und überlebt einen Fehlschuss.
export class Practice {
  constructor(guided = false) {
    this.guided = guided;
    this.step = 0;
    this.attempts = 0;
    this.damage = 0;
    this.weapon = 'bazooka';
    this.angle = 0;
  }

  prepare(world) {
    const { tm, active, launcher } = world;
    tm.timeLeft = Infinity;
    tm.wind = 0;
    for (const id of Object.keys(active.team.ammo)) active.team.ammo[id] = Infinity;
    launcher.select(this.weapon, active.team);
    this.angle = active.aim;
  }

  observe(aim, weapon) {
    if (!this.guided) return;
    if (this.step === 0 && Math.abs(aim - this.angle) > 0.06) this.step = 1;
    if (this.step === 1 && weapon === 'grenade') this.step = 2;
  }

  fired(id) {
    if (this.guided && this.step === 2 && id === 'grenade') this.step = 3;
  }

  finish(world) {
    this.attempts++;
    this.damage = world.stats.summary().teams[0].damageDealt;
    this.weapon = world.teams[0].weapon;
  }

  hint(weapon, charging) {
    if (this.guided) {
      if (this.step === 0) return '1/3 · Mit ↑ oder ↓ den Zielwinkel verändern.';
      if (this.step === 1 || (this.step === 2 && weapon !== 'grenade'))
        return '2/3 · Mit B das Waffenmenü öffnen und mit 2 die Granate wählen.';
      if (this.step === 2)
        return charging
          ? '3/3 · Leertaste loslassen und Flugbahn beobachten.'
          : '3/3 · Leertaste halten, um den Wurf aufzuladen.';
    }
    const result = this.attempts ? 'Versuch ' + this.attempts + ' · ' + this.damage + ' Schaden' : 'Ohne Zeitlimit';
    return result + ' · B Waffen · R Zurücksetzen · Esc Menü';
  }
}
