# Instalacja

> Kopie zapasowe i odtwarzanie dojdą w etapie 7.

## Zasady

- Na razie aplikacja działa tylko w sieci lokalnej, a spoza domu przez VPN. Nie wystawiaj jej do
  internetu przed etapem 8, który doda potrzebne zabezpieczenia (D19 w `docs/DECISIONS.md`).
- HTTPS jest konieczne także w domu (odcisk palca, tryb offline). Potrzebna jest nazwa domenowa,
  bo odcisk palca nie działa na samym adresie IP.
- **Wybierz domenę raz.** Po jej zmianie każde urządzenie jest dla aplikacji nowe: trzeba się na nim
  zalogować, dostać akceptację, ustawić PIN i ponownie włączyć odcisk palca. Jeśli wszyscy
  administratorzy stracą przez to dostęp, użyj `approve-device` (niżej).

## Testy lokalne

Na czas budowy aplikacji to wystarczy. Domena, certyfikat, `.env` i Docker nie są potrzebne.

```
npm ci
npm run build
npm start
```

Otwórz `http://localhost:3000` (nie `127.0.0.1` ani adres IP komputera: logowanie i odcisk palca
działają bez HTTPS tylko pod `localhost`). Kod pierwszego administratora jest w terminalu.
Baza powstaje w `./data`.

**Telefon z Androidem przez USB:** włącz na nim debugowanie USB, podłącz go i uruchom:

```
adb reverse tcp:3000 tcp:3000
```

Potem w Chrome na telefonie otwórz `http://localhost:3000`. Polecenie powtórz po odłączeniu kabla.
iPhone nie ma takiej możliwości, sprawdzisz go dopiero po wdrożeniu z HTTPS.

**Komputer bez czytnika:** w Chrome otwórz narzędzia deweloperskie → More tools → WebAuthn, włącz
wirtualne środowisko i dodaj klucz `ctap2` / `internal` z obsługą „user verification”.

**Praca nad kodem:** `FH_ORIGIN=http://localhost:5173 npm run dev:server` i w drugim terminalu
`npm run dev:web`, adres `http://localhost:5173`. `FH_ORIGIN` musi być zgodny z adresem
w przeglądarce, inaczej zapisy są odrzucane.

## Docker Compose

1. Przygotuj domenę i certyfikat według wariantu A albo B (niżej).
2. Skopiuj `.env.example` do `.env`, uzupełnij wartości i ogranicz dostęp: `chmod 600 .env`.
3. `docker compose build`
4. Sprawdź konfigurację proxy:
   `docker compose run --rm --no-deps proxy caddy validate --config /etc/caddy/Caddyfile`
5. `docker compose up -d`
6. Sprawdź: `docker compose ps` (`app` ma stan `healthy`) i `docker compose logs proxy`.

Dane aplikacji są w wolumenie `fh-data` (plik bazy SQLite). Kontener działa jako użytkownik
bez uprawnień roota. Porty 80 i 443 wystawia tylko Caddy. Certyfikaty są w wolumenie `caddy-data`.
Nie kasuj go: Let's Encrypt ogranicza liczbę nowych certyfikatów.

## Wariant A (zalecany): własna domena i Let's Encrypt

Certyfikat powstaje przez DNS-01: Caddy dopisuje na chwilę rekord w DNS domeny. Nie trzeba otwierać
żadnych portów, a telefony ufają certyfikatowi bez konfiguracji. Gotowa konfiguracja jest dla
Cloudflare. Domena może być kupiona gdzie indziej, wystarczy przenieść jej serwery DNS.

1. Nadaj serwerowi stały adres w sieci domowej (rezerwacja DHCP w routerze), np. `192.168.1.10`.
2. W DNS domeny dodaj rekord `A`: `dom.example.pl` → `192.168.1.10`. W Cloudflare wybierz
   „DNS only” (szara chmurka). Nie dodawaj rekordu `AAAA`.
3. W Cloudflare utwórz token API z uprawnieniami `Zone / Zone / Read` i `Zone / DNS / Edit`,
   ograniczony do tej jednej domeny.
4. W `.env` ustaw:
   ```
   FH_DOMAIN=dom.example.pl
   FH_ORIGIN=https://dom.example.pl
   FH_TLS=cloudflare
   FH_DNS_TOKEN=<token>
   ```
5. Uruchom kontenery. Certyfikat zwykle powstaje w kilka minut, a potem odnawia się sam.

Domowy adres i nazwa będą publicznie widoczne w DNS, a nazwa także w rejestrach certyfikatów.
To nie daje nikomu dostępu z zewnątrz, ale nie wpisuj w nazwę niczego prywatnego.

**Inny dostawca DNS:** znajdź wtyczkę na <https://github.com/caddy-dns>, wpisz ją w
`deploy/caddy/Dockerfile` zamiast Cloudflare, dodaj `deploy/caddy/tls-<nazwa>.caddy` według jej
opisu i ustaw `FH_TLS=<nazwa>`. Dodatkowe klucze przekaż w `environment` usługi `proxy`.

## Wariant B (zapasowy): własny urząd certyfikacji

Bez własnej domeny. Certyfikat wystawia Caddy, ale każde urządzenie musi zaufać jego urzędowi.
Odcisk palca sprawdź wtedy na każdym modelu telefonu, bo przeglądarki różnie traktują takie
certyfikaty.

1. W domowym DNS (router, Pi-hole, AdGuard Home) ustaw nazwę, np. `dom.home.arpa`, na adres serwera.
2. W `.env` ustaw `FH_DOMAIN=dom.home.arpa`, `FH_ORIGIN=https://dom.home.arpa`, `FH_TLS=internal`.
3. Uruchom kontenery i skopiuj certyfikat urzędu:
   `docker compose cp proxy:/data/caddy/pki/authorities/local/root.crt fh-root.crt`
4. Przenieś `fh-root.crt` na urządzenia i zainstaluj:
   - Android: ustawienia zabezpieczeń → instalacja certyfikatu → certyfikat CA.
   - iPhone: otwórz plik, zainstaluj profil, potem Ustawienia → Ogólne → To urządzenie →
     Ustawienia zaufania certyfikatów i włącz pełne zaufanie.
   - Komputer: magazyn zaufanych urzędów systemu lub przeglądarki.

Klucz tego urzędu jest w wolumenie `caddy-data`. Kto go zdobędzie, może podszyć się na tych
urządzeniach pod dowolną stronę, więc nie kopiuj go poza serwer.

## Telefon

1. W domowym Wi-Fi otwórz `https://<FH_DOMAIN>` w Chrome (Android) lub Safari (iPhone).
2. Zaloguj się, poczekaj na akceptację, ustaw PIN i włącz odcisk palca lub twarz.
3. Dodaj aplikację do ekranu głównego. Na iPhonie zainstalowana aplikacja może wymagać osobnego
   logowania, więc tam najpierw dodaj ją do ekranu, a dopiero potem się loguj.

Odcisk palca lub twarz włączysz i wyłączysz później na ekranie „Urządzenie”.

## Dostęp spoza domu

Do etapu 8 tylko przez VPN. Nie ustawiaj jeszcze przekierowania portów na aplikację.

- **Tailscale**: zainstaluj na serwerze i telefonach. Na serwerze włącz trasę do jego domowego
  adresu (`tailscale up --advertise-routes=192.168.1.10/32`, wymaga włączonego przekazywania IP),
  a potem zatwierdź ją w panelu Tailscale.
- **WireGuard** (często wbudowany w router): w `AllowedIPs` telefonu wpisz adres serwera.

Domena zostaje ta sama, więc odcisk palca i sesje działają jak w domu. W wariancie B telefon musi
też pytać przez VPN domowy DNS.

## Gdy coś nie działa

| Objaw | Sprawdź |
|---|---|
| Nazwa nie otwiera się w domu, ale działa przez dane komórkowe w `nslookup` | Router blokuje adresy prywatne z publicznego DNS (ochrona przed DNS rebinding). Dodaj domenę do wyjątków albo ustaw nazwę w domowym DNS. |
| Ostrzeżenie o certyfikacie (wariant A) | `docker compose logs proxy`: błędny token, zły zakres tokenu lub `FH_TLS` inne niż `cloudflare`. |
| „Żądanie z nieznanego adresu” | `FH_ORIGIN` musi być dokładnie adresem z przeglądarki, z `https://` i bez ukośnika na końcu. |
| Brak przycisku odcisku palca | Telefon musi mieć ustawiony odcisk palca lub twarz i blokadę ekranu. Potrzebne jest HTTPS i domena. |
| Odcisk palca przestał działać | Odblokuj PIN-em, na ekranie „Urządzenie” wyłącz go i włącz ponownie. |

## Pierwszy administrator

1. Przy pustej bazie serwer wypisuje w logu jednorazowy `setupCode`
   (`docker compose logs app`). Po każdym restarcie kod jest nowy.
2. Otwórz aplikację, wpisz kod i utwórz konto. To urządzenie jest zaakceptowane od razu.

## Komendy ratunkowe

Uruchamiaj na serwerze, aplikacja może w tym czasie działać:

```
docker compose exec app node server/admin.ts approve-device <kod>
docker compose exec app node server/admin.ts reset-password <login>
```

- `approve-device`: akceptuje urządzenie, które pokazuje ten kod (np. nowy telefon jedynego admina).
- `reset-password`: wypisuje nowe, losowe hasło i kończy sesje tej osoby.

Bez Dockera: `npm run admin -- <komenda>` z tym samym `FH_DATA_DIR` co serwer.

## Zmienne środowiskowe

| Zmienna | Znaczenie |
|---|---|
| `FH_DOMAIN` | nazwa domenowa aplikacji, np. `dom.example.pl` |
| `FH_ORIGIN` | pełny adres, np. `https://dom.example.pl` (zapisy z innych adresów są odrzucane) |
| `FH_TLS` | źródło certyfikatu: `cloudflare` lub `internal` (domyślnie `internal`) |
| `FH_DNS_TOKEN` | token API do DNS, tylko dla `FH_TLS=cloudflare`; trafia wyłącznie do kontenera `proxy` |
| `FH_PORT` | port serwera aplikacji (domyślnie 3000) |
| `FH_HOST` | adres nasłuchu (domyślnie 127.0.0.1; w kontenerze 0.0.0.0) |
| `FH_DATA_DIR` | katalog danych (domyślnie `./data`, w kontenerze `/data`) |
