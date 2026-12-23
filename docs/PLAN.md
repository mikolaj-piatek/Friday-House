# Plan etapów

Jeden etap = jedna sesja i jedna gałąź (`etap-N`). Po etapie: `npm run check` przechodzi,
ten plik zaktualizowany, commit, krótkie podsumowanie i stop. Szczegóły w `docs/SPEC.md` (sekcja 10).

| Etap | Zakres | Gotowe, gdy | Stan |
|---|---|---|---|
| 0 | Szkielet, `CLAUDE.md`, dokumenty, skrypty kontrolne, baza z migracjami, pusta PWA, Docker | `npm run check` przechodzi, a celowe złamanie granicy modułu je przerywa | zrobiony |
| 1 | Użytkownicy, urządzenia, akceptacja admina, PIN, blokada, uprawnienia, komendy ratunkowe | Testy pokrywają odrzucone, wygasłe i odebrane urządzenie, blokadę PIN-u i każdy poziom uprawnień | zrobiony |
| 2 | WebAuthn, HTTPS, `DEPLOY.md` | Odcisk palca sprawdzony na prawdziwym telefonie przez użytkownika | do zrobienia |
| 3 | `shopping` z trybem offline, potem `ADD_MODULE.md` na jego podstawie | Zmiany z dwóch urządzeń offline łączą się bez duplikatów | do zrobienia |
| 4 | Przypomnienia, `vehicles`, `insurance`, `inspections` | Test z podstawionym zegarem potwierdza terminy, brak powtórek i nadrabianie po przerwie | do zrobienia |
| 5 | Połączenie z Home Assistant, `smarthome`, powiadomienia na telefon | Zerwane połączenie wraca samo, a encja spoza listy nie wychodzi z serwera | do zrobienia |
| 6 | `budget` ze źródłem ręcznym i `ha-entity` | Ta sama faktura nie powstaje dwa razy | do zrobienia |
| 7 | Pulpit, kopie zapasowe, przegląd bezpieczeństwa i dostępności | Odtworzenie z kopii sprawdzone na czystej instalacji | do zrobienia |

## Etap 0: co powstało

- Serwer: `server/main.ts`, rdzeń w `server/core/` (konfiguracja, log, `db.ts` jako jedyny
  import `node:sqlite`, migracje z sumą kontrolną, router, HTTP z CSP/nagłówkami/limitem
  ciała/kontrolą `Origin`, pliki statyczne, rejestr modułów z walidacją manifestów, zdarzenia).
- Frontend: pusta PWA (Preact), powłoka z nawigacją dolną/boczną, motyw jasny/ciemny,
  komponenty stanów, service worker z buforem samej powłoki, manifest i ikony.
- Skrypty: `scripts/check-boundaries.ts`, `scripts/generate-map.ts` (+ testy na atrapach repo).
- Docker: `Dockerfile`, `docker-compose.yml` (aplikacja + Caddy), `Caddyfile`.

## Etap 1: co powstało

- Serwer: `server/core/auth/` (konta, urządzenia, PIN, sesje, dziennik, trasy), `permissions.ts`
  z poziomami modułów, strażnicy `user` i `admin` w routerze, `server/admin.ts` (komendy ratunkowe).
- Frontend: `web/core/auth/` (logowanie, oczekiwanie, PIN, blokada po bezczynności),
  `web/core/admin/` (urządzenia, domownicy, dziennik), nawigacja z `/api/modules`.
- Moduł dostaje `req.user` w trasach i `level` w ekranie. Trasy rdzenia w `MAP.md` pochodzą z routera.

## Wskazówki dla następnych etapów

- Etap 2: logowanie biometrią dopisz obok `unlock` w `server/core/auth/sessions.ts` (ta sama sesja
  i blokada); ekran w `web/core/auth/pin.tsx`. Przeczytaj `server/core/auth/CLAUDE.md`.
- Etap 2: `Caddyfile` ma teraz `tls internal`; docelowo DNS-01 (potrzebny obraz Caddy
  z wtyczką DNS dostawcy). Uzupełnij `docs/DEPLOY.md`.
- Etap 3: walidatory z `server/core/validate.ts` nie są jeszcze w `server/core/api.ts`; wyeksportuj
  te, których potrzebuje moduł. Zmiany na żywo (SSE) nie mogą same przedłużać sesji i muszą się
  zamknąć po blokadzie lub odebraniu dostępu.
- Etap 3: `docs/ADD_MODULE.md` jest szkicem; przepisz go na podstawie `modules/shopping/`.
- Etap 7: kopie zapasowe (`VACUUM INTO` przez `server/core/db.ts`).

## Do sprawdzenia przez użytkownika (etap 0)

- `docker compose up --build` sprawdzone lokalnie (`FH_DOMAIN=localhost`): aplikacja `healthy`,
  HTTPS przez Caddy, przekierowanie z HTTP, port 3000 niewystawiony, użytkownik `node`,
  system plików tylko do odczytu poza `/data`. Na docelowym serwerze sprawdzić z prawdziwą domeną.
- Instalacja PWA na telefonie wymaga HTTPS i domeny (etap 2).

## Do sprawdzenia przez użytkownika (etap 1)

- Na prawdziwym telefonie: klawiatura numeryczna przy PIN-ie, blokada po powrocie z tła.
- Komendy ratunkowe w kontenerze (`docker compose exec app node server/admin.ts ...`).

## Później

(pomysły spoza specyfikacji; nie realizować bez decyzji użytkownika)

- Zmiana własnego hasła przez domownika (teraz ustawia je administrator).
- Licznik oczekujących próśb przy „Administracja”.
