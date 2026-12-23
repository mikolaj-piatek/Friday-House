// Shows the app only with an open session; otherwise the right sign-in screen.
import type { ComponentChildren } from 'preact';
import { useCallback, useEffect, useState } from 'preact/hooks';
import type { AuthState, PublicUser } from '../../../server/core/auth/contract.ts';
import { Loading } from '../components.tsx';
import { http, setUnauthorizedHandler } from '../http.ts';
import { errorText } from '../use-load.ts';
import { PasskeyOffer } from './device.tsx';
import { useIdleLock } from './idle.ts';
import { LoginForm, SetupForm } from './login.tsx';
import { clearOfflineData, OfflineGate } from './offline.tsx';
import { PendingScreen } from './pending.tsx';
import { SetPinForm, UnlockForm } from './pin.tsx';

export type Session = { user: PublicUser; lock: () => void };

// Short, because the saved offline data waits for this answer.
const LOCK_TIMEOUT_MS = 4_000;
const NO_ACCESS: readonly AuthState['stage'][] = ['setup', 'login', 'pending', 'expired', 'rejected', 'revoked'];

export function AuthGate({ children }: { children: (session: Session) => ComponentChildren }) {
  const [state, setState] = useState<AuthState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [offer, setOffer] = useState(false); // fingerprint offer, right after setting a PIN

  const load = useCallback(async (request: () => Promise<AuthState>) => {
    try {
      setState(await request());
      setError(null);
    } catch (err) {
      setError(errorText(err));
    }
  }, []);

  const refresh = useCallback(() => void load(() => http.get('/api/auth/state')), [load]);
  // Hides the data first, then ends the session on the server.
  const lock = useCallback(() => {
    setState(null);
    setOffer(false);
    return load(() => http.post('/api/auth/lock', {}, { timeoutMs: LOCK_TIMEOUT_MS }));
  }, [load]);

  useEffect(() => {
    void lock(); // opening the app always starts locked
    setUnauthorizedHandler(refresh);
    const restored = (e: PageTransitionEvent) => {
      if (e.persisted) void lock();
    };
    window.addEventListener('pageshow', restored);
    return () => window.removeEventListener('pageshow', restored);
  }, [lock, refresh]);

  // A device that lost its access must not keep showing saved data.
  const stage = state?.stage;
  useEffect(() => {
    if (stage && NO_ACCESS.includes(stage)) clearOfflineData();
  }, [stage]);

  const onPinSet = (next: AuthState) => {
    setOffer(next.stage === 'ready' && !next.passkey);
    setState(next);
  };

  if (!state) return error ? <OfflineGate message={error} onRetry={lock} /> : <Loading />;
  if (state.stage === 'ready' && state.user) {
    return (
      <Unlocked idleMinutes={state.idleMinutes} onIdle={lock}>
        {offer ? (
          <main class="auth">
            <PasskeyOffer onDone={() => setOffer(false)} />
          </main>
        ) : (
          children({ user: state.user, lock })
        )}
      </Unlocked>
    );
  }
  return (
    <main class="auth">
      <SignIn state={state} onState={setState} onPinSet={onPinSet} refresh={refresh} />
    </main>
  );
}

function Unlocked(props: { idleMinutes: number; onIdle: () => void; children: ComponentChildren }) {
  useIdleLock(props.idleMinutes, props.onIdle);
  return <>{props.children}</>;
}

const LOGIN_NOTES: Partial<Record<AuthState['stage'], string>> = {
  expired: 'Prośba wygasła po 15 minutach. Zaloguj się jeszcze raz i poproś administratora o akceptację.',
  rejected: 'Administrator odrzucił prośbę tego urządzenia. Jeśli to pomyłka, zaloguj się jeszcze raz.',
  revoked: 'Dostęp tego urządzenia został odebrany. Aby go odzyskać, zaloguj się i poproś o akceptację.',
  'pin-locked': 'Aby odblokować to urządzenie, zaloguj się hasłem i ustaw nowy PIN.',
};

type SignInProps = { state: AuthState; onState: (s: AuthState) => void; onPinSet: (s: AuthState) => void; refresh: () => void };

function SignIn({ state, onState, onPinSet, refresh }: SignInProps) {
  const [usePassword, setUsePassword] = useState(false);
  // Forget the choice once the stage changes (e.g. after a successful login).
  useEffect(() => setUsePassword(false), [state.stage]);

  if (state.stage === 'setup') return <SetupForm onState={onState} />;
  if (state.stage === 'pending') return <PendingScreen state={state} onState={onState} />;
  if (state.stage === 'set-pin') return <SetPinForm name={state.user?.name ?? ''} onState={onPinSet} refresh={refresh} />;
  if (state.stage === 'locked' && !usePassword) {
    return (
      <UnlockForm
        name={state.user?.name ?? ''}
        passkey={state.passkey === true}
        onState={onState}
        refresh={refresh}
        onForgot={() => setUsePassword(true)}
      />
    );
  }
  const back = state.stage === 'locked' ? () => setUsePassword(false) : undefined;
  return <LoginForm note={LOGIN_NOTES[state.stage]} onState={onState} onBack={back} />;
}
