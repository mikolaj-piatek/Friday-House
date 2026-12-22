# Nowy moduł: przepis

> Szkic z etapu 0. W etapie 3 ten plik zostanie przepisany na podstawie `modules/shopping/`,
> który stanie się wzorem do kopiowania.

## Struktura

```
modules/<id>/
  CLAUDE.md        cel, tabele, trasy, zdarzenia, pułapki; maks. 60 linii
  manifest.ts      export const manifest: ModuleManifest
  contract.ts      typy wspólne dla serwera i widoku; BEZ importów
  server.ts        export const serverModule: ServerModule (bez efektów ubocznych przy imporcie)
  migrations/      001_init.sql, 002_...; tabele z prefiksem `<id>_`
  web/index.tsx    export const webModule: WebModule
  test/            *.test.ts
```

`<id>`: małe litery i cyfry, zaczyna się od litery, nie `core`.

## Kroki

1. Utwórz folder i pliki jak wyżej.
2. W `manifest.ts` zadeklaruj `levels`, każdą trasę z `level` (`GET` → `read` lub `write`,
   pozostałe metody → `write`) i zdarzenia (`emits` z nazwą `<id>.<coś>`, `listens`).
3. W `server.ts` w `register(ctx)` dodaj handler do każdej zadeklarowanej trasy przez
   `ctx.route(method, path, handler)`. Serwer nie wystartuje, jeśli czegoś brakuje.
4. Dopisz jedną linię w `server/modules.ts`.
5. `npm run map`, uzupełnij `modules/<id>/CLAUDE.md`.
6. `npm run check`.

Importuj wyłącznie własne pliki, `server/core/api.ts` i `web/core/api.ts`.
