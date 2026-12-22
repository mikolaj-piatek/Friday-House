// Start-up only: load config, build the app with registered modules, listen.
import { loadConfig } from './core/config.ts';
import { createApp } from './core/app.ts';
import { log } from './core/log.ts';
import { modules } from './modules.ts';

const config = loadConfig();
const app = createApp(config, modules);

app.server.listen(config.port, config.host, () => {
  log.info('Friday House started', { host: config.host, port: config.port, modules: modules.length });
  // The only secret ever logged: useless once the first admin exists, new after every restart.
  if (app.setupCode) log.info('no users yet: open the app and enter this setup code', { setupCode: app.setupCode });
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    log.info('shutting down', { signal });
    app.close().then(() => process.exit(0));
  });
}
