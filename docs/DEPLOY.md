# Instalacja

> Szkic z etapu 0. Pełna instrukcja (domena, certyfikat Let's Encrypt przez DNS-01, VPN,
> kopie zapasowe i odtwarzanie) powstaje w etapach 2 i 7.

## Zasady

- Aplikacja działa tylko w sieci lokalnej. Nie wystawiaj jej do internetu. Dostęp spoza domu:
  VPN (WireGuard lub Tailscale).
- HTTPS jest konieczne także w domu (odcisk palca, tryb offline). Potrzebna jest nazwa domenowa.

## Uruchomienie lokalne (deweloperskie)

```
npm ci
npm run build
FH_ORIGIN=http://localhost:3000 npm start
```

Tryb deweloperski: `npm run dev:server` i w drugim terminalu `npm run dev:web`.

## Docker Compose

1. Skopiuj `.env.example` do `.env` i uzupełnij wartości.
2. `docker compose up -d --build`
3. Sprawdź: `docker compose ps` (stan `healthy`).

Dane aplikacji są w wolumenie `fh-data` (plik bazy SQLite). Kontener działa jako użytkownik
bez uprawnień roota. Port 443 wystawia tylko Caddy.

## Zmienne środowiskowe

| Zmienna | Znaczenie |
|---|---|
| `FH_DOMAIN` | nazwa domenowa aplikacji, np. `dom.example.pl` |
| `FH_ORIGIN` | pełny adres, np. `https://dom.example.pl` (zapisy z innych adresów są odrzucane) |
| `FH_PORT` | port serwera aplikacji (domyślnie 3000) |
| `FH_HOST` | adres nasłuchu (domyślnie 127.0.0.1; w kontenerze 0.0.0.0) |
| `FH_DATA_DIR` | katalog danych (domyślnie `./data`, w kontenerze `/data`) |
