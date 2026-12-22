// THE ONLY core frontend file that modules may import.
import type { ComponentType } from 'preact';
import type { Level } from '../../server/core/auth/contract.ts';

// What a module exports from modules/<id>/web/index.tsx as `webModule`.
export type WebModule = {
  id: string; // must equal the manifest id
  // Rendered for paths under /m/<id>/; `path` is the rest after that prefix.
  // `level` is for hiding controls only; the server checks every request.
  Screen: ComponentType<{ path: string; level: Level }>;
  // Optional dashboard tile, shown only to people with access to the module.
  Tile?: ComponentType;
};

export { http, moduleUrl, ApiError } from './http.ts';
export { navigate, usePath, Link } from './nav.tsx';
export { useLoad } from './use-load.ts';
export { Field, FormError } from './forms.tsx';
export { Loading, Empty, ErrorState, Screen } from './components.tsx';
