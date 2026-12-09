import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@lyricverse/styles/fonts';
import './index.css';
import App from './App';

const frame = new URLSearchParams(location.search).get('frame');
if (frame) {
  document.documentElement.classList.add('frame');
  document.documentElement.style.setProperty('--frame-w', `${Number(frame) || 412}px`);
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
