import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiFetch, getStoredToken, setStoredToken } from '../services/api.js';
import { resetSocket } from '../services/socket.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const refreshMe = useCallback(async () => {
    try {
      const data = await apiFetch('/api/auth/me');
      if (data.user?.role !== 'ADMIN') {
        await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
        setStoredToken(null);
        setUser(null);
      } else {
        setUser(data.user);
      }
    } catch {
      setUser(null);
      if (getStoredToken()) setStoredToken(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshMe();
  }, [refreshMe]);

  const login = useCallback(async ({ mobile, password }) => {
    const data = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: { mobile, password },
    });
    if (data.user?.role !== 'ADMIN') {
      await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
      setStoredToken(null);
      throw new Error('This portal is for canteen admins only.');
    }
    setStoredToken(data.token);
    setUser(data.user);
    resetSocket();
    return data.user;
  }, []);

  const logout = useCallback(async () => {
    await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    setStoredToken(null);
    setUser(null);
    resetSocket();
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        isAuthenticated: Boolean(user),
        isAdmin: user?.role === 'ADMIN',
        login,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
