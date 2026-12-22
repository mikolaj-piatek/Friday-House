// THE ONLY core frontend file that modules may import.
import type { ComponentType } from 'preact';

// What a module exports from modules/<id>/web/index.tsx as `webModule`.
export type WebModule = {
  id: string; // must equal the manifest id
  // Rendered for paths under /m/<id>/; `path` is the rest after that prefix.
  Screen: ComponentType<{ path: string }>;
  // Optional dashboard tile.
  Tile?: ComponentType;
};

export { http, moduleUrl, ApiError } from './http.ts';
export { navigate, usePath, Link } from './nav.tsx';
export { Loading, Empty, ErrorState, Screen } from './components.tsx';
