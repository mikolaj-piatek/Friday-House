import { render } from 'preact';
import './core/theme.css';
import './core/base.css';
import { App } from './core/app.tsx';
import { registerServiceWorker } from './core/sw-register.ts';

render(<App />, document.getElementById('app')!);
registerServiceWorker();
