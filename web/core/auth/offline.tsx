// No connection, so nobody can unlock the app. Shows data that the user agreed to see
// without a PIN (WebModule.offline); with no such data, only the error.
import { useEffect, useState } from 'preact/hooks';
import type { WebModule } from '../api.ts';
import { ErrorState, Loading } from '../components.tsx';
import { webModules } from '../modules.ts';

export function clearOfflineData(): void {
  for (const m of webModules) m.offline?.clear().catch(() => {});
}

async function findAvailable(): Promise<WebModule[]> {
  const checks = await Promise.all(webModules.map((m) => m.offline?.available().catch(() => false)));
  return webModules.filter((_, i) => checks[i]);
}

export function OfflineGate({ message, onRetry }: { message: string; onRetry: () => Promise<void> }) {
  const [found, setFound] = useState<WebModule[] | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => void findAvailable().then(setFound), []);
  if (!found) return <Loading />;
  if (found.length === 0) return <ErrorState message={message} onRetry={() => void onRetry()} />;
  return (
    <main class="offline">
      <div class="notice">
        <p>Brak połączenia z serwerem. Widzisz dane zapisane na tym urządzeniu.</p>
        <button
          type="button"
          class="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await onRetry();
            setBusy(false);
          }}
        >
          {busy ? 'Łączenie…' : 'Połącz i odblokuj'}
        </button>
      </div>
      {found.map((m) => {
        const Offline = m.offline!.Screen;
        return <Offline key={m.id} />;
      })}
    </main>
  );
}
