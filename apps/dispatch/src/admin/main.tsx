import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { AdminApp } from '@agt/core/ui/admin/AdminApp';
import '../styles.css';
import '@agt/core/ui/admin/admin.css';
import './admin.css';
import { DASHBOARD } from './dashboard';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AdminApp definition={DASHBOARD} />
  </StrictMode>,
);
