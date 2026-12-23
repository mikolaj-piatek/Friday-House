// Administration area (/admin/...). Shown to admins only; the server checks every call.
import { Screen } from '../components.tsx';
import { Link } from '../nav.tsx';
import { AuditScreen } from './audit.tsx';
import { DevicesScreen } from './devices.tsx';
import { UsersScreen } from './users.tsx';

const TABS = [
  { path: '/admin', label: 'Urządzenia', View: DevicesScreen },
  { path: '/admin/users', label: 'Domownicy', View: UsersScreen },
  { path: '/admin/log', label: 'Dziennik', View: AuditScreen },
];

export function isAdminPath(path: string): boolean {
  return TABS.some((t) => t.path === path);
}

export function AdminScreen({ path }: { path: string }) {
  const tab = TABS.find((t) => t.path === path) ?? TABS[0]!;
  return (
    <Screen title="Administracja">
      <nav class="tabs" aria-label="Administracja">
        {TABS.map((t) => (
          <Link key={t.path} href={t.path} current={t === tab}>
            {t.label}
          </Link>
        ))}
      </nav>
      <tab.View />
    </Screen>
  );
}
