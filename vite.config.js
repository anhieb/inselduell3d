// ---------------------------------------------------------------------------
// Vite-Konfiguration
// ---------------------------------------------------------------------------

// Content Security Policy: legt fest, woher die Seite Skripte, Styles, Bilder usw.
// laden darf. Alles Fremde (z.B. eingeschleuster Code) wird vom Browser blockiert.
// Als <meta>-Tag, weil GitHub Pages keine eigenen HTTP-Header erlaubt.
const CSP = [
  "default-src 'self'", // grundsätzlich nur Dateien von der eigenen Adresse
  "script-src 'self'", // keine Inline-Skripte, kein eval, keine fremden Skripte
  "style-src 'self' 'unsafe-inline'", // HUD, Menü und lil-gui erzeugen <style>-Elemente zur Laufzeit
  "img-src 'self' data: blob:", // Favicon als data:-URL, Texturen werden im Code erzeugt
  "connect-src 'self'", // fetch nur zur eigenen Adresse (z.B. später settings.json)
  "font-src 'self' data:", // lil-gui bringt seine Symbol-Schrift als data:-URL im CSS mit
  "object-src 'none'", // keine Plugins (Flash o.ae.)
  "base-uri 'self'", // <base> kann nicht auf fremde Seiten umgebogen werden
  "form-action 'none'", // das Spiel hat keine Formulare, die irgendwohin senden
].join('; ');

/** Fügt die CSP nur in den fertigen Build ein. Im Entwicklungsmodus braucht Vite Inline-Code und WebSockets. */
function contentSecurityPolicy() {
  return {
    name: 'content-security-policy',
    apply: 'build',
    transformIndexHtml(html) {
      // direkt nach dem charset-Tag, damit die Regel vor allem anderen gilt
      return html.replace(
        '<meta charset="UTF-8" />',
        `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`,
      );
    },
  };
}

export default {
  // Relative Pfade, damit der Build-Ordner "dist" auch in einem Unterordner läuft
  // (z.B. auf GitHub Pages unter https://<name>.github.io/<repo>/)
  base: './',
  plugins: [contentSecurityPolicy()],
  build: {
    // three.js allein ist gut 500 kB groß. Die Standard-Warnung wäre hier nur Rauschen.
    chunkSizeWarningLimit: 1000,
    rollupOptions: {
      output: {
        // Bibliotheken (three.js, lil-gui) in eine eigene Datei: Sie ändern sich selten. Nach einem Update des
        // Spiels lädt der Browser nur den neuen Spielcode, die Bibliotheken kommen aus seinem Zwischenspeicher.
        manualChunks(id) {
          if (id.includes('node_modules')) return 'vendor';
        },
      },
    },
  },
};
