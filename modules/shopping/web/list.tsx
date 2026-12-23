// One list: adding, ticking, editing and removing products.
import { useState } from 'preact/hooks';
import { CATEGORIES, CATEGORY_NAMES, type Item, type List, type State } from '../contract.ts';
import type { Engine } from './engine.ts';
import { ItemForm, type ItemValues } from './parts.tsx';

type RowProps = { item: Item; engine: Engine; canWrite: boolean; onEdit: () => void };

function Row({ item, engine, canWrite, onEdit }: RowProps) {
  return (
    <>
      <label class={item.done ? 'shopping-item shopping-done' : 'shopping-item'}>
        <input
          type="checkbox"
          checked={item.done}
          disabled={!canWrite}
          onChange={(e) => void engine.change({ type: 'item.done', itemId: item.id, done: e.currentTarget.checked })}
        />
        <span>
          <span class="shopping-name">{item.name}</span>
          {item.quantity && <span class="hint"> {item.quantity}</span>}
        </span>
      </label>
      {canWrite && (
        <button type="button" class="button button-plain" aria-label={`Zmień: ${item.name}`} onClick={onEdit}>
          Zmień
        </button>
      )}
    </>
  );
}

type Props = { list: List; state: State; engine: Engine; canWrite: boolean };

export function ListItems({ list, state, engine, canWrite }: Props) {
  const [editing, setEditing] = useState<string | null>(null);
  const items = state.items
    .filter((i) => i.listId === list.id)
    .sort((a, b) => a.name.localeCompare(b.name, 'pl'));
  const bought = items.filter((i) => i.done);
  const groups = [
    ...CATEGORIES.map((c) => ({ title: CATEGORY_NAMES[c] as string, items: items.filter((i) => !i.done && i.category === c) })),
    { title: 'Kupione', items: bought },
  ].filter((g) => g.items.length > 0);

  const save = (itemId: string, values: ItemValues) =>
    void engine.change({ type: 'item.save', itemId, listId: list.id, ...values });
  const remove = (gone: Item[]) => gone.forEach((i) => void engine.change({ type: 'item.remove', itemId: i.id }));

  return (
    <>
      {canWrite && (
        <ItemForm
          suggestions={state.suggestions}
          submitLabel="Dodaj"
          onSubmit={(values) => save(crypto.randomUUID(), values)}
        />
      )}
      {items.length === 0 && <p class="state">Lista jest pusta.{canWrite && ' Dodaj pierwszy produkt.'}</p>}
      {groups.map((g) => (
        <section key={g.title} class="shopping-group">
          <h2>{g.title}</h2>
          <ul>
            {g.items.map((item) => (
              <li key={item.id}>
                {editing === item.id && canWrite ? (
                  <div class="shopping-edit">
                    <ItemForm
                      initial={item}
                      suggestions={state.suggestions}
                      submitLabel="Zapisz"
                      onSubmit={({ name, quantity, category }) => {
                        save(item.id, { name, quantity, category });
                        setEditing(null);
                      }}
                      onCancel={() => setEditing(null)}
                    />
                    <button
                      type="button"
                      class="button button-danger"
                      onClick={() => {
                        remove([item]);
                        setEditing(null);
                      }}
                    >
                      Usuń z listy
                    </button>
                  </div>
                ) : (
                  <Row item={item} engine={engine} canWrite={canWrite} onEdit={() => setEditing(item.id)} />
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
      {canWrite && bought.length > 0 && (
        <button type="button" class="button button-danger" onClick={() => remove(bought)}>Usuń kupione</button>
      )}
    </>
  );
}
