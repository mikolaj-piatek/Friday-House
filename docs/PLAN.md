# Plan etapów

Jeden etap = jedna sesja i jedna gałąź (`etap-N`). Po etapie: `npm run check` przechodzi,
ten plik zaktualizowany, commit, krótkie podsumowanie i stop. Szczegóły w `docs/SPEC.md` (sekcja 10).

| Etap | Zakres | Gotowe, gdy | Stan |
|---|---|---|---|
| 0 | Szkielet, `CLAUDE.md`, dokumenty, skrypty kontrolne, baza z migracjami, pusta PWA, Docker | `npm run check` przechodzi, a celowe złamanie granicy modułu je przerywa | zrobiony |
| 1 | Użytkownicy, urządzenia, akceptacja admina, PIN, blokada, uprawnienia, komendy ratunkowe | Testy pokrywają odrzucone, wygasłe i odebrane urządzenie, blokadę PIN-u i każdy poziom uprawnień | zrobiony |
| 2 | WebAuthn, HTTPS, `DEPLOY.md` | Odcisk palca sprawdzony na prawdziwym telefonie przez użytkownika | zrobiony |
| 3 | `shopping` z trybem offline, potem `ADD_MODULE.md` na jego podstawie | Zmiany z dwóch urządzeń offline łączą się bez duplikatów | zrobiony |
| 3b | Wygląd: ikony i kolory modułów, kafelki na pulpicie, oddzielona administracja, wyraźna blokada (D26) | Na telefonie i komputerze każdy moduł ma ikonę i kafelek, a „Zablokuj” widać bez przewijania na każdym ekranie | do zrobienia |
| 4 | Przypomnienia, `vehicles`, `insurance`, `inspections` | Test z podstawionym zegarem potwierdza terminy, brak powtórek i nadrabianie po przerwie | do zrobienia |
| 5 | Połączenie z Home Assistant, `smarthome`, powiadomienia na telefon | Zerwane połączenie wraca samo, a encja spoza listy nie wychodzi z serwera | do zrobienia |
| 6 | `budget` ze źródłem ręcznym i `ha-entity` | Ta sama faktura nie powstaje dwa razy | do zrobienia |
| 7 | Pulpit, kopie zapasowe, przegląd bezpieczeństwa i dostępności | Odtworzenie z kopii sprawdzone na czystej instalacji | do zrobienia |
| 8 | Dostęp z internetu bez VPN (D19) | Nieznane urządzenie spoza domu nie dosięga logowania, a zaakceptowany telefon działa przez sieć komórkową | do zrobienia |
| 9 | Dodawanie zakupów głosem (D25), po etapie 5 | Nagranie „mleko, dwa chleby i masło” daje trzy pozycje do zatwierdzenia, a dźwięk nie opuszcza domu | do zrobienia |

## Etap 0: co powstało

- Serwer: `server/main.ts`, rdzeń w `server/core/` (konfiguracja, log, `db.ts` jako jedyny
  import `node:sqlite`, migracje z sumą kontrolną, router, HTTP z CSP/nagłówkami/limitem
  ciała/kontrolą `Origin`, pliki statyczne, rejestr modułów z walidacją manifestów, zdarzenia).
- Frontend: pusta PWA (Preact), powłoka z nawigacją dolną/boczną, motyw jasny/ciemny,
  komponenty stanów, service worker z buforem samej powłoki, manifest i ikony.
- Skrypty: `scripts/check-boundaries.ts`, `scripts/generate-map.ts` (+ testy na atrapach repo).
- Docker: `Dockerfile`, `docker-compose.yml` (aplikacja + Caddy).

## Etap 1: co powstało

- Serwer: `server/core/auth/` (konta, urządzenia, PIN, sesje, dziennik, trasy), `permissions.ts`
  z poziomami modułów, strażnicy `user` i `admin` w routerze, `server/admin.ts` (komendy ratunkowe).
- Frontend: `web/core/auth/` (logowanie, oczekiwanie, PIN, blokada po bezczynności),
  `web/core/admin/` (urządzenia, domownicy, dziennik), nawigacja z `/api/modules`.
- Moduł dostaje `req.user` w trasach i `level` w ekranie. Trasy rdzenia w `MAP.md` pochodzą z routera.

## Etap 2: co powstało

- Serwer: `server/core/auth/passkeys.ts` i `passkey-routes.ts` (WebAuthn, ta sama sesja i blokada
  co PIN), migracja `003_passkey.sql`, zależność `@simplewebauthn/server`.
- Frontend: `web/core/auth/webauthn.ts` i `device.tsx` (propozycja po ustawieniu PIN-u, ekran
  „To urządzenie”), przycisk na ekranie blokady.
- HTTPS: `deploy/caddy/` (własny obraz Caddy z DNS-01 dla Cloudflare albo własny urząd), `docs/DEPLOY.md`.

## Etap 3: co powstało

- Moduł `modules/shopping/` (wzór dla następnych): listy, pozycje, podpowiedzi, kolejka zmian w IndexedDB,
  podgląd bez zasięgu i bez PIN-u za zgodą użytkownika. Jedna trasa zapisu: `POST /sync`.
- Serwer: `server/core/live.ts` (`GET /api/live`, SSE z samymi sygnałami), żądania w tle nieprzedłużające sesji,
  `ctx.now()` i `ctx.changed()` dla modułów, `server/core/test/api.ts` dla testów modułów.
- Frontend: `web/core/live.ts`, `web/core/auth/offline.tsx`, limit czasu żądań, `start` i `offline` w `WebModule`,
  service worker zapisuje całą powłokę i otwiera ją, gdy serwer milczy.

## Wskazówki dla następnych etapów

- Etap 3b (przed etapem 4, żeby nowe moduły od razu miały ikonę i kafelek):
  - Ikony: własny mały zestaw SVG w `web/core/`, bez biblioteki. Moduł wybiera nazwę ikony i koloru w manifeście
    (`icon` już jest w `/api/modules`, ale nawigacja go nie pokazuje); start serwera odrzuca nieznaną nazwę.
    Kolory w `theme.css` dla obu motywów, kontrast AA; kolor nigdy nie jest jedynym oznaczeniem.
  - Pulpit: siatka kafelków wszystkich dostępnych modułów, 2 kolumny na telefonie, więcej na komputerze. Rdzeń rysuje
    ikonę, nazwę i link, a moduł może dodać krótką treść (`Tile`), np. zakupy „Do kupienia: 5 produktów”.
  - Nawigacja: na telefonie dolny pasek już przy jednym module ma 5 pozycji, a docelowo modułów będzie 6. Na dole
    Pulpit, najwyżej 3 moduły i „Więcej”; na komputerze moduły u góry paska bocznego.
  - Administracja i „Urządzenie” w osobnej grupie, z dala od modułów: na komputerze na dole paska, na telefonie w „Więcej”.
  - „Zablokuj” z ikoną kłódki i imieniem osoby: na telefonie w górnym pasku, na komputerze na dole paska bocznego.
  - Sprawdzić zrzutami: telefon i komputer, jasny i ciemny motyw, `admin` i `member`, nazwy przy powiększonym tekście.
- Etap 4: moduły mają już zegar (`ctx.now()`) i `startWorld` z `advance()` do testów. `intBetween` i `idParam`
  z `server/core/validate.ts` nie są jeszcze w `server/core/api.ts`; wyeksportuj je, gdy będą potrzebne.
- Etap 5: stan encji na żywo może użyć `ctx.changed()` i `onLive` (D21); strumień jest już gotowy.
- Etap 7: kafelki powstają w etapie 3b; tu dochodzą najbliższe terminy i rzeczy zaległe na górze pulpitu.
- Etap 7: kopie zapasowe (`VACUUM INTO` przez `server/core/db.ts`).
- Etap 8: dziś serwer nie zna adresu klienta (`http.ts`), a opóźnienie hasła działa na login (D12), więc
  z internetu każdy mógłby blokować czyjeś logowanie. Potrzebne: adres klienta od zaufanego proxy,
  dodawanie urządzeń tylko z sieci domowej, limity żądań na adres, wybór drogi wejścia.
  Komunikat sieciowy w `web/core/http.ts` wspomina o VPN.
- Etap 9: wymaga połączenia z Home Assistant (etap 5) i skonfigurowanego tam rozpoznawania polskiej mowy.
  - Przebieg: przycisk mikrofonu na liście → nagranie (limit ok. 30 s) → tekst → propozycje z ilością i kategorią
    (z podpowiedzi) → poprawka i zatwierdzenie → zwykłe operacje `item.save`. Nic nie trafia na listę bez zatwierdzenia.
  - Tekst na produkty dzielą proste reguły („i”, przecinki, liczebniki, jednostki), testowane bez dźwięku.
    Sama mowa nie ma przecinków, więc podział trzeba sprawdzić na prawdziwych nagraniach.
  - Do zmiany w rdzeniu: `Permissions-Policy` blokuje dziś mikrofon (`microphone=()` w `http.ts`), a limit ciała
    64 KB i tylko JSON nie wystarczą na dźwięk. Nagrań nie zapisujemy w bazie ani w logach.
  - Bez połączenia z domem przycisk jest nieaktywny; zostaje dyktowanie z klawiatury telefonu.

## Do sprawdzenia przez użytkownika (etap 0)

- `docker compose up --build` sprawdzone lokalnie (`FH_DOMAIN=localhost`): aplikacja `healthy`,
  HTTPS przez Caddy, przekierowanie z HTTP, port 3000 niewystawiony, użytkownik `node`,
  system plików tylko do odczytu poza `/data`. Na docelowym serwerze sprawdzić z prawdziwą domeną.
- Instalacja PWA na telefonie wymaga HTTPS i domeny (etap 2).

## Do sprawdzenia przez użytkownika (etap 1)

- Na prawdziwym telefonie: klawiatura numeryczna przy PIN-ie, blokada po powrocie z tła.
- Komendy ratunkowe w kontenerze (`docker compose exec app node server/admin.ts ...`).

## Do sprawdzenia przez użytkownika (etap 2)

Sprawdzone automatycznie: testy z programowym kluczem i pełny przepływ w Chrome z wirtualnym
czytnikiem. Zostało:

- Teraz, lokalnie: „Testy lokalne” w `docs/DEPLOY.md` (komputer, telefon z Androidem przez USB).
- Dopiero przy wdrożeniu na serwer: budowa obrazu `proxy`, `caddy validate` i certyfikat Let's Encrypt (nieuruchamiane; kroki w `docs/DEPLOY.md`).
- Na prawdziwym telefonie (Android już przez USB): włączenie odcisku palca lub twarzy, odblokowanie, anulowanie okna
  systemowego i powrót do PIN-u, a po wdrożeniu także działanie z ekranu głównego.

## Do sprawdzenia przez użytkownika (etap 3)

Sprawdzone automatycznie: testy z dwoma urządzeniami i pełny przepływ w Chrome (dwie osoby, wyłączony
i milczący serwer, start bez połączenia, odebranie dostępu). Zostało:

- Na telefonie z Androidem (USB, `docs/DEPLOY.md`): dodawanie z klawiatury, podpowiedzi, odhaczanie kciukiem,
  odłączenie kabla w trakcie i powrót.
- Po wdrożeniu: zmiany na żywo przez Caddy (`docker compose`), wyjście z zasięgu Wi-Fi z włączonym podglądem
  bez PIN-u, iPhone.

## Później

(pomysły spoza specyfikacji; nie realizować bez decyzji użytkownika)

- Zmiana własnego hasła przez domownika (teraz ustawia je administrator).
- Licznik oczekujących próśb przy „Administracja”.
- Zakupy: łączenie takich samych produktów dodanych przez dwie osoby, usuwanie podpowiedzi.
