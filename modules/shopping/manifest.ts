import type { ModuleManifest } from '../../server/core/api.ts';

export const manifest: ModuleManifest = {
  id: 'shopping',
  name: 'Zakupy',
  icon: 'cart',
  levels: ['read', 'write'],
  routes: [
    { method: 'GET', path: '/state', level: 'read', summary: 'Listy, pozycje i podpowiedzi' },
    { method: 'POST', path: '/sync', level: 'write', summary: 'Zmiany z kolejki urządzenia; zwraca aktualny stan' },
  ],
  events: { emits: [], listens: [] },
};
