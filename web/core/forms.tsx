// Labelled form fields and form errors.
import type { JSX, TargetedInputEvent } from 'preact';
import { useId } from 'preact/hooks';

type FieldProps = {
  label: string;
  hint?: string;
  value: string;
  onValue: (value: string) => void;
  type?: 'text' | 'password' | 'number' | 'date';
  class?: string;
  suggestions?: readonly string[];
  title?: string;
  pattern?: string;
  required?: boolean;
  disabled?: boolean;
  min?: number | string;
  max?: number | string;
  minLength?: number;
  maxLength?: number;
  inputMode?: 'text' | 'numeric' | 'decimal';
  autocomplete?: 'off' | 'username' | 'current-password' | 'new-password' | 'given-name';
  autocapitalize?: 'none' | 'characters';
};

export function Field({ label, hint, value, onValue, suggestions, ...input }: FieldProps) {
  const id = useId();
  // Preact types <input> as a union per `type`, which a variable `type` cannot satisfy.
  const attributes = { ...input, list: suggestions && `${id}-list` } as JSX.IntrinsicElements['input'];
  return (
    <div class="field">
      <label for={id}>{label}</label>
      <input
        {...attributes}
        {...{
          id,
          value,
          'aria-describedby': hint ? `${id}-hint` : undefined,
          onInput: (e: TargetedInputEvent<HTMLInputElement>) => onValue(e.currentTarget.value),
        }}
      />
      {suggestions && (
        <datalist id={`${id}-list`}>
          {suggestions.map((s) => <option key={s} value={s} />)}
        </datalist>
      )}
      {hint && (
        <p class="hint" id={`${id}-hint`}>
          {hint}
        </p>
      )}
    </div>
  );
}

type SelectProps<T extends string> = {
  label: string;
  value: T;
  options: readonly T[];
  names: Record<T, string>;
  onValue: (v: T) => void;
  disabled?: boolean;
};

export function Select<T extends string>({ label, value, options, names, onValue, disabled }: SelectProps<T>) {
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

export function FormError({ message }: { message: string | null }) {
  return (
    <p class="form-error" role="alert">
      {message}
    </p>
  );
}
