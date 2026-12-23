// THE ONLY core frontend file that modules may import.
import type { ComponentType } from 'preact';
import type { Level, PublicUser } from '../../server/core/auth/contract.ts';

// What a module exports from modules/<id>/web/index.tsx as `webModule`.
export type WebModule = {
  id: string; // must equal the manifest id
  // Rendered for paths under /m/<id>/; `path` is the rest after that prefix.
  // `level` is for hiding controls only; the server checks every request.
  Screen: ComponentType<{ path: string; level: Level; user: PublicUser }>;
  // Optional dashboard tile, shown only to people with access to the module.
  Tile?: ComponentType;
  // Optional work done all the time the app is unlocked; returns a function that stops it.
  start?: (session: { user: PublicUser; level: Level }) => () => void;
  // Optional view without a connection and WITHOUT a PIN. Needs the user's explicit consent.
  offline?: {
    available(): Promise<boolean>; // consent given and data saved on this device
    Screen: ComponentType;
    clear(): Promise<void>; // called when this device is no longer signed in
  };
};

export { http, moduleUrl, ApiError } from './http.ts';
export { onLive } from './live.ts';
export { navigate, usePath, Link } from './nav.tsx';
export { useAction, useLoad } from './use-load.ts';
export { Field, FormError, Select } from './forms.tsx';
export { Loading, Empty, ErrorState, Screen } from './components.tsx';
