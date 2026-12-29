import React, { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from './context/AuthContext.jsx';
import { CartProvider } from './context/CartContext.jsx';
import { ToastProvider } from './context/ToastContext.jsx';
import { useRealtimeSync } from './hooks/useRealtime.js';
import { registerServiceWorker } from './services/push.js';

import { StudentLayout } from './layouts/StudentLayout.jsx';

import { HomePage } from './pages/student/HomePage.jsx';
import { CartCheckoutPage } from './pages/student/CartCheckoutPage.jsx';
import { OrdersPage } from './pages/student/OrdersPage.jsx';
import { OrderTrackingPage } from './pages/student/OrderTrackingPage.jsx';
import { ProfilePage } from './pages/student/ProfilePage.jsx';
import { AuthPage } from './pages/student/AuthPage.jsx';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: true,
    },
  },
});

function AppRoutes() {
  const { connected } = useRealtimeSync();

  useEffect(() => {
    registerServiceWorker().catch(() => {});
  }, []);

  return (
    <Routes>
      <Route element={<StudentLayout liveConnected={connected} />}>
        <Route path="/" element={<HomePage />} />
        <Route path="/cart" element={<CartCheckoutPage />} />
        <Route path="/orders" element={<OrdersPage />} />
        <Route path="/orders/:id" element={<OrderTrackingPage />} />
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/auth" element={<AuthPage />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <ToastProvider>
          <AuthProvider>
            <CartProvider>
              <AppRoutes />
            </CartProvider>
          </AuthProvider>
        </ToastProvider>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
