// Household members: accounts, roles, passwords and module permissions.
import { useId, useState } from 'preact/hooks';
import type { Level, Role, UserInfo, UserList } from '../../../server/core/auth/contract.ts';
import { ErrorState, Loading } from '../components.tsx';
import { Field, FormError } from '../forms.tsx';
import { http } from '../http.ts';
import { useAction, useLoad } from '../use-load.ts';

const LEVEL_NAMES: Record<Level, string> = { none: 'Brak dostępu', read: 'Odczyt', write: 'Odczyt i zapis' };
const ROLE_NAMES: Record<Role, string> = { member: 'Domownik', admin: 'Administrator' };

type SelectProps<T extends string> = { label: string; value: T; options: readonly T[]; names: Record<T, string>; onValue: (v: T) => void; disabled?: boolean };

function Select<T extends string>({ label, value, options, names, onValue, disabled }: SelectProps<T>) {
  const id = useId();
  return (
    <div class="field">
      <label for={id}>{label}</label>
      <select id={id} value={value} disabled={disabled} onChange={(e) => onValue(e.currentTarget.value as T)}>
        {options.map((o) => <option key={o} value={o}>{names[o]}</option>)}
      </select>
    </div>
  );
}

export function UsersScreen() {
  const { data, error, reload } = useLoad<UserList>('/api/admin/users');
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <Loading />;
  return (
    <>
      <ul class="cards">
        {data.users.map((u) => <UserCard key={u.id} user={u} modules={data.modules} reload={reload} />)}
      </ul>
      <h2>Nowy domownik</h2>
      <NewUserForm reload={reload} />
    </>
  );
}

type CardProps = { user: UserInfo; modules: UserList['modules']; reload: () => Promise<void> };

function UserCard({ user, modules, reload }: CardProps) {
  const [name, setName] = useState(user.name);
  const [role, setRole] = useState<Role>(user.role);
  const [password, setPassword] = useState('');
  const [saved, setSaved] = useState('');
  const { busy, error, run } = useAction();
  const url = `/api/admin/users/${user.id}`;

  async function save(action: () => Promise<unknown>, message: string): Promise<boolean> {
    setSaved('');
    const ok = await run(action);
    if (ok) setSaved(message);
    await reload();
    return ok;
  }
  return (
    <li class="card">
      <h3>{user.name}</h3>
      <p class="hint">Login: {user.login}. {ROLE_NAMES[user.role]}.</p>
      {user.role === 'admin' && <p>Ma pełny dostęp do wszystkich modułów.</p>}
      {user.role === 'member' && modules.map((m) => (
        <Select
          key={m.id}
          label={m.name}
          value={user.permissions[m.id] ?? 'none'}
          options={m.levels}
          names={LEVEL_NAMES}
          disabled={busy}
          onValue={(level) => void save(() => http.put(`${url}/permissions/${m.id}`, { level }), 'Zapisano uprawnienia.')}
        />
      ))}
      <details>
        <summary>Zmień dane lub hasło</summary>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void save(() => http.patch(url, { name, role }), 'Zapisano dane.');
          }}
        >
          <Field label="Imię" value={name} onValue={setName} maxLength={60} required />
          <Select label="Rola" value={role} options={['member', 'admin']} names={ROLE_NAMES} onValue={setRole} />
          <button class="button" disabled={busy}>Zapisz dane</button>
        </form>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (await save(() => http.post(`${url}/password`, { password }), 'Ustawiono nowe hasło.')) setPassword('');
          }}
        >
          <Field label="Nowe hasło" hint="Co najmniej 10 znaków. Zakończy otwarte sesje tej osoby." type="password" autocomplete="new-password" minLength={10} value={password} onValue={setPassword} required />
          <button class="button" disabled={busy}>Ustaw hasło</button>
        </form>
        <button
          type="button"
          class="button button-danger"
          disabled={busy}
          onClick={() => {
            if (confirm(`Usunąć konto „${user.name}” i dostęp wszystkich urządzeń tej osoby? Tego nie da się cofnąć.`)) {
              void save(() => http.del(url), '');
            }
          }}
        >
          Usuń konto
        </button>
      </details>
      <FormError message={error} />
      <p role="status">{saved}</p>
    </li>
  );
}

function NewUserForm({ reload }: { reload: () => Promise<void> }) {
  const [name, setName] = useState('');
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<Role>('member');
  const { busy, error, run } = useAction();
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (!(await run(() => http.post('/api/admin/users', { name, login, password, role })))) return;
        setName('');
        setLogin('');
        setPassword('');
        setRole('member');
        await reload();
      }}
    >
      <Field label="Imię" value={name} onValue={setName} autocomplete="off" maxLength={60} required />
      <Field label="Login" hint="Litery bez polskich znaków, cyfry, kropka, _ i -." value={login} onValue={setLogin} autocomplete="off" autocapitalize="none" required />
      <Field label="Hasło" hint="Co najmniej 10 znaków." type="password" value={password} onValue={setPassword} autocomplete="new-password" minLength={10} required />
      <Select label="Rola" value={role} options={['member', 'admin']} names={ROLE_NAMES} onValue={setRole} />
      <FormError message={error} />
      <button class="button" disabled={busy}>Dodaj domownika</button>
    </form>
  );
}
