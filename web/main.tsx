import { render } from 'preact';
import './core/theme.css';
import './core/base.css';
import './core/forms.css';
import { AuthGate } from './core/auth/gate.tsx';
import { App } from './core/app.tsx';
import { registerServiceWorker } from './core/sw-register.ts';

render(<AuthGate>{(session) => <App session={session} />}</AuthGate>, document.getElementById('app')!);
registerServiceWorker();
