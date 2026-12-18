# ---------------------------------------------------------------------------
# Container-Image für Worms 3D (Multi-Stage-Build)
#
#   Stufe 1 "build":  Node installiert die Pakete und baut das Spiel (npm run build -> dist/)
#   Stufe 2 "runtime": nur nginx und die fertigen Dateien. Node, Quellcode und
#                      Entwicklungs-Pakete landen NICHT im Image (kleiner, weniger Angriffsfläche).
#
# Bauen:    docker build -t worms3d .
# Starten:  docker run --rm -p 8080:8080 worms3d   ->  http://localhost:8080
# ---------------------------------------------------------------------------

# ---- Stufe 1: bauen ----
FROM node:25-alpine@sha256:bdf2cca6fe3dabd014ea60163eca3f0f7015fbd5c7ee1b0e9ccb4ced6eb02ef4 AS build
WORKDIR /app
# Erst nur die Paketlisten kopieren: Docker kann "npm ci" dann aus dem Cache nehmen,
# solange sich die Abhängigkeiten nicht ändern (schnellere Builds).
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY . .
RUN npm run build

# ---- Stufe 2: ausliefern ----
# nginx-unprivileged läuft als Benutzer "nginx" statt als root und lauscht auf Port 8080
FROM nginxinc/nginx-unprivileged:1.29-alpine@sha256:0c79d56aee561a1d81c63f00eee5fb5fe29279560cdc55e91425133104c7fbe6 AS runtime
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY deploy/security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
USER nginx
HEALTHCHECK --interval=30s --timeout=3s CMD wget -q -O /dev/null http://127.0.0.1:8080/ || exit 1
