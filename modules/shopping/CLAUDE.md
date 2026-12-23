# Zakupy (`shopping`)

Wiele list zakupów, zmiany na żywo u innych, praca bez zasięgu. Moduł wzorcowy (`docs/ADD_MODULE.md`),
ale kolejkę offline ma tylko on: inne moduły nie zapisują danych na urządzeniu.

## Pliki

| Plik | Odpowiada za |
|---|---|
| `contract.ts` | typy, kategorie, limity; wspólne dla serwera i widoku |
| `server.ts` | trasy; `ops.ts` waliduje operacje, `store.ts` ma cały SQL i reguły łączenia |
| `web/engine.ts` | kolejka zmian, wysyłanie, zegar, kopia list; bez API przeglądarki |
| `web/storage.ts` | IndexedDB (`fh-shopping`: `ops`, `kept`) |
| `web/client.ts` | połączenie kolejki z HTTP, sygnałami na żywo i Preact |
| `web/index.tsx`, `list.tsx`, `parts.tsx` | ekrany; `shopping.css` style |
| `test/devices.ts` | urządzenie testowe: prawdziwa kolejka i wyłączana sieć |

## Trasy i tabele

- `GET /state` (`read`): wszystko, co widać. `POST /sync` (`write`): do 50 operacji, zwraca nowy stan
  i odrzucone operacje. Nie ma innych tras zapisu, także online.
- `shopping_list`, `shopping_item`, `shopping_op` (zastosowane operacje), `shopping_history` (podpowiedzi).
- Zdarzeń brak. Po zapisie `ctx.changed()` powiadamia otwarte aplikacje.

## Łączenie zmian (D22)

- Czasy są niezależne: `saved_at` (nazwa, ilość, kategoria, lista), `done_at`, `removed_at`. Późniejszy wygrywa.
- Usunięta pozycja wraca, gdy potem ją zmieniono albo odznaczono. Usunięta lista wraca, gdy potem
  zmieniono jej nazwę lub coś do niej dodano.
- Usuwanie tylko ustawia `removed_at`. Nie kasuj wierszy: spóźniona zmiana musi mieć z czym się porównać.

## Pułapki

- Nowy rodzaj zmiany trzeba dodać w `contract.ts` (`Change`), `ops.ts`, `store.ts` i `applyChanges` w `engine.ts`.
- W kolejkach telefonów mogą czekać stare operacje, więc serwer musi rozumieć także poprzedni format.
- Czas operacji nadaje tylko `engine.change` (zegar serwera, zawsze rosnąco), nigdy `Date.now()` wprost.
- Jedna zła operacja jest odrzucana, reszta przechodzi. Błąd 500 zatrzymałby kolejkę urządzenia.
- Żądania mają `background: true`, bo wysyłanie działa też bez użytkownika i nie może przedłużać sesji.
- Kopia list powstaje tylko po zgodzie (`setKeepOffline`). Ekran `offline` działa bez PIN-u: nie pokazuj tam
  niczego poza zakupami i niczego z niego nie wysyłaj.
