import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import 'leaflet/dist/leaflet.css';
import './index.css';
import { AdminPage } from './pages/AdminPage';
import { PublicPage } from './pages/PublicPage';

const isAdmin = /\/admin\/?$/.test(window.location.pathname);

createRoot(document.getElementById('root')!).render(<StrictMode>{isAdmin ? <AdminPage /> : <PublicPage />}</StrictMode>);
