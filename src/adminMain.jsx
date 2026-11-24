/* global __APP_ROUTE_BASE__ */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import AdminApp from './features/admin/AdminApp';

const routeBase = typeof __APP_ROUTE_BASE__ === 'string' ? __APP_ROUTE_BASE__ : '/manage';
createRoot(document.getElementById('root')).render(
  <React.StrictMode><BrowserRouter basename={routeBase}><AdminApp /></BrowserRouter></React.StrictMode>,
);
