// Access requests, approved devices and the lock timeout.
import { useEffect, useState } from 'preact/hooks';
import type { DeviceInfo, DeviceList, Settings } from '../../../server/core/auth/contract.ts';
import { ErrorState, Loading } from '../components.tsx';
import { Field, FormError } from '../forms.tsx';
import { http } from '../http.ts';
import { useAction, useLoad } from '../use-load.ts';
import { formatDateTime } from './format.ts';

export function DevicesScreen() {
  const { data, error, reload } = useLoad<DeviceList>('/api/admin/devices');
  const action = useAction();
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <Loading />;

  const send = async (device: DeviceInfo, verb: 'approve' | 'reject' | 'revoke') => {
    await action.run(() => http.post(`/api/admin/devices/${device.id}/${verb}`));
    await reload();
  };
  const revoke = (d: DeviceInfo) => {
    const own = d.current ? ' To urządzenie, którego teraz używasz: stracisz dostęp.' : '';
    if (confirm(`Odebrać dostęp urządzeniu „${d.name}” (${d.userName})?${own}`)) void send(d, 'revoke');
  };

  return (
    <>
      <FormError message={action.error} />
      <h2>Prośby o dostęp</h2>
      {data.pending.length === 0 && <p>Nikt teraz nie czeka na akceptację.</p>}
      <ul class="cards">
        {data.pending.map((d) => (
          <li class="card" key={d.id}>
            <h3>{d.name}</h3>
            <p>
              {d.userName}
              {d.userRole === 'admin' && ' (administrator)'}, {formatDateTime(d.requestedAt)}
            </p>
            <p class="code">{d.code}</p>
            <p>Akceptuj tylko wtedy, gdy ten sam kod widać na tamtym urządzeniu.</p>
            <div class="actions">
              <button type="button" class="button" disabled={action.busy} onClick={() => void send(d, 'approve')}>Akceptuj</button>
              <button type="button" class="button button-danger" disabled={action.busy} onClick={() => void send(d, 'reject')}>Odrzuć</button>
            </div>
          </li>
        ))}
      </ul>
      <button type="button" class="button button-plain" onClick={() => void reload()}>Odśwież listę</button>

      <h2>Urządzenia z dostępem</h2>
      <ul class="cards">
        {data.approved.map((d) => (
          <li class="card" key={d.id}>
            <h3>{d.name}{d.current && ' (to urządzenie)'}</h3>
            <p>{d.userName}, ostatnio używane: {formatDateTime(d.lastSeenAt)}</p>
            <button type="button" class="button button-danger" disabled={action.busy} onClick={() => revoke(d)}>Odbierz dostęp</button>
          </li>
        ))}
      </ul>

      <h2>Blokada</h2>
      <LockSettings />
    </>
  );
}

function LockSettings() {
  const { data, error, reload } = useLoad<Settings>('/api/admin/settings');
  const [minutes, setMinutes] = useState('');
  const [saved, setSaved] = useState(false);
  const action = useAction();
  useEffect(() => {
    if (data) setMinutes(String(data.idleMinutes));
  }, [data]);
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <Loading />;
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setSaved(await action.run(() => http.put('/api/admin/settings', { idleMinutes: Number(minutes) })));
      }}
    >
      <Field
        label="Minuty bezczynności do blokady"
        hint="Od 1 do 60. Otwarte aplikacje zastosują zmianę po następnym odblokowaniu."
        type="number"
        min={1}
        max={60}
        required
        value={minutes}
        onValue={(v) => {
          setMinutes(v);
          setSaved(false);
        }}
      />
      <FormError message={action.error} />
      <button class="button" disabled={action.busy}>Zapisz</button>
      <p role="status">{saved && 'Zapisano.'}</p>
    </form>
  );
}
