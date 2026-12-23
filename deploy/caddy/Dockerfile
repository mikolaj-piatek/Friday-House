# Caddy with a DNS provider plugin, needed for Let's Encrypt certificates without open ports.
# Another provider: change the module here and add its tls-<name>.caddy file (docs/DEPLOY.md).
FROM caddy:2.11.9-builder-alpine AS build
RUN xcaddy build v2.11.9 --with github.com/caddy-dns/cloudflare@v0.2.4

FROM caddy:2.11.9-alpine
COPY --from=build /usr/bin/caddy /usr/bin/caddy
COPY Caddyfile tls-*.caddy /etc/caddy/
