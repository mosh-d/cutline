import { createRoot } from 'react-dom/client';
import App from './App';
import { EditorProvider } from './lib/editor';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <EditorProvider>
    <App />
  </EditorProvider>
);

// Makes the editor installable as its own window and keeps its assets cached.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}
