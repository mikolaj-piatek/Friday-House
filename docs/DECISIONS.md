# Decyzje

Każda decyzja: 3-5 linii. Najnowsze na dole.

## D1. Trasy modułów pod `/api/m/<id>/...`
Manifest deklaruje ścieżki względne (`/items`), rdzeń montuje je pod `/api/m/<id>`.
Dzięki temu moduły nie kolidują ze sobą ani z trasami rdzenia (`/api/auth/...` itp.),
a rdzeń wie, którego modułu dotyczy żądanie, bez znajomości jego nazwy.

## D2. Trasa zmieniająca dane wymaga poziomu `write`
Serwer nie startuje, jeśli trasa inna niż `GET` ma poziom `read`. To prosta reguła,
która zapobiega przypadkowemu daniu prawa zapisu osobie z prawem odczytu.

## D3. Suma kontrolna migracji
Tabela `core_migrations` przechowuje SHA-256 każdej zastosowanej migracji. Zmieniona
wydana migracja zatrzymuje start serwera. Reguła 7 jest więc egzekwowana, a nie tylko opisana.

## D4. Rejestracja modułów: jedna linia po stronie serwera, frontend sam wykrywa
`server/modules.ts` ma jedną linię na moduł (dynamiczny import). Widoki są znajdowane przez
`import.meta.glob('modules/*/web/index.tsx')` w Vite, więc nie potrzeba drugiej rejestracji.
Widok modułu nie importuje manifestu; nazwy i ikony dostanie z API (etap 1), filtrowane uprawnieniami.

## D5. Caddy jako reverse proxy
Mały, sam odnawia certyfikaty, prosta konfiguracja. Na etap 0 `tls internal` (lokalny CA Caddy);
docelowy wariant DNS-01 z Let's Encrypt dochodzi w etapie 2. Aplikacja nasłuchuje tylko w sieci
Dockera, port wystawia wyłącznie Caddy.

## D6. Rozdzielne konfiguracje TypeScript dla serwera i przeglądarki
`tsconfig.json` (Node, bez DOM) i `web/tsconfig.json` (DOM, JSX Preact, bez typów Node).
Kod serwera nie może przypadkiem użyć API przeglądarki i odwrotnie. `contract.ts` modułu
musi być bez importów, bo sprawdzają go obie konfiguracje.

## D7. Skrypt granic: heurystyka tabel
Reguła 3 jest sprawdzana tekstowo: obiekty tworzone w migracjach modułu muszą mieć jego prefiks,
a w kodzie modułu (słowa kluczowe SQL WIELKIMI literami) i migracjach nie może pojawić się tabela
z prefiksem `core_` ani innego modułu. Pełny parser SQL byłby przesadą.

## D8. Testy w `node --test` z wzorcami ścieżek
`npm test` uruchamia `server/**/*.test.ts`, `modules/**/*.test.ts`, `scripts/**/*.test.ts`.
Testy rdzenia w `server/core/test/`, modułu w `modules/<id>/test/`.

## D9. Bez `no-new-privileges` w compose
Docker instalowany ze snapa (AppArmor) blokuje wtedy start kontenera (`exec ... operation not permitted`).
Ochronę dają: użytkownik `node` zamiast roota, `cap_drop: ALL` i `read_only`. Przy Dockerze z oficjalnego
repozytorium apt opcję można przywrócić w `docker-compose.yml`.

## D10. Hasło na znanym urządzeniu wystarcza po blokadzie PIN-u
„Ponowne pełne logowanie” po 5 błędnych PIN-ach to login i hasło na tym samym, zaakceptowanym
urządzeniu, a potem nowy PIN. Bez ponownej akceptacji, bo jedyny admin zamknąłby się na zewnątrz.
Ta sama droga służy do zmiany zapomnianego PIN-u. Okno na ustawienie PIN-u trwa 15 minut.

## D11. Każde wczytanie aplikacji zaczyna się od blokady
Przeglądarka nie odróżnia pewnie ponownego otwarcia od odświeżenia strony, więc oba kończą sesję
na serwerze i wymagają PIN-u. Urządzenie ma najwyżej jedną sesję.

## D12. Próby liczone przed sprawdzeniem hasła lub PIN-u
`scrypt` działa asynchronicznie, więc równoległe próby mogłyby ominąć limit. Licznik rośnie przed
sprawdzeniem i zeruje się po sukcesie. Opóźnienie hasła: od 3. błędu 5 s, potem podwajane do 15 min,
osobno dla każdego loginu (także nieistniejącego, żeby nie zdradzać, które loginy istnieją).
Skutek uboczny: ktoś w sieci domowej może celowo opóźnić czyjeś logowanie hasłem; PIN działa dalej.

## D13. Kod pierwszego admina w logu
Wyjątek od zasady „bez sekretów w logach”, wprost ze specyfikacji. Kod jest trzymany tylko w pamięci,
zmienia się po restarcie i jest bezużyteczny, gdy istnieje administrator.

## D14. Typy wspólne serwera i rdzenia frontendu w `server/core/auth/contract.ts`
Tak jak `contract.ts` w module: same typy, bez importów, frontend używa ich przez `import type`.

## D15. Dziennik bez odblokowań PIN-em
Odblokowanie następuje wiele razy dziennie i zasłoniłoby ważne wpisy. Dziennik ma logowania hasłem,
błędne hasła, blokady PIN-u, decyzje o urządzeniach oraz zmiany kont i uprawnień. Ostatnie użycie
urządzenia widać na liście urządzeń. Próby z nieistniejącym loginem trafiają tylko do logu serwera.

## D16. Odcisk palca jest związany z urządzeniem i nie zastępuje PIN-u
Jeden klucz WebAuthn na urządzenie, ważny tylko z jego tajnym tokenem, więc kopia klucza z chmury
(np. pęk kluczy iCloud) nie wystarcza gdzie indziej. 5 błędnych PIN-ów blokuje też odcisk. Włączenie
wymaga otwartej sesji, bez ponownego PIN-u. Identyfikator użytkownika w kluczu jest losowy: stały
pozwoliłby drugiemu urządzeniu tej samej osoby nadpisać klucz pierwszego w synchronizowanym pęku.

## D17. Przeglądarkowa część WebAuthn bez biblioteki
`@simplewebauthn/browser` nie jest na liście zależności. Zamiana base64url i dwa wywołania
`navigator.credentials` to jeden plik (`web/core/auth/webauthn.ts`). Okno systemowe otwiera się dopiero
po dotknięciu przycisku, bo Safari wymaga gestu, a okno po każdej blokadzie byłoby uciążliwe.

## D18. Własny obraz Caddy z wtyczką Cloudflare
DNS-01 wymaga wtyczki dostawcy, której oficjalny obraz nie ma. Wersje Caddy i wtyczki są przypięte
w `deploy/caddy/Dockerfile`. `FH_TLS` wybiera plik `tls-<nazwa>.caddy`, więc inny dostawca to jeden
nowy plik i jedna zmieniona linia. Token DNS dostaje tylko kontener `proxy`, nie aplikacja.

## D19. Docelowo dostęp z internetu bez VPN, ale dopiero w etapie 8
Decyzja użytkownika, zmienia pierwotną specyfikację. Do etapu 8 obowiązuje sieć lokalna lub VPN.
Proponowana zasada: z internetu działają tylko urządzenia zaakceptowane wcześniej, a nowe dodaje się
w domu. Domena zostaje ta sama, więc PIN-y i odciski palców przetrwają zmianę. Drogę wejścia
(przekierowanie portu 443 albo tunel) wybieramy w etapie 8, bo zależy od łącza.

## D20. W trakcie budowy testujemy tylko lokalnie
Bez domeny, serwera i certyfikatu. Przeglądarki traktują `http://localhost` jak bezpieczny adres, więc
działają tam ciasteczka `Secure`, WebAuthn i service worker. Telefon z Androidem dostaje `localhost`
przez USB (`adb reverse`). iPhone i certyfikat czekają na wdrożenie; nie blokują kolejnych etapów.

## D21. Jeden strumień SSE z samymi sygnałami
`GET /api/live` mówi tylko „moduł X się zmienił”, a przeglądarka pobiera dane zwykłą trasą modułu, więc
uprawnienia sprawdza jedno miejsce. Sesja i uprawnienia są sprawdzane przed każdym sygnałem i co 15 s.
Strumień i żądania z nagłówkiem `X-Background` nie przedłużają sesji.

## D22. Zakupy: ostatnia zmiana wygrywa osobno dla treści, odhaczenia i usunięcia
„Ostatnia zmiana pozycji” ze specyfikacji liczona dla całej pozycji gubiłaby odhaczenie, gdy ktoś inny
poprawił ilość. Trzy czasy w wierszu dają wynik niezależny od kolejności wysyłania. Czas nadaje urządzenie
według zegara serwera, a przyszły czas jest obcinany. Dwie osoby dodające „Mleko” dadzą dwie pozycje:
bez duplikatów oznacza, że powtórzona operacja nic nie zmienia (UUID z przeglądarki).

## D23. Co zostaje na urządzeniu bez zasięgu
Kolejka niewysłanych zmian zawsze (inaczej by zginęły), ale bez PIN-u nie jest pokazywana. Kopia list tylko
za zgodą, na jednym urządzeniu; widać ją i można ją zmieniać dopiero, gdy serwer nie odpowiada. Znika po
wyłączeniu, odebraniu dostępu (przy pierwszym połączeniu) i zalogowaniu innej osoby. Wysyłka wymaga odblokowania.

## D24. Testy modułów na prawdziwym serwerze
Testy w `modules/<id>/test/` mogą importować `server/core/test/api.ts` (`startWorld`). Dzięki temu sprawdzają
prawdziwe trasy, uprawnienia i zegar, bez atrap rdzenia i bez dostępu do reszty jego plików.

## D25. Głos w zakupach rozpoznaje Home Assistant (propozycja do etapu 9)
Prośba użytkownika, rozszerza specyfikację. Rozpoznawanie wbudowane w Chrome zwykle wysyła dźwięk do Google
i działa różnie na iPhonie, a własny model w aplikacji to duża zależność. Home Assistant potrafi rozpoznawać
mowę lokalnie, a połączenie z nim i tak powstaje w etapie 5. Ostateczny wybór po próbie jakości i szybkości na jego sprzęcie.

## D26. Wygląd jako osobny etap 3b, przed kolejnymi modułami
Prośba użytkownika. Etap 4 dodaje trzy moduły, więc ikony, kolory i kafelki robimy wcześniej, żeby ich potem nie
przerabiać. „Zablokuj” zostaje blokadą: kończy sesję, a wraca się PIN-em. Pełne wylogowanie (urządzenie znów
potrzebuje hasła i akceptacji) nie istnieje; dodamy je tylko, jeśli użytkownik o to poprosi.
