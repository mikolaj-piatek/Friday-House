// Configuration comes only from environment variables. Never log secret values.
import path from 'node:path';

export type Config = {
  port: number;
  host: string;
  dataDir: string;
  dbFile: string;
  webDir: string;
  // Public origin, e.g. https://dom.example.pl. Writes from other origins are rejected.
  origin: string;
  timeZone: string;
};

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const dataDir = path.resolve(env.FH_DATA_DIR || './data');
  const port = Number(env.FH_PORT || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('FH_PORT must be a port number');
  }
  return {
    port,
    host: env.FH_HOST || '127.0.0.1',
    dataDir,
    dbFile: path.join(dataDir, 'friday-house.sqlite'),
    webDir: path.resolve(env.FH_WEB_DIR || './dist/web'),
    origin: (env.FH_ORIGIN || `http://localhost:${port}`).replace(/\/$/, ''),
    timeZone: 'Europe/Warsaw',
  };
}
