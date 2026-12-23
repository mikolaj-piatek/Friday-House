import type { AuditEntry } from '../../../server/core/auth/contract.ts';
import { Empty, ErrorState, Loading } from '../components.tsx';
import { useLoad } from '../use-load.ts';
import { formatDateTime } from './format.ts';

export function AuditScreen() {
  const { data, error, reload } = useLoad<AuditEntry[]>('/api/admin/audit');
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <Loading />;
  if (data.length === 0) return <Empty><p>Dziennik jest pusty.</p></Empty>;
  return (
    <ul class="cards">
      {data.map((e) => (
        <li class="card" key={e.id}>
          <h3>{e.action}</h3>
          {e.detail && <p>{e.detail}</p>}
          <p class="hint">{e.actor}, {formatDateTime(e.at)}</p>
        </li>
      ))}
    </ul>
  );
}
