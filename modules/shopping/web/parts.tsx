// Pieces used by more than one screen of the shopping list.
import { useState } from 'preact/hooks';
import { Field, Select } from '../../../web/core/api.ts';
import { CATEGORIES, CATEGORY_NAMES, LIMITS, type Category, type Suggestion } from '../contract.ts';
import type { Engine, View } from './engine.ts';

// Polish plural: 1 zmiana, 2 zmiany, 5 zmian.
const plural = new Intl.PluralRules('pl');
export function count(n: number, one: string, few: string, many: string): string {
  const form = plural.select(n);
  return `${n} ${form === 'one' ? one : form === 'few' ? few : many}`;
}

export function StatusLine({ engine, view }: { engine: Engine; view: View }) {
  // With a connection the queue empties at once; showing it would only flicker.
  const waiting = view.waiting > 0 && (view.offline || !view.connected) ? `Do wysłania: ${count(view.waiting, 'zmiana', 'zmiany', 'zmian')}.` : '';
  return (
    <>
      <p class="hint shopping-status" role="status">
        {view.offline ? `Brak połączenia. Zmiany zapisują się na tym urządzeniu. ${waiting}` : waiting}
      </p>
      {view.problem && (
        <div class="notice" role="alert">
          <p>{view.problem}</p>
          {view.waiting > 0 && !view.offline && (
            <button
              type="button"
              class="button button-danger"
              onClick={() => {
                if (confirm('Usunąć zmiany, których nie udało się wysłać? Nie da się ich odzyskać.')) void engine.discardQueue();
              }}
            >
              Odrzuć niewysłane zmiany
            </button>
          )}
        </div>
      )}
    </>
  );
}

export type ItemValues = { name: string; quantity: string; category: Category };
const EMPTY: ItemValues = { name: '', quantity: '', category: 'other' };

type ItemFormProps = {
  initial?: ItemValues;
  suggestions: readonly Suggestion[];
  submitLabel: string;
  onSubmit: (values: ItemValues) => void;
  onCancel?: () => void;
};

export function ItemForm({ initial = EMPTY, suggestions, submitLabel, onSubmit, onCancel }: ItemFormProps) {
  const [values, setValues] = useState(initial);
  const setName = (name: string) => {
    const known = suggestions.find((s) => s.name.toLocaleLowerCase('pl') === name.trim().toLocaleLowerCase('pl'));
    setValues((v) => ({ ...v, name, category: known?.category ?? v.category }));
  };
  return (
    <form
      class="shopping-form"
      onSubmit={(e) => {
        e.preventDefault();
        const name = values.name.trim();
        if (!name) return;
        onSubmit({ ...values, name, quantity: values.quantity.trim() });
        setValues(initial);
        e.currentTarget.querySelector('input')?.focus(); // ready for the next product
      }}
    >
      <Field
        label="Produkt"
        value={values.name}
        onValue={setName}
        suggestions={suggestions.map((s) => s.name)}
        maxLength={LIMITS.itemName}
        autocomplete="off"
        required
      />
      <Field
        label="Ilość"
        value={values.quantity}
        onValue={(quantity) => setValues((v) => ({ ...v, quantity }))}
        maxLength={LIMITS.quantity}
        autocomplete="off"
      />
      <Select
        label="Kategoria"
        value={values.category}
        options={CATEGORIES}
        names={CATEGORY_NAMES}
        onValue={(category) => setValues((v) => ({ ...v, category }))}
      />
      <div class="actions">
        <button class="button">{submitLabel}</button>
        {onCancel && <button type="button" class="button button-plain" onClick={onCancel}>Anuluj</button>}
      </div>
    </form>
  );
}
