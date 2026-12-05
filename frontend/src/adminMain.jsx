/* global __APP_ROUTE_BASE__ */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import AdminApp from './features/admin/AdminApp';

const routeBase = typeof __APP_ROUTE_BASE__ === 'string' ? __APP_ROUTE_BASE__ : '/manage';
const router = createBrowserRouter([{ path: '*', element: <AdminApp /> }], { basename: routeBase });
createRoot(document.getElementById('root')).render(
  <React.StrictMode><RouterProvider router={router} /></React.StrictMode>,
);
