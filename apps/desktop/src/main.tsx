import '@lyricverse/styles/fonts';
import './index.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';

// Block the WebView's default context menu and browser shortcuts that make no sense here.
window.addEventListener('contextmenu', (e) => {
  if (!import.meta.env.DEV) e.preventDefault();
});

if (import.meta.env.DEV && new URLSearchParams(location.search).has('still')) document.documentElement.classList.add('lv-still');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
