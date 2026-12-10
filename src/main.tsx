import React from 'react';
import ReactDOM from 'react-dom/client';
import * as Sentry from '@sentry/react';
import { initSentry } from './services/sentry';
import App from './App';
import './styles/theme.css';

initSentry();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <Sentry.ErrorBoundary
      fallback={
        <div className="min-h-dvh flex flex-col items-center justify-center bg-[#050506] text-[#f4f4f2] p-6 text-center font-mono">
          <p className="text-sm text-[#c82832] mb-2">FRACTURA INESPERADA EN EL NÚCLEO</p>
          <p className="text-xs text-[#9a9aa2] mb-4">Recarga la página para restaurar la sesión.</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-4 py-2 border border-[#f4f4f2] bg-[#111114] text-xs cursor-pointer"
          >
            REINICIAR
          </button>
        </div>
      }
    >
      <App />
    </Sentry.ErrorBoundary>
  </React.StrictMode>
);
