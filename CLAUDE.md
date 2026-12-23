# Friday House

Prywatna aplikacja do zarządzania domem (PWA + serwer Node w domu). Interfejs po polsku,
strefa Europe/Warsaw, waluta PLN. Kod i nazwy w kodzie po angielsku, dokumentacja po polsku.

Priorytety: 1) bezpieczeństwo danych, 2) zmiana jednego modułu bez czytania reszty,
3) mało zależności, 4) wygoda na telefonie.

## Co czytać

Nie skanuj całego repo. Jeśli tabela nie wystarcza, użyj `docs/MAP.md`, a potem wyszukiwania
po konkretnej nazwie. Jeśli mimo to trzeba było czytać inny moduł, popraw dokumentację.

| Zadanie | Czytaj |
|---|---|
| Zmiana w module X | `modules/X/CLAUDE.md`, potem potrzebne pliki z `modules/X/` |
| Nowy moduł | `docs/ADD_MODULE.md` i `modules/shopping/` jako wzór |
| Moduł potrzebuje czegoś z rdzenia | `server/core/api.ts` lub `web/core/api.ts` |
| Logowanie, uprawnienia | `server/core/auth/CLAUDE.md` |
| Kto emituje zdarzenie, gdzie jest trasa | `docs/MAP.md` |
| Instalacja | `docs/DEPLOY.md` |
| Następny etap | `docs/PLAN.md` (pełna specyfikacja w `docs/SPEC.md` tylko przy planowaniu) |
| Dlaczego coś jest tak zrobione | `docs/DECISIONS.md` |

## Reguły architektury (pilnuje `npm run check`)

1. Moduł importuje tylko własne pliki, `server/core/api.ts` i `web/core/api.ts`. Nigdy inny moduł.
   Testy modułu dodatkowo `server/core/test/api.ts`.
2. Moduły rozmawiają przez zdarzenia (`events.emit`, `events.on`) albo usługi rdzenia.
   Zdarzenia i ich dane są opisane w manifeście nadawcy (nazwa zaczyna się od `<id>.`).
3. Tabele mają prefiks modułu (`vehicles_car`). Moduł nie czyta cudzych tabel. Rdzeń: `core_`.
4. Rdzeń nie zna nazw modułów. Nowy moduł = folder + jedna linia w `server/modules.ts`
   (widok modułu jest wykrywany automatycznie z `modules/<id>/web/index.tsx`).
5. Plik ma najwyżej 300 linii. Dłuższy dziel według odpowiedzialności.
6. Zmiana tras, tabel lub zdarzeń = aktualizacja `modules/X/CLAUDE.md` i `npm run map`
   w tym samym commicie.
7. Wydanej migracji nie edytujemy (serwer sprawdza sumę kontrolną). Dodajemy następną.

Limity: ten plik maks. 120 linii, każdy inny `CLAUDE.md` maks. 60 linii.

## Bezpieczeństwo (zawsze)

- SQL tylko z parametrami (`db.run(sql, ...params)`). Wejście walidowane na granicy tras.
- Każda trasa modułu ma poziom `read` lub `write` w manifeście; sprawdzanie na serwerze.
- Żadnego `innerHTML` / `dangerouslySetInnerHTML` z danymi. Bez zasobów z zewnętrznych serwerów.
- Sekrety tylko w zmiennych środowiskowych; nigdy w repo, logach ani odpowiedziach API.
- `node:sqlite` importuje wyłącznie `server/core/db.ts`.

## TypeScript

Node uruchamia `.ts` bez kompilacji (usuwanie typów), więc: bez `enum`, `namespace`
i parameter properties; importy z rozszerzeniem `.ts`/`.tsx`; `import type` dla typów.
JSX tylko w `web/` i `modules/*/web/`.

## Zależności

Produkcyjne: `preact`, `@simplewebauthn/server` (od etapu 2). Deweloperskie: `typescript`,
`vite`, `@types/node`. Każda inna wymaga zgody użytkownika (najpierw pokaż, ile kodu zajęłoby
rozwiązanie bez niej). Bez ORM, routera, biblioteki stanu, dat, CSS i komponentów.
Wersje przypięte dokładnie (`npm install --save-exact`).

## Komendy

| Komenda | Co robi |
|---|---|
| `npm run check` | typy + granice + aktualność `MAP.md` + testy; musi przechodzić przed commitem |
| `npm run map` | odświeża `docs/MAP.md` z manifestów |
| `npm run dev:server` / `npm run dev:web` | serwer na :3000 / Vite z proxy do serwera |
| `npm run admin -- <komenda>` | ratunek na serwerze: `approve-device <kod>`, `reset-password <login>` |
| `npm run build` / `npm start` | buduje PWA do `dist/web` / uruchamia serwer |

## Sposób pracy

- Jeden etap = jedna sesja i jedna gałąź. Na końcu: `npm run check`, aktualizacja `docs/PLAN.md`,
  commit, krótkie podsumowanie, stop.
- Na początku etapu krótki plan i lista plików.
- Testy (`node:test`) dla logiki, uprawnień i dat. Zewnętrzne usługi zastępuj atrapą serwera.
- Nie pisz, że coś działa, jeśli tego nie uruchomiłeś. Rzeczy do sprawdzenia na urządzeniu
  wypisz osobno.
- Nie wyprzedzaj etapów, nie dodawaj funkcji spoza specyfikacji. Pomysły do „Później” w `PLAN.md`.
- Gdy specyfikacja czegoś nie rozstrzyga: prostsze rozwiązanie + wpis w `docs/DECISIONS.md`.
  Pytaj tylko o decyzje trudne do cofnięcia.

## Konwencje danych i interfejsu

- Terminy w bazie jako `YYYY-MM-DD`, zdarzenia jako UTC ISO. Formatowanie przez `Intl`.
- Kwoty w groszach (liczby całkowite).
- Komunikaty błędów po polsku i mówią, co zrobić.
- Kolory, odstępy, rozmiary tylko przez zmienne z `web/core/theme.css`.
- Każdy ekran: stan ładowania, pusty i błędu (`Loading`, `Empty`, `ErrorState` z `web/core/api.ts`).
- Cele dotyku min. 44 px, widoczny fokus, etykiety pól, kontrast WCAG AA.
