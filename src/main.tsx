import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/dm-sans';
import '@fontsource-variable/bricolage-grotesque';
import '@fontsource/instrument-serif/400-italic.css';
import './style.css';
import App from './app';

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
