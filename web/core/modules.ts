// Discovers module UIs automatically: every modules/<id>/web/index.tsx.
// The core never names a module; it only sees what this glob finds.
import type { WebModule } from './api.ts';

const found = import.meta.glob<{ webModule: WebModule }>('../../modules/*/web/index.tsx', { eager: true });

export const webModules: WebModule[] = Object.values(found).map((m) => m.webModule);
