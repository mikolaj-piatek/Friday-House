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
