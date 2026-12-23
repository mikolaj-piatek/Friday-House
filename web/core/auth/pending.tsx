// Waiting for the admin's decision. Checks the state every few seconds.
import { useEffect, useState } from 'preact/hooks';
import type { AuthState } from '../../../server/core/auth/contract.ts';
import { FormError } from '../forms.tsx';
import { http } from '../http.ts';
import { errorText } from '../use-load.ts';

const POLL_MS = 3_000;
const time = new Intl.DateTimeFormat('pl-PL', { timeStyle: 'short', timeZone: 'Europe/Warsaw' });

export function PendingScreen({ state, onState }: { state: AuthState; onState: (s: AuthState) => void }) {
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const next = await http.get<AuthState>('/api/auth/state');
        if (stopped) return;
        setError(null);
        if (next.stage !== 'pending') return onState(next);
      } catch (err) {
        if (stopped) return;
        setError(errorText(err));
      }
      timer = setTimeout(poll, POLL_MS);
    };
    timer = setTimeout(poll, POLL_MS);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [onState]);
  return (
    <section>
      <h1>Czekamy na akceptację</h1>
      <p>Poproś administratora, aby otworzył „Administracja” i zaakceptował urządzenie z tym kodem:</p>
      <p class="code">{state.code}</p>
      {state.expiresAt && <p>Prośba jest ważna do {time.format(new Date(state.expiresAt))}. Ten ekran odświeży się sam.</p>}
      <FormError message={error} />
    </section>
  );
}
