# ---------------------------------------------------------------------------
# Container-Image für Inselduell3D (Multi-Stage-Build)
#
#   Stufe 1 "build":  Node installiert die Pakete und baut das Spiel (npm run build -> dist/)
#   Stufe 2 "runtime": nur nginx und die fertigen Dateien. Node, Quellcode und
#                      Entwicklungs-Pakete landen NICHT im Image (kleiner, weniger Angriffsfläche).
#
# Bauen:    docker build -t inselduell3d .
# Starten:  docker run --rm -p 8080:8080 inselduell3d   ->  http://localhost:8080
# ---------------------------------------------------------------------------

# ---- Stufe 1: bauen ----
FROM node:22-alpine@sha256:83d923b3c7447fd998cbada9d918d67f64efc7375a104f4ce681f0e8cd496400 AS build
WORKDIR /app
# Erst nur die Paketlisten kopieren: Docker kann "npm ci" dann aus dem Cache nehmen,
# solange sich die Abhängigkeiten nicht ändern (schnellere Builds).
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY . .
RUN npm run build

# ---- Stufe 2: ausliefern ----
# nginx-unprivileged läuft als Benutzer "nginx" statt als root und lauscht auf Port 8080.
# 1.31 statt 1.29: Die Reihe 1.29 wird nicht mehr gepflegt, Trivy fand darin 77 hohe und kritische
# Lücken in Systembibliotheken (busybox, curl, brotli ...). Digest eintragen: npm run pin-images
FROM nginxinc/nginx-unprivileged:1.31-alpine@sha256:b5047b9b76845eac124358373c6852377c52e4b05834a47647e955dd91cb8f1e AS runtime
# Sicherheitsupdates von Alpine, die nach dem Basis-Image erschienen sind (nur dafür kurz als root)
USER root
RUN apk upgrade --no-cache
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY deploy/security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
USER nginx
HEALTHCHECK --interval=30s --timeout=3s CMD wget -q -O /dev/null http://127.0.0.1:8080/ || exit 1
