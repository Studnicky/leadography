/**
 * main.tsx — React 18 root entry point.
 *
 * Mounts <App /> into #root (index.html). StrictMode is on for dev-time
 * double-invoke detection.
 *
 * @module
 */

import './styles/index.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { App } from './App.js';

const container = document.getElementById('root');
if (container === null) {
  throw new Error('Root element #root not found in index.html');
}

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>
);
