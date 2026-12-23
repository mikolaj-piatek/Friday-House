// Fingerprint or face unlock of this device: the offer after setting a PIN and the settings screen.
import { useEffect } from 'preact/hooks';
import type { AuthState } from '../../../server/core/auth/contract.ts';
import { ErrorState, Loading, Screen } from '../components.tsx';
import { FormError } from '../forms.tsx';
import { useAction, useLoad } from '../use-load.ts';
import { addPasskey, removePasskey, usePasskeySupport } from './webauthn.ts';

export function PasskeyOffer({ onDone }: { onDone: () => void }) {
  const supported = usePasskeySupport();
  const { busy, error, run } = useAction();
  useEffect(() => {
    if (supported === false) onDone();
  }, [supported]);
  if (!supported) return <Loading />;
  return (
    <section>
      <h1>Odcisk palca lub twarz</h1>
      <p>PIN jest zapisany. Możesz też odblokowywać aplikację odciskiem palca lub twarzą. PIN zawsze będzie działał.</p>
      <FormError message={error} />
      <button
        type="button"
        class="button"
        disabled={busy}
        onClick={async () => {
          if (await run(addPasskey)) onDone();
        }}
      >
        {busy ? 'Włączanie…' : 'Włącz'}
      </button>
      <button type="button" class="button button-plain" disabled={busy} onClick={onDone}>Nie teraz</button>
    </section>
  );
}

function PasskeySettings({ enabled, reload }: { enabled: boolean; reload: () => Promise<void> }) {
  const supported = usePasskeySupport();
  const { busy, error, run } = useAction();
  const change = (action: () => Promise<AuthState>) => void run(async () => {
    await action();
    await reload();
  });
  if (supported === null) return <Loading />;
  return (
    <>
      <p>
        {enabled
          ? 'Włączone. Aplikację odblokujesz odciskiem palca, twarzą albo PIN-em.'
          : supported
            ? 'Wyłączone. Aplikację odblokujesz tylko PIN-em.'
            : 'Niedostępne. Ustaw odcisk palca lub twarz w systemie tego urządzenia i otwórz aplikację pod jej adresem HTTPS.'}
      </p>
      <FormError message={error} />
      <div class="actions">
        {!enabled && supported && (
          <button type="button" class="button" disabled={busy} onClick={() => change(addPasskey)}>
            {busy ? 'Włączanie…' : 'Włącz'}
          </button>
        )}
        {enabled && (
          <button type="button" class="button button-danger" disabled={busy} onClick={() => change(removePasskey)}>
            {busy ? 'Wyłączanie…' : 'Wyłącz'}
          </button>
        )}
      </div>
    </>
  );
}

export function DeviceScreen() {
  const { data, error, reload } = useLoad<AuthState>('/api/auth/state');
  return (
    <Screen title="To urządzenie">
      <h2>Odcisk palca lub twarz</h2>
      {error && <ErrorState message={error} onRetry={reload} />}
      {!error && !data && <Loading />}
      {!error && data && <PasskeySettings enabled={data.passkey === true} reload={reload} />}
    </Screen>
  );
}
