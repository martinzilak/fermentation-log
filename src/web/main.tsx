import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { openTapped } from '../base/web/tapped.ts';
import { App } from './App.tsx';
import { renewPush } from './lib/push.ts';
import { hydrate } from './lib/query.ts';
import { navigate } from './lib/router.ts';
import { startSync } from './lib/sync.ts';
import './fonts.ts';
import './styles.css';

startSync();
openTapped(navigate);
// Safari in a tab pinches the page all the same; on the Home Screen the page's own setting is enough.
document.addEventListener('gesturestart', (e) => e.preventDefault());
void renewPush().catch(() => undefined);
// The last data from earlier sessions first, but never wait long for it.
void Promise.race([hydrate(), new Promise((resolve) => setTimeout(resolve, 1000))]).finally(() =>
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  ),
);
