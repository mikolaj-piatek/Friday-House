// Password login and the one-time creation of the first admin.
import { useState } from 'preact/hooks';
import type { AuthState } from '../../../server/core/auth/contract.ts';
import { Field, FormError } from '../forms.tsx';
import { http } from '../http.ts';
import { useAction } from '../use-load.ts';

// A starting suggestion; the admin sees this name next to the request.
function guessDeviceName(): string {
  const ua = navigator.userAgent;
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/iPad/.test(ua)) return 'iPad';
  if (/Android/.test(ua)) return /Mobile/.test(ua) ? 'Telefon Android' : 'Tablet Android';
  if (/Windows/.test(ua)) return 'Komputer Windows';
  if (/Mac OS/.test(ua)) return 'Mac';
  if (/Linux/.test(ua)) return 'Komputer Linux';
  return 'Urządzenie';
}

type LoginProps = { note?: string; onState: (s: AuthState) => void; onBack?: () => void };

export function LoginForm({ note, onState, onBack }: LoginProps) {
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [deviceName, setDeviceName] = useState(guessDeviceName);
  const { busy, error, run } = useAction();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void run(async () => onState(await http.post('/api/auth/login', { login, password, deviceName })));
      }}
    >
      <h1>Logowanie</h1>
      {note && <p>{note}</p>}
      <Field label="Login" value={login} onValue={setLogin} autocomplete="username" autocapitalize="none" required />
      <Field label="Hasło" type="password" value={password} onValue={setPassword} autocomplete="current-password" required />
      <Field label="Nazwa urządzenia" hint="Tę nazwę zobaczy administrator." value={deviceName} onValue={setDeviceName} maxLength={60} required />
      <FormError message={error} />
      <button class="button" disabled={busy}>{busy ? 'Logowanie…' : 'Zaloguj się'}</button>
      {onBack && <button type="button" class="button button-plain" onClick={onBack}>Wróć do PIN-u</button>}
    </form>
  );
}

export function SetupForm({ onState }: { onState: (s: AuthState) => void }) {
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [deviceName, setDeviceName] = useState(guessDeviceName);
  const { busy, error, run } = useAction();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void run(async () => onState(await http.post('/api/auth/setup', { code, name, login, password, deviceName })));
      }}
    >
      <h1>Pierwsze uruchomienie</h1>
      <p>Utwórz konto administratora. Jednorazowy kod jest w logu serwera.</p>
      <Field label="Kod z logu serwera" value={code} onValue={setCode} autocomplete="off" autocapitalize="characters" required />
      <Field label="Imię" value={name} onValue={setName} autocomplete="given-name" maxLength={60} required />
      <Field label="Login" hint="Litery bez polskich znaków, cyfry, kropka, _ i -." value={login} onValue={setLogin} autocomplete="username" autocapitalize="none" required />
      <Field label="Hasło" hint="Co najmniej 10 znaków." type="password" value={password} onValue={setPassword} autocomplete="new-password" minLength={10} required />
      <Field label="Nazwa urządzenia" value={deviceName} onValue={setDeviceName} maxLength={60} required />
      <FormError message={error} />
      <button class="button" disabled={busy}>{busy ? 'Tworzenie…' : 'Utwórz konto'}</button>
    </form>
  );
}
