// App shell: navigation (bottom on phones, side on wide screens) and module screens.
import type { ModuleInfo } from '../../server/core/auth/contract.ts';
import { AdminScreen, isAdminPath } from './admin/index.tsx';
import { DeviceScreen } from './auth/device.tsx';
import type { Session } from './auth/gate.tsx';
import { usePath, Link } from './nav.tsx';
import { Screen, Empty, ErrorState, Loading } from './components.tsx';
import { webModules } from './modules.ts';
import { useLoad } from './use-load.ts';

function Dashboard({ modules }: { modules: ModuleInfo[] }) {
  const tiles = webModules.filter((w) => w.Tile && modules.some((m) => m.id === w.id));
  return (
    <Screen title="Pulpit">
      {tiles.length === 0 ? (
        <Empty>
          <p>
            {modules.length > 0
              ? 'Wybierz moduł z nawigacji.'
              : 'Nie masz jeszcze dostępu do żadnego modułu. Pojawi się tu, gdy administrator go udostępni.'}
          </p>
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

function Content({ path, modules, isAdmin }: { path: string; modules: ModuleInfo[]; isAdmin: boolean }) {
  if (path === '/') return <Dashboard modules={modules} />;
  if (path === '/device') return <DeviceScreen />;
  if (isAdmin && isAdminPath(path)) return <AdminScreen path={path} />;
  const m = /^\/m\/([a-z0-9]+)(\/.*)?$/.exec(path);
  const info = m ? modules.find((x) => x.id === m[1]) : undefined;
  const mod = info ? webModules.find((w) => w.id === info.id) : undefined;
  if (!m || !info || !mod) return <NotFound />;
  return <mod.Screen path={m[2] ?? '/'} level={info.level} />;
}

export function App({ session }: { session: Session }) {
  const path = usePath();
  const isAdmin = session.user.role === 'admin';
  const { data: modules, error, reload } = useLoad<ModuleInfo[]>('/api/modules');
  return (
    <div class="shell">
      <a class="skip-link" href="#main">
        Przejdź do treści
      </a>
      <nav class="shell-nav" aria-label="Główna nawigacja">
        <Link href="/" current={path === '/'}>
          Pulpit
        </Link>
        {modules?.map((m) => (
          <Link key={m.id} href={`/m/${m.id}`} current={path === `/m/${m.id}` || path.startsWith(`/m/${m.id}/`)}>
            {m.name}
          </Link>
        ))}
        {isAdmin && (
          <Link href="/admin" current={isAdminPath(path)}>
            Administracja
          </Link>
        )}
        <Link href="/device" current={path === '/device'}>
          Urządzenie
        </Link>
        <button type="button" onClick={session.lock}>
          Zablokuj
        </button>
      </nav>
      <main id="main" class="shell-main" tabIndex={-1}>
        {error && !modules && <ErrorState message={error} onRetry={reload} />}
        {!error && !modules && <Loading />}
        {modules && <Content path={path} modules={modules} isAdmin={isAdmin} />}
      </main>
    </div>
  );
}
