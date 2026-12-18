import * as THREE from 'three';
// Nur den Renderer abfangen. Andere Programmfehler sollen sichtbar bleiben.
export function createRenderer() {
  try {
    return new THREE.WebGLRenderer({ antialias: true });
  } catch (error) {
    const message = document.createElement('main');
    message.setAttribute('role', 'alert');
    message.style.cssText = 'color:#f5fbff;max-width:32rem;margin:10vh auto;padding:24px;line-height:1.55';
    const title = document.createElement('h1');
    title.textContent = '3D-Grafik konnte nicht starten';
    const tip = document.createElement('p');
    tip.textContent =
      'Das Spiel braucht WebGL 2. Prüfe, ob die Grafikbeschleunigung im Browser aktiviert ist. Starte den Browser danach neu oder versuche einen anderen Browser.';
    const retry = document.createElement('button');
    retry.style.cssText =
      'padding:12px 20px;background:#ffd36b;color:#112033;border:0;border-radius:8px;font:inherit;cursor:pointer';
    retry.textContent = 'Erneut laden';
    retry.onclick = () => location.reload();
    message.append(title, tip, retry);
    document.body.replaceChildren(message);
    retry.focus();
    throw error;
  }
}
