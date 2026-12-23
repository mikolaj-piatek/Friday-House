# Friday House: prompt do budowy aplikacji

## Jak użyć

1. Utwórz puste repozytorium i zapisz w nim ten plik jako `docs/SPEC.md`.
2. Uruchom Claude Code w repo i wklej:

   > Przeczytaj w całości docs/SPEC.md i wykonaj etap 0. Zatrzymaj się po nim.

3. Każdy kolejny etap uruchamiaj w nowej sesji, żeby kontekst był mały:

   > Wykonaj następny etap z docs/PLAN.md. Czytaj tylko pliki wskazane w CLAUDE.md dla tego typu zadania.

4. Gdy aplikacja już działa, nowe funkcje zlecaj tak:

   > Moduł: <nazwa>. Zmiana: <co ma robić>. Trzymaj się reguł z CLAUDE.md i nie czytaj kodu innych modułów.

Wszystko poniżej tej linii to specyfikacja dla Claude Code.

---

# SPECYFIKACJA

## 1. Cel i rola

Budujesz „Friday House”, prywatną aplikację do zarządzania jednym domem, dla kilku domowników. Działa na serwerze w domu. Interfejs jest po polsku, strefa czasowa to Europe/Warsaw, waluta to PLN. Kod i nazwy w kodzie są po angielsku, dokumentacja po polsku.

Priorytety, w tej kolejności:

1. bezpieczeństwo danych domowych,
2. kod, który da się rozbudowywać po jednym module, bez czytania reszty,
3. mało zależności,
4. wygoda na telefonie.

Gdy specyfikacja czegoś nie rozstrzyga, wybierz prostsze rozwiązanie i dopisz decyzję do `docs/DECISIONS.md`. Pytaj tylko wtedy, gdy wybór trudno cofnąć.

## 2. Technologia

| Warstwa | Wybór | Powód |
|---|---|---|
| Aplikacja na telefon, tablet i komputer | Jedna PWA (instalowana z przeglądarki) | Jeden kod na wszystkie urządzenia, bez sklepów z aplikacjami |
| Interfejs | Preact + TypeScript, zwykły CSS ze zmiennymi | Mały, bez własnych zależności |
| Serwer | Node.js 26 LTS, wbudowane `node:http` | Node uruchamia TypeScript bez kompilacji |
| Baza | SQLite przez wbudowane `node:sqlite` | Jeden plik, prosta kopia zapasowa |
| Home Assistant | WebSocket API przez wbudowany `WebSocket` | Bez dodatkowej biblioteki |
| Testy | `node:test` | Wbudowane |
| Budowanie frontendu | Vite (tylko deweloperskie) | Nie trafia na serwer produkcyjny |
| Uruchomienie | Docker Compose: aplikacja + reverse proxy z HTTPS | Jedna komenda |

`node:sqlite` ma w Node 26 status „release candidate”. Dlatego używaj go wyłącznie w `server/core/db.ts`, żeby dało się go wymienić w jednym miejscu.

### Dozwolone zależności

- Produkcyjne: `preact`, `@simplewebauthn/server`. Ta druga jest świadomym wyjątkiem: weryfikacji odcisku palca nie piszemy samodzielnie.
- Deweloperskie: `typescript`, `vite`, `@types/node`.
- Każda inna wymaga zgody użytkownika. Zanim o nią poprosisz, pokaż, ile kodu zajęłoby rozwiązanie bez niej.
- Bez ORM, routera, biblioteki stanu, biblioteki dat, frameworka CSS i zestawu komponentów.
- Wersje przypięte dokładnie, `package-lock.json` w repo.

Pisz TypeScript zgodny z usuwaniem typów w Node: bez `enum`, `namespace` i parameter properties, importy z rozszerzeniem `.ts`, `strict: true`, `erasableSyntaxOnly: true`. JSX tylko w `web/`.

## 3. Architektura: moduły, które można czytać osobno

To najważniejsza część specyfikacji. Zmiana w jednym module ma wymagać przeczytania `CLAUDE.md`, folderu tego modułu i ewentualnie jednego pliku z publicznym API rdzenia.

```
CLAUDE.md                 reguły i tabela „co czytać”, maks. 120 linii
docs/
  SPEC.md                 ten plik, czytany tylko przy planowaniu
  PLAN.md                 etapy i ich stan
  MAP.md                  generowana mapa modułów, tras, tabel i zdarzeń
  DECISIONS.md            decyzje, po 3-5 linii każda
  ADD_MODULE.md           przepis na nowy moduł krok po kroku
  DEPLOY.md               instalacja, HTTPS, kopie, odzyskiwanie
server/
  main.ts                 tylko start i rejestracja modułów
  core/
    api.ts                JEDYNY plik rdzenia, który importują moduły
    ...                   db, http, auth, permissions, reminders, events, notify
modules/
  <nazwa>/
    CLAUDE.md             cel, tabele, trasy, zdarzenia, pułapki; maks. 60 linii
    manifest.ts           id, nazwa, ikona, poziomy uprawnień, trasy, zdarzenia
    contract.ts           typy wspólne dla serwera i widoku
    server.ts             trasy i logika
    migrations/           001_init.sql, 002_...
    web/                  ekrany i kafelek na pulpit
    test/
web/
  core/
    api.ts                JEDYNY plik rdzenia frontendu, który importują moduły
    ...                   klient HTTP, nawigacja, komponenty, motyw
scripts/
  check-boundaries.ts     pilnuje reguł
  generate-map.ts         tworzy docs/MAP.md z manifestów
```

### Reguły

1. Moduł importuje tylko własne pliki, `server/core/api.ts` i `web/core/api.ts`. Nigdy inny moduł.
2. Moduły rozmawiają przez zdarzenia (`events.emit`, `events.on`) albo usługi rdzenia. Zdarzenia i ich dane są opisane w manifeście nadawcy.
3. Tabele mają prefiks modułu, np. `vehicles_car`. Moduł nie czyta cudzych tabel.
4. Rdzeń nie zna nazw modułów. Dodanie modułu to nowy folder i jedna linia w pliku rejestrującym.
5. Plik ma najwyżej 300 linii. Dłuższy dziel według odpowiedzialności.
6. Zmiana tras, tabel lub zdarzeń wymaga aktualizacji `CLAUDE.md` modułu w tym samym commicie.
7. Raz wydanej migracji nie edytujemy, dodajemy następną.

`npm run check` uruchamia kontrolę typów, `check-boundaries.ts`, sprawdzenie, czy `MAP.md` jest aktualna, i testy. Skrypt granic ma przerywać z błędem przy złamaniu reguł 1, 3 i 5 oraz limitów długości plików `CLAUDE.md`.

### Tabela do głównego CLAUDE.md

| Zadanie | Czytaj |
|---|---|
| Zmiana w module X | `modules/X/CLAUDE.md`, potem potrzebne pliki z `modules/X/` |
| Nowy moduł | `docs/ADD_MODULE.md` i `modules/shopping/` jako wzór |
| Moduł potrzebuje czegoś z rdzenia | `server/core/api.ts` lub `web/core/api.ts` |
| Logowanie, uprawnienia | `server/core/auth/CLAUDE.md` |
| Kto emituje zdarzenie, gdzie jest trasa | `docs/MAP.md` |
| Instalacja | `docs/DEPLOY.md` |

Dopisz tam regułę: „Nie skanuj całego repo. Jeśli tabela nie wystarcza, użyj `MAP.md`, a potem wyszukiwania po konkretnej nazwie. Jeśli mimo to trzeba było czytać inny moduł, popraw dokumentację”.

## 4. Logowanie i urządzenia

### Pierwsze logowanie na urządzeniu (dwa etapy)

1. Użytkownik podaje login i hasło.
2. Urządzenie dostaje status „oczekuje” i pokazuje krótki kod. Admin widzi prośbę z nazwą urządzenia, użytkownikiem, czasem i tym samym kodem, a potem akceptuje ją lub odrzuca. Bez akceptacji nie ma dostępu do żadnych danych. Prośba wygasa po 15 minutach.

Po akceptacji użytkownik ustawia PIN i opcjonalnie odcisk palca lub twarz. Komputer przechodzi tę samą drogę co telefon.

### Codzienne odblokowanie

- PIN: 6 cyfr, sprawdzany na serwerze, działa tylko razem z tajnym tokenem zaakceptowanego urządzenia.
- Biometria: WebAuthn z `userVerification: "required"`. Zawsze dostępny jest PIN jako zapas.
- Blokada po 5 minutach bezczynności (konfigurowalne) i po ponownym otwarciu aplikacji. Blokada unieważnia sesję po stronie serwera, a nie tylko zasłania ekran.
- 5 błędnych PIN-ów blokuje urządzenie do ponownego pełnego logowania. Hasło ma rosnące opóźnienie po błędach.

### Konto admina

- Pierwszego admina zakłada się jednorazowym kodem wypisanym w logu serwera przy pustej bazie. To urządzenie jest zaakceptowane od razu.
- Nowe urządzenie admina akceptuje admin z innego urządzenia albo komenda na serwerze: `npm run admin -- approve-device <kod>`. Druga komenda, `reset-password`, ratuje przed utratą dostępu.
- Nie można usunąć ani zdegradować ostatniego admina.
- Admin może w każdej chwili odebrać dostęp urządzeniu, a sesja kończy się natychmiast.

### Wymagania bezpieczeństwa

- Hasła i PIN-y: `scrypt` z osobną solą. Tokeny w bazie tylko jako skrót. Porównania w stałym czasie.
- Ciasteczka `HttpOnly`, `Secure`, `SameSite=Strict`. Przy zapisie sprawdzaj `Origin`.
- Restrykcyjne CSP, bez zasobów z zewnętrznych serwerów, żadnego `innerHTML` z danymi.
- Każde zapytanie SQL z parametrami. Wejście walidowane na granicy tras, z limitem rozmiaru.
- Sekrety tylko w zmiennych środowiskowych, nigdy w repo, logach ani odpowiedziach API. `.env.example` bez wartości.
- Dziennik zdarzeń: logowania, akceptacje, zmiany uprawnień.

## 5. Uprawnienia

- Role: `admin` i `member`. Admin ma pełny dostęp.
- Dla każdego domownika i modułu osobny poziom: `none`, `read`, `write`. Domyślnie `none`.
- Moduł deklaruje poziomy w manifeście. Każda trasa musi podać wymagany poziom, a serwer nie startuje, jeśli go brakuje.
- Sprawdzanie zawsze na serwerze. Interfejs dodatkowo ukrywa niedostępne moduły, także ich kafelki, przypomnienia i powiadomienia.
- Zmiana uprawnień działa od następnego żądania.

## 6. Usługa przypomnień (rdzeń)

Korzystają z niej auta, budżet, ubezpieczenie domu i przeglądy. Moduły nie piszą własnych harmonogramów.

- Moduł przekazuje: własny identyfikator pozycji, tytuł, termin i listę wyprzedzeń w dniach.
- Domyślne wyprzedzenia to 30, 14, 7 i 1 dzień oraz dzień terminu. Dla rachunków 7, 1 i dzień terminu. Użytkownik może je zmienić przy pozycji.
- Sprawdzanie raz dziennie o 8:00 oraz przy starcie serwera, żeby wyłączenie prądu nie zgubiło przypomnienia. To samo przypomnienie nie wychodzi dwa razy.
- Po terminie pozycja jest „zaległa”, dopóki ktoś jej nie zamknie.
- Zamknięcie pozycji cyklicznej proponuje następny termin do potwierdzenia.
- Kanały: lista w aplikacji (zawsze) i powiadomienie na telefon przez aplikację mobilną Home Assistant (`notify.mobile_app_...`). Admin przypisuje domownikowi jego usługę `notify`. Treść powiadomienia jest krótka, bez kwot i numerów polis.

## 7. Moduły

### a) `smarthome`: podgląd Home Assistant

- Tylko podgląd. Wersja pierwsza nie wywołuje usług sterujących urządzeniami.
- Serwer łączy się z `/api/websocket` tokenem długoterminowym. Token nigdy nie trafia do przeglądarki.
- Przebieg: `auth`, `get_states`, `subscribe_events` dla `state_changed`, `ping`, ponowne łączenie z rosnącym opóźnieniem.
- Admin wybiera widoczne encje i grupuje je w pokoje. Domyślnie nic nie jest widoczne. Lista jest egzekwowana na serwerze.
- Aktualizacje do przeglądarki przez Server-Sent Events. Przy braku połączenia widać ostatni stan i jego godzinę.
- Samo połączenie z Home Assistant jest w rdzeniu (`server/core/ha/`), bo używają go też powiadomienia i budżet.

### b) `shopping`: lista zakupów (moduł wzorcowy)

- Wiele list, pozycje z ilością i kategorią, odhaczanie, podpowiedzi z historii.
- Zmiany widoczne na żywo u innych domowników.
- Dodawanie głosem (etap 9): krótkie nagranie zamienia się w propozycje produktów, które użytkownik zatwierdza.
- Działa bez zasięgu: dodawanie i odhaczanie trafia do kolejki w IndexedDB i synchronizuje się po powrocie. Operacje mają identyfikatory z klienta, więc powtórzenie nie tworzy duplikatów. Przy konflikcie wygrywa ostatnia zmiana danej pozycji.
- Lista zapisana offline jest widoczna bez PIN-u tylko wtedy, gdy użytkownik włączy to w ustawieniach. Domyślnie wyłączone. Inne moduły nie zapisują danych offline.

### c) `vehicles`: auta

- Marka, model, rok, numer rejestracyjny, VIN, przebieg, notatki.
- OC (ubezpieczyciel, numer polisy, składka, koniec ochrony), opcjonalnie AC i assistance, termin badania technicznego. Wszystkie z przypomnieniem.
- Terminy wpisuje się ręcznie. Dodaj odnośnik do gov.pl „Sprawdź swój pojazd”. Nie pobieraj danych z tego serwisu automatycznie.
- Historia polis i badań: odnowienie dodaje nowy wpis, nie nadpisuje starego.

### d) `budget`: kredyty i opłaty

- Kredyty: nazwa, bank, kwota początkowa, pozostałe saldo, rata, oprocentowanie, dzień płatności, data końca. Saldo aktualizuje użytkownik, aplikacja pokazuje datę ostatniej aktualizacji.
- Opłaty: prąd, woda, gaz, śmieci i własne kategorie. Rachunek ma kwotę, okres, termin, status i źródło. Opłaty stałe tworzą się cyklicznie.
- Widok miesiąca: do zapłaty, zapłacone, zaległe. Widok roku: suma według kategorii i porównanie z poprzednim rokiem.
- Kwoty jako liczby całkowite w groszach, nigdy liczby zmiennoprzecinkowe.
- Aplikacja nie wykonuje płatności.

#### Integracje z Enea i myORLEN (dawniej PGNiG)

Żaden z tych portali nie ma znanego publicznego API dla klientów indywidualnych. Według autorów nieoficjalnych integracji logowanie Enea eBOK jest chronione przez reCAPTCHA i czasem kod SMS, a myORLEN wymaga dodatkowego potwierdzenia. Dlatego:

- Aplikacja nie loguje się do tych portali, nie przechowuje do nich haseł i nie obchodzi zabezpieczeń.
- Dane pobiera nieoficjalna integracja zainstalowana w Home Assistant, a Friday House czyta z niej gotowe encje przez `server/core/ha/`.
- Interfejs źródła, `BillSource`, jest w `modules/budget/sources/`. Dwie implementacje: `manual` i `ha-entity`.
- `ha-entity` jest ogólne. Admin wskazuje kategorię, encję z kwotą oraz encję lub atrybut z terminem płatności i numerem faktury. Nie wpisuj na sztywno nazw encji, bo te integracje się zmieniają.
- Zmiana wartości tworzy rachunek „do potwierdzenia”. Ta sama faktura nie powstaje dwa razy: klucz to numer faktury, a gdy go brak, kwota z terminem.
- Encje w stanie `unavailable` lub `unknown` nie zmieniają danych. Po 3 dniach admin widzi informację, że źródło nie działa.
- Ręczne wpisanie rachunku zawsze działa, niezależnie od źródła.

W `docs/DEPLOY.md` wymień jako punkty startowe, z adnotacją „nieoficjalne, sprawdź aktualny stan”:
- `Fidziu/homeassistant-enea-ebok` (Enea eBOK, sesja z przeglądarki),
- `PanSzelescik/home-assistant-enea` (zużycie i szacowany rachunek, wymaga licznika zdalnego odczytu; to portal Enea Operator, nie eBOK),
- `pawelhulek/pgnig-sensor` (myORLEN: odczyt gazu, kwota i termin niezapłaconej faktury).

### e) `insurance`: ubezpieczenie domu

- Ubezpieczyciel, numer polisy, zakres, suma ubezpieczenia, składka, raty, okres ochrony, telefon do zgłoszenia szkody.
- Przypomnienie o końcu ochrony i o ratach. Historia polis.

### f) `inspections`: przeglądy domu

- Typ, data wykonania, wykonawca, numer protokołu, wynik, zalecenia, następny termin.
- Szablony: przewody kominowe co 12 miesięcy, instalacja gazowa co 12 miesięcy, instalacja elektryczna i piorunochronna co 60 miesięcy. Użytkownik może zmienić okres i dodać własne typy, np. serwis kotła.
- Następny termin liczy się od daty wykonania. Koniec miesiąca obsłuż poprawnie (31 stycznia + 1 miesiąc to ostatni dzień lutego).

### Pulpit

Składa się z kafelków dostarczanych przez moduły w manifeście. Na górze: najbliższe terminy i rzeczy zaległe.

## 8. Interfejs

- Najpierw telefon: nawigacja na dole, cele dotyku co najmniej 44 px. Tablet i komputer: nawigacja z boku i układ wielokolumnowy.
- Każdy moduł ma własną ikonę i kolor, te same w nawigacji i na kafelku pulpitu (etap 3b). Administracja i blokada są oddzielone od modułów.
- Jasny i ciemny motyw według systemu. Kolory, odstępy i rozmiary tylko przez zmienne CSS w jednym pliku.
- Każdy ekran ma stan ładowania, pusty i błędu. Błędy mówią po polsku, co zrobić.
- Obsługa klawiatury, widoczny fokus, etykiety pól, kontrast WCAG AA.
- Daty w bazie: `YYYY-MM-DD` dla terminów, UTC dla zdarzeń. Formatowanie przez `Intl`.

## 9. Sieć i uruchomienie

- Do etapu 8 aplikacja jest dostępna tylko w sieci lokalnej (ewentualnie przez VPN) i nie wolno wystawiać jej do internetu. Docelowo domownicy korzystają z niej spoza domu bez VPN, po zabezpieczeniach z etapu 8 (decyzja użytkownika, D19 w `docs/DECISIONS.md`).
- HTTPS jest konieczne także w domu: bez niego przeglądarka nie pozwoli na odcisk palca ani tryb offline. Potrzebna jest nazwa domenowa, bo WebAuthn nie działa na samym adresie IP.
- Zalecany wariant w `docs/DEPLOY.md`: własna domena wskazująca na lokalny adres serwera i certyfikat Let's Encrypt przez DNS-01, który nie wymaga otwierania portów. Wariant zapasowy: własny urząd certyfikacji zainstalowany na urządzeniach, z uwagą, że biometrię trzeba wtedy sprawdzić na każdym modelu telefonu.
- Domeny nie zmienia się bez konsekwencji: odciski palców są z nią związane i po zmianie trzeba je zarejestrować ponownie.
- Kontener działa bez uprawnień roota, dane w jednym wolumenie, punkt `/healthz` bez danych.
- Codzienna spójna kopia bazy, 14 ostatnich plików. Opisz i przetestuj odtwarzanie.

## 10. Etapy

Jeden etap to jedna sesja i jedna gałąź. Po etapie: `npm run check` przechodzi, `docs/PLAN.md` zaktualizowany, commit, krótkie podsumowanie i stop.

| Etap | Zakres | Gotowe, gdy |
|---|---|---|
| 0 | Szkielet, `CLAUDE.md`, dokumenty, skrypty kontrolne, baza z migracjami, pusta PWA, Docker | `npm run check` przechodzi, a celowe złamanie granicy modułu je przerywa |
| 1 | Użytkownicy, urządzenia, akceptacja admina, PIN, blokada, uprawnienia, komendy ratunkowe | Testy pokrywają odrzucone, wygasłe i odebrane urządzenie, blokadę PIN-u i każdy poziom uprawnień |
| 2 | WebAuthn, HTTPS, `DEPLOY.md` | Odcisk palca sprawdzony na prawdziwym telefonie przez użytkownika |
| 3 | `shopping` z trybem offline, potem `ADD_MODULE.md` na jego podstawie | Zmiany z dwóch urządzeń offline łączą się bez duplikatów |
| 3b | Wygląd: ikony i kolory modułów, kafelki na pulpicie, oddzielona administracja, wyraźna blokada (D26) | Na telefonie i komputerze każdy moduł ma ikonę i kafelek, a „Zablokuj” widać bez przewijania na każdym ekranie |
| 4 | Przypomnienia, `vehicles`, `insurance`, `inspections` | Test z podstawionym zegarem potwierdza terminy, brak powtórek i nadrabianie po przerwie |
| 5 | Połączenie z Home Assistant, `smarthome`, powiadomienia na telefon | Zerwane połączenie wraca samo, a encja spoza listy nie wychodzi z serwera |
| 6 | `budget` ze źródłem ręcznym i `ha-entity` | Ta sama faktura nie powstaje dwa razy |
| 7 | Pulpit, kopie zapasowe, przegląd bezpieczeństwa i dostępności | Odtworzenie z kopii sprawdzone na czystej instalacji |
| 8 | Dostęp z internetu bez VPN | Nieznane urządzenie spoza domu nie dosięga logowania, a zaakceptowany telefon działa przez sieć komórkową |
| 9 | Dodawanie zakupów głosem (D25), po etapie 5 | Nagranie „mleko, dwa chleby i masło” daje trzy pozycje do zatwierdzenia, a dźwięk nie opuszcza domu |

Zasady pracy:

- Na początku etapu podaj krótki plan i listę plików. Nie czekaj na akceptację, chyba że potrzebujesz nowej zależności lub decyzji trudnej do cofnięcia.
- Testy pisz dla logiki, uprawnień i dat. Zewnętrzne usługi zastępuj atrapą serwera, nie prawdziwym Home Assistant.
- Nie pisz, że coś działa, jeśli tego nie uruchomiłeś. Rzeczy do sprawdzenia na urządzeniu wypisz osobno.
- Nie wyprzedzaj etapów i nie dodawaj funkcji spoza specyfikacji. Pomysły zapisuj w `PLAN.md` w sekcji „Później”.

## 11. Poza zakresem pierwszej wersji

Sterowanie urządzeniami, płatności, skany dokumentów, wiele domów, aplikacje w sklepach, własne logowanie do portali dostawców.
