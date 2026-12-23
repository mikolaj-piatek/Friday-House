# Nowy moduł: przepis

Wzór: `modules/shopping/`. Skopiuj układ plików, ale **nie kolejkę offline** (`web/engine.ts`,
`web/storage.ts`, `web/client.ts`, trasa `/sync`): inne moduły nie zapisują danych na urządzeniu
i używają zwykłych tras `GET`, `POST`, `PATCH`, `DELETE`.

## Struktura

```
modules/<id>/
  CLAUDE.md        cel, pliki, tabele, trasy, zdarzenia, pułapki; maks. 60 linii
  manifest.ts      export const manifest: ModuleManifest
  contract.ts      typy i stałe wspólne dla serwera i widoku; BEZ importów
  server.ts        export const serverModule: ServerModule; tylko trasy
  store.ts         cały SQL modułu
  migrations/      001_init.sql, 002_...; tabele z prefiksem `<id>_`, `STRICT`
  web/index.tsx    export const webModule: WebModule; style w web/<id>.css
  test/            *.test.ts
```

`<id>`: małe litery i cyfry, zaczyna się od litery, nie `core`. Wolno importować tylko własne pliki,
`server/core/api.ts` i `web/core/api.ts`, a w `test/` także `server/core/test/api.ts`.

## Kroki

1. **`contract.ts`**: typy odpowiedzi i żądań, limity długości pól.
2. **`manifest.ts`**: `levels`, każda trasa z `level` (`GET` → `read` lub `write`, pozostałe metody →
   `write`), zdarzenia (`emits` z nazwą `<id>.<coś>`, `listens`).
3. **`migrations/001_init.sql`**: terminy jako `YYYY-MM-DD`, zdarzenia jako UTC ISO, kwoty w groszach.
4. **`server.ts`**: w `register(ctx)` dodaj handler do każdej zadeklarowanej trasy. Serwer nie wystartuje,
   jeśli czegoś brakuje.
5. **`server/modules.ts`**: jedna linia. Widok zostanie wykryty sam.
6. **`web/index.tsx`**: ekran ze stanami `Loading`, `Empty`, `ErrorState`.
7. **Testy**: logika, każdy poziom uprawnień, daty.
8. `npm run map`, `modules/<id>/CLAUDE.md`, `npm run check`.

## Serwer: co daje rdzeń

| Potrzeba | Użyj |
|---|---|
| Trasa | `ctx.route(method, path, handler)`; adres to `/api/m/<id><path>` |
| Kto pyta | `req.user` (zawsze ustawiony w trasach modułu); poziom sprawdził już rdzeń |
| Walidacja | `bodyObject`, `text`, `oneOf`; własne błędy: `new HttpError(400, 'Po polsku, co zrobić.')` |
| Baza | `ctx.db`: `run`, `get`, `all` z parametrami, `transaction` |
| Czas | `ctx.now()`, nigdy `Date.now()` (testy przesuwają zegar) |
| Odświeżenie u innych | `ctx.changed()` po zakończonej transakcji |
| Inny moduł | `ctx.events.emit` / `on`, zgodnie z manifestem |

## Widok: co daje rdzeń

| Potrzeba | Użyj |
|---|---|
| Dane | `useLoad(moduleUrl('<id>', '/items'))`, zapisy przez `http` i `useAction` |
| Zmiany na żywo | `onLive('<id>', onChange)` w `useEffect`; w środku `http.get(url, { background: true })` |
| Formularz | `Field`, `Select`, `FormError` |
| Podstrony | `path` w `Screen`, przejścia przez `navigate('/m/<id>/...')` lub `Link` |
| Ukrycie przycisków | `level === 'write'`; to tylko wygoda, serwer sprawdza każde żądanie |
| Kafelek na pulpit | `Tile` |

Wszystko, co dzieje się bez dotknięcia ekranu, musi mieć `background: true`, inaczej aplikacja
nigdy się nie zablokuje. `start` i `offline` w `WebModule` są dla zakupów.

## Testy

```ts
const w = await startWorld([serverModule]);   // prawdziwy serwer, baza tymczasowa
const ala = await w.admin();                  // zalogowany administrator
await w.ok(ala.call('GET', '/api/m/<id>/items'));
w.advance(60);                                // zegar o 60 minut do przodu
await w.close();
```

Osoba z ograniczonym dostępem: `w.addUser`, `w.approved`, potem `PUT /api/admin/users/<id>/permissions/<moduł>`
(przykład w `modules/shopping/test/routes.test.ts`).
