import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import '@fontsource-variable/instrument-sans';
import '@fontsource-variable/jetbrains-mono';
import '@fontsource-variable/caveat';
import './styles/tokens.css';
import './styles/app.css';
import './styles/library.css';
import './styles/tutorial.css';

// Once installed from a real web address, the app opens with no connection. The worker
// only exists in a normal build served over HTTPS; the single-file test page has none.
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

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
