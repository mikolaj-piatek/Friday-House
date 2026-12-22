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

export function Field({ label, hint, value, onValue, ...input }: FieldProps) {
  const id = useId();
  // Preact types <input> as a union per `type`, which a variable `type` cannot satisfy.
  const attributes = input as JSX.IntrinsicElements['input'];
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
      {hint && (
        <p class="hint" id={`${id}-hint`}>
          {hint}
        </p>
      )}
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
