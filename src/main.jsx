import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/plus-jakarta-sans/400.css';
import '@fontsource/plus-jakarta-sans/600.css';
import '@fontsource/plus-jakarta-sans/700.css';
import '@fontsource/plus-jakarta-sans/800.css';
import './index.css';
import { lazy, Suspense } from 'react';
import MainApp from './App';

// VITE_ROLE=super builds the separate Super Admin app (devices, updates, feature switches).
const SuperApp = lazy(() => import('./super/SuperApp'));
const App = import.meta.env.VITE_ROLE === 'super' ? () => <Suspense fallback={null}><SuperApp /></Suspense> : MainApp;
import ErrorBoundary from './components/ErrorBoundary';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary><App /></ErrorBoundary>
  </StrictMode>,
);
