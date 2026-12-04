import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from '@/app/App';
import { startAccount } from '@/features/account';
import '@fontsource-variable/instrument-sans';
import '@fontsource-variable/jetbrains-mono';
// Italics for slanted words in text; Caveat has none, so the browser slants it.
import '@fontsource-variable/instrument-sans/wght-italic.css';
import '@fontsource-variable/jetbrains-mono/wght-italic.css';
import '@fontsource-variable/caveat';
import './styles/index.css';

// Once installed from a real web address, the app opens with no connection. The worker
// only exists in a normal build served over HTTPS, and not in a build with the debug readout.
if (
  import.meta.env.PROD &&
  import.meta.env.VITE_DEBUG_HUD !== '1' &&
  'serviceWorker' in navigator &&
  window.isSecureContext
) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((err) => {
      console.error('Offline support could not be set up', err);
    });
  });
}

// Signed in last time: reconnect and carry on syncing.
startAccount();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
