import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/dm-sans';
import '@fontsource/archivo-narrow/latin-700.css';
import './style.css';
import App from './app';

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
