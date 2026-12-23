# Logowanie, urządzenia, uprawnienia

Tożsamość to dwa tajne ciasteczka: token urządzenia (długi) i token sesji (do blokady).
W bazie są tylko ich skróty. Rolę i uprawnienia czytamy z bazy przy każdym żądaniu.

## Pliki

| Plik | Odpowiada za |
|---|---|
| `index.ts` | składa całość, `authorize` dla `http.ts` (401 brak sesji, 403 brak uprawnień) |
| `contract.ts` | typy wspólne z `web/core/`, bez importów |
| `context.ts` | zegar, dziennik (`audit`), czas blokady, stałe 15 min |
| `login.ts` | pierwszy admin, hasło z opóźnieniem, prośba o dostęp |
| `devices.ts` | akceptacja, odrzucenie, odebranie, lista |
| `sessions.ts` | etap urządzenia (`describeState`), PIN, odblokowanie, sesja |
| `passkeys.ts`, `passkey-routes.ts` | odcisk palca lub twarz (WebAuthn): włączenie, wyłączenie, odblokowanie |
| `users.ts` | konta, role, hasła, ochrona ostatniego admina |
| `routes.ts`, `admin-routes.ts`, `input.ts` | trasy i walidacja pól |
| `crypto.ts`, `cookies.ts` | scrypt, tokeny, kody, ciasteczka |
| `../permissions.ts` | poziomy modułów (`none`, `read`, `write`) |
| `../../admin.ts` | komendy ratunkowe |

Ekrany: `web/core/auth/` i `web/core/admin/`. Trasy: `docs/MAP.md`. Powody: D10-D17 w `docs/DECISIONS.md`.

Tabele: `core_user`, `core_permission`, `core_device`, `core_session`, `core_login_throttle`, `core_audit`,
`core_passkey`, `core_passkey_challenge`.

## Etapy urządzenia

`login` → `pending` (15 min, potem `expired`; albo `rejected`) → `set-pin` (15 min) → `ready` ⇄ `locked`.
5 błędnych PIN-ów: `pin-locked`, wyjście przez hasło i nowy PIN (blokuje też odcisk palca). Odebranie: `revoked`.

## Pułapki

- Wyzwanie WebAuthn jest jednorazowe: kasuj je przed sprawdzeniem odpowiedzi.
- `scrypt` jest asynchroniczny. Próbę licz przed nim, a po nim sprawdź stan w bazie jeszcze raz
  (urządzenie mogło zostać odebrane, hasło zmienione).
- Każda trasa ze strażnikiem przedłuża sesję, chyba że żądanie ma nagłówek `X-Background`
  (`{ background: true }` w `http`) albo strażnik ma `passive`. Wszystko, co aplikacja robi sama, musi
  z tego korzystać, inaczej blokada po bezczynności nie zadziała. Strumień SSE: `../live.ts`.
- 401 oznacza tylko „brak sesji” i odświeża ekran logowania. Błędne hasło lub PIN to 403.
- Ciasteczka ustawia tylko rdzeń, zwracając `Reply` z `router.ts`.
- Zmiana hasła usuwa sesje i niedokończone logowania tej osoby.
- W `audit` nie zapisuj sekretów ani tekstu wpisanego przez niezalogowaną osobę bez sprawdzonego hasła.
- Usunięcie lub degradacja admina zawsze przez `users.ts` (sprawdza ostatniego admina).

## Testy

`test/helpers.ts` uruchamia prawdziwy serwer z podstawionym zegarem (`w.advance(minuty)`).
`test/authenticator.ts` to programowy czytnik linii papilarnych.
