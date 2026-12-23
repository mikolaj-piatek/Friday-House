// Rescue commands, run on the server next to the database file:
//   npm run admin -- approve-device <kod>
//   npm run admin -- reset-password <login>
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { AuthContext } from './core/auth/context.ts';
import { randomCode } from './core/auth/crypto.ts';
import { approveByCode } from './core/auth/devices.ts';
import { findByLogin, resetPassword } from './core/auth/users.ts';
import { loadConfig } from './core/config.ts';
import { openDb } from './core/db.ts';
import { migrate } from './core/migrations.ts';
import { HttpError } from './core/router.ts';

const ACTOR = 'serwer (komenda)';
const USAGE = `Użycie:
  npm run admin -- approve-device <kod>     akceptuje urządzenie czekające z tym kodem
  npm run admin -- reset-password <login>   ustawia i wypisuje nowe, losowe hasło`;

// Returns the text to print. Throws HttpError with a Polish message on failure.
export async function runCommand(ctx: AuthContext, args: readonly string[]): Promise<string> {
  const [command, value] = args;
  if (args.length !== 2 || !value) throw new HttpError(400, USAGE);
  if (command === 'approve-device') {
    const device = approveByCode(ctx, value, ACTOR);
    return `Zaakceptowano: ${device.name} (${device.user_name}). Ustaw PIN na tym urządzeniu w ciągu 15 minut.`;
  }
  if (command === 'reset-password') {
    const user = findByLogin(ctx, value.trim().toLowerCase());
    if (!user) throw new HttpError(404, 'Nie ma użytkownika o takim loginie. Sprawdź pisownię.');
    const password = randomCode(16);
    await resetPassword(ctx, user.id, password, ACTOR);
    return `Nowe hasło dla ${user.login}: ${password}\nZapisz je teraz, nie będzie pokazane ponownie.`;
  }
  throw new HttpError(400, USAGE);
}

if (import.meta.main) {
  const config = loadConfig();
  if (!existsSync(config.dbFile)) {
    console.error(`Nie ma bazy ${config.dbFile}. Ustaw FH_DATA_DIR na katalog danych serwera.`);
    process.exit(1);
  }
  const db = openDb(config.dbFile);
  try {
    migrate(db, 'core', fileURLToPath(new URL('./core/migrations/', import.meta.url)));
    console.log(await runCommand({ db, now: Date.now }, process.argv.slice(2)));
  } catch (err) {
    if (!(err instanceof HttpError)) throw err;
    console.error(err.message);
    process.exitCode = 1;
  } finally {
    db.close();
  }
}
