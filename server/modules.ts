// Module registry: adding a module = one line here.
import type { ServerModule } from './core/api.ts';

export const modules: ServerModule[] = [
  (await import('../modules/shopping/server.ts')).serverModule,
];
