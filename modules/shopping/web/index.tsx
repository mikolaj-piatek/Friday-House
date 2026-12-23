// Screens of the shopping list: all lists, one list, and the view without a connection.
import { useEffect, useState } from 'preact/hooks';
import { Empty, ErrorState, Field, Loading, navigate, Screen, type WebModule } from '../../../web/core/api.ts';
import { LIMITS, type List, type State } from '../contract.ts';
import { clearSaved, engineFor, start, useEngine } from './client.ts';
import type { Engine, View } from './engine.ts';
import { ListItems } from './list.tsx';
import { count, StatusLine } from './parts.tsx';
import { storage } from './storage.ts';
import './shopping.css';

function NameForm(props: { label: string; submit: string; initial?: string; onSubmit: (name: string) => void }) {
  const [name, setName] = useState(props.initial ?? '');
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim()) return;
        props.onSubmit(name.trim());
        setName(props.initial === undefined ? '' : name.trim());
      }}
    >
      <Field label={props.label} value={name} onValue={setName} maxLength={LIMITS.listName} autocomplete="off" required />
      <button class="button">{props.submit}</button>
    </form>
  );
}

type OpenList = (id: string) => void;

function Lists({ state, engine, canWrite, open }: { state: State; engine: Engine; canWrite: boolean; open: OpenList }) {
  return (
    <>
      {state.lists.length === 0 && (
        <Empty>
          <p>Nie ma jeszcze żadnej listy.{canWrite && ' Utwórz pierwszą.'}</p>
        </Empty>
      )}
      <ul class="cards">
        {state.lists.map((l) => {
          const left = state.items.filter((i) => i.listId === l.id && !i.done).length;
          return (
            <li key={l.id}>
              <button type="button" class="card shopping-open" onClick={() => open(l.id)}>
                <strong>{l.name}</strong>
                <span class="hint">{left === 0 ? 'Nic do kupienia' : `Do kupienia: ${count(left, 'produkt', 'produkty', 'produktów')}`}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {canWrite && (
        <NameForm
          label="Nowa lista"
          submit="Utwórz listę"
          onSubmit={(name) => void engine.change({ type: 'list.save', listId: crypto.randomUUID(), name })}
        />
      )}
    </>
  );
}

function ListSettings({ list, engine, onRemoved }: { list: List; engine: Engine; onRemoved: () => void }) {
  return (
    <details class="shopping-settings">
      <summary>Ustawienia listy</summary>
      <NameForm
        key={list.name}
        label="Nazwa listy"
        submit="Zapisz nazwę"
        initial={list.name}
        onSubmit={(name) => void engine.change({ type: 'list.save', listId: list.id, name })}
      />
      <button
        type="button"
        class="button button-danger"
        onClick={() => {
          if (!confirm(`Usunąć listę „${list.name}” ze wszystkimi produktami?`)) return;
          void engine.change({ type: 'list.remove', listId: list.id });
          onRemoved();
        }}
      >
        Usuń listę
      </button>
    </details>
  );
}

function OfflineSetting({ engine, view }: { engine: Engine; view: View }) {
  const [error, setError] = useState<string | null>(null);
  const change = async (on: boolean) => {
    setError(null);
    try {
      await engine.setKeepOffline(on);
    } catch {
      setError('Nie udało się zmienić ustawienia. Zwolnij miejsce na urządzeniu i spróbuj ponownie.');
    }
  };
  return (
    <section class="shopping-settings">
      <h2>Ustawienia</h2>
      <label class="shopping-item">
        <input type="checkbox" checked={view.keepOffline} onChange={(e) => void change(e.currentTarget.checked)} />
        <span>Pokazuj listy bez zasięgu, także bez PIN-u</span>
      </label>
      <p class="hint">
        Dotyczy tylko tego urządzenia. Gdy nie ma połączenia z domem, każdy, kto ma to urządzenie w ręku,
        zobaczy listy zakupów i może je zmieniać. Zmiany wyślą się po odblokowaniu.
      </p>
      {error && <p class="form-error" role="alert">{error}</p>}
    </section>
  );
}

type BodyProps = { engine: Engine; listId: string | null; open: (id: string | null) => void; locked?: boolean };

function Body({ engine, listId, open, locked = false }: BodyProps) {
  const view = useEngine(engine);
  const { state } = view;
  if (!state) {
    if (!view.offline && !view.problem) return <Screen title="Zakupy"><Loading /></Screen>;
    const message = view.problem ?? 'Brak połączenia z serwerem. Sprawdź sieć lub VPN i spróbuj ponownie.';
    return <Screen title="Zakupy"><ErrorState message={message} onRetry={() => void engine.sync()} /></Screen>;
  }
  const canWrite = view.level === 'write';
  const list = state.lists.find((l) => l.id === listId);
  const back = <button type="button" class="button button-plain" onClick={() => open(null)}>Wszystkie listy</button>;
  if (listId && !list) {
    return (
      <Screen title="Zakupy">
        <Empty><p>Tej listy już nie ma.</p>{back}</Empty>
      </Screen>
    );
  }
  return (
    <Screen title={list?.name ?? 'Zakupy'}>
      {list && back}
      <StatusLine engine={engine} view={view} />
      {list ? (
        <>
          <ListItems key={list.id} list={list} state={state} engine={engine} canWrite={canWrite} />
          {canWrite && <ListSettings list={list} engine={engine} onRemoved={() => open(null)} />}
        </>
      ) : (
        <>
          <Lists state={state} engine={engine} canWrite={canWrite} open={open} />
          {!locked && <OfflineSetting engine={engine} view={view} />}
        </>
      )}
    </Screen>
  );
}

function OfflineScreen() {
  const [engine, setEngine] = useState<Engine | null>(null);
  const [listId, setListId] = useState<string | null>(null);
  useEffect(() => {
    void storage.saved().then((s) => s && setEngine(engineFor(s.userId)));
  }, []);
  return engine ? <Body engine={engine} listId={listId} open={setListId} locked /> : <Loading />;
}

export const webModule: WebModule = {
  id: 'shopping',
  start: ({ user, level }) => start(user.id, level),
  Screen: ({ path, user }) => (
    <Body
      engine={engineFor(user.id)}
      listId={/^\/list\/([0-9a-f-]+)$/.exec(path)?.[1] ?? null}
      open={(id) => navigate(id ? `/m/shopping/list/${id}` : '/m/shopping')}
    />
  ),
  offline: {
    available: async () => (await storage.saved()) !== null,
    Screen: OfflineScreen,
    clear: clearSaved,
  },
};
