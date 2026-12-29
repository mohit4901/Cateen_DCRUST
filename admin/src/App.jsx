import React, { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from './context/AuthContext.jsx';
import { ToastProvider } from './context/ToastContext.jsx';
import { useAdminRealtime } from './hooks/useAdminRealtime.js';
import { registerServiceWorker } from './services/push.js';
import { AdminGuard, AdminLayout } from './layouts/AdminLayout.jsx';

import { AdminLoginPage } from './pages/AdminLoginPage.jsx';
import { AdminDashboardPage } from './pages/AdminDashboardPage.jsx';
import { AdminOrderDetailPage } from './pages/AdminOrderDetailPage.jsx';
import { QuickControlsPage } from './pages/QuickControlsPage.jsx';
import { AdminMenuPage } from './pages/AdminMenuPage.jsx';
import { AdminHistoryPage } from './pages/AdminHistoryPage.jsx';
import { AdminSettingsPage } from './pages/AdminSettingsPage.jsx';
import { IncomingOrderModal } from './components/IncomingOrderModal.jsx';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, refetchOnWindowFocus: true },
  },
});

function AdminRoutes() {
  const { connected, incomingOrder, clearIncomingOrder } = useAdminRealtime();

  useEffect(() => {
    registerServiceWorker().catch(() => {});
  }, []);

  return (
    <>
      <IncomingOrderModal order={incomingOrder} onClose={clearIncomingOrder} />
      <Routes>
      <Route path="/login" element={<AdminLoginPage />} />

      {/* Standalone ultra-lightweight phone Quick Controls screen */}
      <Route
        path="/quick-controls"
        element={
          <AdminGuard>
            <QuickControlsPage />
          </AdminGuard>
        }
      />

      {/* Main Admin Dashboard Routes */}
      <Route
        element={
          <AdminGuard>
            <AdminLayout liveConnected={connected} />
          </AdminGuard>
        }
      >
        <Route path="/" element={<AdminDashboardPage />} />
        <Route path="/orders/:id" element={<AdminOrderDetailPage />} />
        <Route path="/menu" element={<AdminMenuPage />} />
        <Route path="/history" element={<AdminHistoryPage />} />
        <Route path="/settings" element={<AdminSettingsPage />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <ToastProvider>
          <AuthProvider>
            <AdminRoutes />
          </AuthProvider>
        </ToastProvider>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
