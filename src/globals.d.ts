// Ergänzungen für die Typprüfung: Dinge, die der Browser zur Laufzeit hat,
// die TypeScript aber nicht kennt.
interface Window {
  /** Debug-Zugriff, nur mit ?debug in der Adresse (siehe main.js) */
  game?: any;
  /** Alter Name des AudioContext in Safari */
  webkitAudioContext?: typeof AudioContext;
}
