# Mapa modułów

Plik generowany przez `npm run map`. Nie edytuj ręcznie.

## Rdzeń

| Metoda | Trasa | Dostęp | Opis |
|---|---|---|---|
| GET | `/healthz` | publiczny | Stan serwera, bez danych |
| GET | `/api/auth/state` | publiczny | Etap logowania tego urządzenia; nie przedłuża sesji |
| POST | `/api/auth/setup` | publiczny | Pierwszy administrator, z jednorazowym kodem z logu |
| POST | `/api/auth/login` | publiczny | Login i hasło; nowe urządzenie czeka na akceptację |
| POST | `/api/auth/pin` | publiczny | Ustawienie PIN-u po akceptacji lub logowaniu hasłem |
| POST | `/api/auth/unlock` | publiczny | Odblokowanie PIN-em |
| POST | `/api/auth/lock` | publiczny | Blokada: kończy sesję na serwerze |
| POST | `/api/auth/touch` | zalogowany | Aktywność użytkownika; przedłuża sesję |
| GET | `/api/modules` | zalogowany | Moduły dostępne dla zalogowanej osoby |
| POST | `/api/auth/passkey/options` | zalogowany | Początek włączania odcisku palca lub twarzy |
| POST | `/api/auth/passkey` | zalogowany | Włączenie odcisku palca lub twarzy na tym urządzeniu |
| DELETE | `/api/auth/passkey` | zalogowany | Wyłączenie odcisku palca lub twarzy |
| POST | `/api/auth/unlock/passkey/options` | publiczny | Początek odblokowania odciskiem palca lub twarzą |
| POST | `/api/auth/unlock/passkey` | publiczny | Odblokowanie odciskiem palca lub twarzą |
| GET | `/api/admin/devices` | admin | Prośby o dostęp i zaakceptowane urządzenia |
| POST | `/api/admin/devices/:id/approve` | admin | Akceptacja urządzenia |
| POST | `/api/admin/devices/:id/reject` | admin | Odrzucenie prośby |
| POST | `/api/admin/devices/:id/revoke` | admin | Odebranie dostępu; sesja kończy się natychmiast |
| GET | `/api/admin/users` | admin | Domownicy z uprawnieniami i lista modułów |
| POST | `/api/admin/users` | admin | Dodanie domownika |
| PATCH | `/api/admin/users/:id` | admin | Zmiana imienia i roli |
| DELETE | `/api/admin/users/:id` | admin | Usunięcie domownika i jego urządzeń |
| POST | `/api/admin/users/:id/password` | admin | Nowe hasło domownika; kończy jego sesje |
| PUT | `/api/admin/users/:id/permissions/:module` | admin | Poziom dostępu domownika do modułu |
| GET | `/api/admin/settings` | admin | Ustawienia blokady |
| PUT | `/api/admin/settings` | admin | Zmiana czasu blokady |
| GET | `/api/admin/audit` | admin | Dziennik zdarzeń (200 ostatnich) |
| GET | `/api/live` | zalogowany | Sygnały o zmianach w modułach (SSE); nie przedłuża sesji |

Tabele: `core_migrations`, `core_audit`, `core_device`, `core_login_throttle`, `core_passkey`, `core_passkey_challenge`, `core_permission`, `core_session`, `core_settings`, `core_user`

## Moduły

### shopping: Zakupy

Folder: `modules/shopping/`. Poziomy: read, write.

| Metoda | Trasa | Poziom | Opis |
|---|---|---|---|
| GET | `/api/m/shopping/state` | read | Listy, pozycje i podpowiedzi |
| POST | `/api/m/shopping/sync` | write | Zmiany z kolejki urządzenia; zwraca aktualny stan |

Tabele: `shopping_history`, `shopping_item`, `shopping_list`, `shopping_op`

## Zdarzenia

Brak.
