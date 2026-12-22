// Types shared by the server and the web core. No imports allowed here.

export type Role = 'admin' | 'member';
export type Level = 'none' | 'read' | 'write';

export type PublicUser = { id: number; name: string; role: Role };

export type Stage =
  | 'setup' // empty database: create the first admin
  | 'login' // unknown device
  | 'pending' | 'expired' | 'rejected' | 'revoked'
  | 'set-pin' // approved, PIN may be set now
  | 'pin-locked' // no usable PIN: log in with the password again
  | 'locked' // approved, waiting for the PIN or passkey
  | 'ready';

export type AuthState = {
  stage: Stage;
  idleMinutes: number;
  user?: PublicUser;
  passkey?: boolean; // 'locked' and 'ready': fingerprint or face unlock is on
  code?: string;
  expiresAt?: string;
};

export type ModuleInfo = { id: string; name: string; icon: string; level: Level };

export type DeviceInfo = {
  id: number;
  name: string;
  userName: string;
  userRole: Role;
  code: string;
  requestedAt: string;
  lastSeenAt: string | null;
  current: boolean;
};
export type DeviceList = { pending: DeviceInfo[]; approved: DeviceInfo[] };

export type UserInfo = PublicUser & { login: string; permissions: Record<string, Level> };
export type UserList = { users: UserInfo[]; modules: { id: string; name: string; levels: Level[] }[] };

export type AuditEntry = { id: number; at: string; actor: string; action: string; detail: string };
export type Settings = { idleMinutes: number };
