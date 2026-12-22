// Setting a PIN and unlocking with it.
import { useEffect, useRef, useState } from 'preact/hooks';
import type { AuthState } from '../../../server/core/auth/contract.ts';
import { Field, FormError } from '../forms.tsx';
import { http } from '../http.ts';
import { useAction } from '../use-load.ts';

const PIN_LENGTH = 6;
const digits = (s: string) => s.replace(/\D/g, '').slice(0, PIN_LENGTH);

type PinFieldProps = { label: string; value: string; onValue: (v: string) => void; autocomplete: 'off' | 'new-password' };

function PinField({ label, value, onValue, autocomplete }: PinFieldProps) {
  return (
    <Field
      label={label}
      class="pin"
      type="password"
      inputMode="numeric"
      pattern="[0-9]{6}"
      title="6 cyfr"
      autocomplete={autocomplete}
      maxLength={PIN_LENGTH}
      required
      value={value}
      onValue={(v) => onValue(digits(v))}
    />
  );
}

type Props = { name: string; onState: (s: AuthState) => void; refresh: () => void };

export function UnlockForm({ name, onState, refresh, onForgot }: Props & { onForgot: () => void }) {
  const [pin, setPin] = useState('');
  const { busy, error, run } = useAction();
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => form.current?.querySelector('input')?.focus(), []);

  async function submit(value: string) {
    const ok = await run(async () => onState(await http.post('/api/auth/unlock', { pin: value })));
    if (ok) return;
    setPin('');
    refresh(); // the device may have just been blocked or revoked
  }
  return (
    <form
      ref={form}
      onSubmit={(e) => {
        e.preventDefault();
        void submit(pin);
      }}
    >
      <h1>Cześć, {name}</h1>
      <PinField
        label="PIN"
        autocomplete="off"
        value={pin}
        onValue={(v) => {
          setPin(v);
          if (v.length === PIN_LENGTH && v !== pin) void submit(v);
        }}
      />
      <FormError message={error} />
      <button class="button" disabled={busy}>{busy ? 'Sprawdzanie…' : 'Odblokuj'}</button>
      <button type="button" class="button button-plain" onClick={onForgot}>Nie pamiętam PIN-u</button>
    </form>
  );
}

export function SetPinForm({ name, onState, refresh }: Props) {
  const [pin, setPin] = useState('');
  const [repeat, setRepeat] = useState('');
  const { busy, error, run } = useAction();
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const ok = await run(async () => {
          if (pin !== repeat) throw new Error('PIN-y są różne. Wpisz ten sam PIN dwa razy.');
          onState(await http.post('/api/auth/pin', { pin }));
        });
        if (!ok && pin === repeat) refresh();
      }}
    >
      <h1>Ustaw PIN</h1>
      <p>{name}, wybierz 6 cyfr. Tym PIN-em odblokujesz aplikację na tym urządzeniu.</p>
      <PinField label="Nowy PIN" autocomplete="new-password" value={pin} onValue={setPin} />
      <PinField label="Powtórz PIN" autocomplete="new-password" value={repeat} onValue={setRepeat} />
      <FormError message={error} />
      <button class="button" disabled={busy}>{busy ? 'Zapisywanie…' : 'Zapisz PIN'}</button>
    </form>
  );
}
