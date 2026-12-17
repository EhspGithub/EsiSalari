import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {ErrorBoundary} from './components/ErrorBoundary.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary title="خطای غیرمنتظره در اجرای سامانه حقوق و دستمزد نسیم">
    <App />
  </ErrorBoundary>
);
