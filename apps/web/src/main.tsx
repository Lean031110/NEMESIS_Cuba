import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { NotificationProvider } from './notifications';

const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('No se encontró el elemento #root para montar la aplicación.');
}

createRoot(rootElement).render(
  <StrictMode>
    <NotificationProvider>
      <App />
    </NotificationProvider>
  </StrictMode>,
);
