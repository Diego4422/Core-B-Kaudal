import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles/app.css';

const root = document.getElementById('root');
if (!root) throw new Error('No se encontró la raíz de Kaudal.');
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
