import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { renewPush } from './lib/push.ts';
import { hydrate } from './lib/query.ts';
import { startSync } from './lib/sync.ts';
import { openTapped } from './lib/tapped.ts';
import './fonts.ts';
import './styles.css';

startSync();
openTapped();
void renewPush().catch(() => undefined);
// The last data from earlier sessions first, but never wait long for it.
void Promise.race([hydrate(), new Promise((resolve) => setTimeout(resolve, 1000))]).finally(() =>
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  ),
);
