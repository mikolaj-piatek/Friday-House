// App shell: navigation (bottom on phones, side on wide screens) and module screens.
import { usePath, Link } from './nav.tsx';
import { Screen, Empty } from './components.tsx';
import { webModules } from './modules.ts';

function Dashboard() {
  const tiles = webModules.filter((m) => m.Tile);
  return (
    <Screen title="Pulpit">
      {tiles.length === 0 ? (
        <Empty>
          <p>Nie ma jeszcze żadnych modułów. Pojawią się tu po ich dodaniu.</p>
        </Empty>
      ) : (
        <div class="grid">
          {tiles.map((m) => {
            const Tile = m.Tile!;
            return <Tile key={m.id} />;
          })}
        </div>
      )}
    </Screen>
  );
}

function NotFound() {
  return (
    <Screen title="Nie znaleziono">
      <Empty>
        <p>
          Ta strona nie istnieje. <Link href="/">Wróć na pulpit</Link>.
        </p>
      </Empty>
    </Screen>
  );
}

function Content({ path }: { path: string }) {
  if (path === '/') return <Dashboard />;
  const m = /^\/m\/([a-z0-9]+)(\/.*)?$/.exec(path);
  const mod = m ? webModules.find((w) => w.id === m[1]) : undefined;
  if (!m || !mod) return <NotFound />;
  return <mod.Screen path={m[2] ?? '/'} />;
}

export function App() {
  const path = usePath();
  return (
    <div class="shell">
      <a class="skip-link" href="#main">
        Przejdź do treści
      </a>
      <nav class="shell-nav" aria-label="Główna nawigacja">
        <Link href="/" current={path === '/'}>
          Pulpit
        </Link>
      </nav>
      <main id="main" class="shell-main" tabIndex={-1}>
        <Content path={path} />
      </main>
    </div>
  );
}
