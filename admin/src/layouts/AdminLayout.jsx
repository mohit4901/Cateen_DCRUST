import React, { useState } from 'react';
import { Link, NavLink, Navigate, Outlet, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Zap,
  UtensilsCrossed,
  History,
  Settings,
  LogOut,
  Loader2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { OfflineBanner } from '../components/OfflineBanner.jsx';
import { isSoundEnabled, setSoundEnabled, playNewOrderChime } from '../services/sound.js';

export function AdminGuard({ children }) {
  const { loading, isAuthenticated, isAdmin } = useAuth();
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F7F7F7]">
        <Loader2 className="h-6 w-6 animate-spin text-brand-500" />
      </div>
    );
  }
  if (!isAuthenticated || !isAdmin) return <Navigate to="/login" replace />;
  return children;
}

export function AdminLayout({ liveConnected }) {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const [soundOn, setSoundOn] = useState(isSoundEnabled);

  const toggleSound = () => {
    const next = !soundOn;
    setSoundEnabled(next);
    setSoundOn(next);
    if (next) playNewOrderChime({ force: true }).catch(() => {});
  };

  const navItems = [
    { to: '/', label: 'Orders', icon: LayoutDashboard, end: true },
    { to: '/quick-controls', label: 'Quick Controls', icon: Zap },
    { to: '/menu', label: 'Menu', icon: UtensilsCrossed },
    { to: '/history', label: 'History', icon: History },
    { to: '/settings', label: 'Settings', icon: Settings },
  ];

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div className="min-h-screen bg-[#F7F7F7] pb-20 md:pb-8">
      <OfflineBanner />

      <header className="sticky top-0 z-30 border-b border-[#EFEFEF] bg-white">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4">
          <div className="flex min-w-0 items-center gap-2">
            <Link to="/" className="flex shrink-0 items-center gap-1.5 whitespace-nowrap">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-brand-500 font-display text-sm font-black italic text-white">
                S
              </span>
              <span className="font-display text-sm font-extrabold italic text-brand-500 sm:text-base">
                Sadda Adda
              </span>
              <span className="hidden rounded-md border border-brand-200 bg-brand-50 px-1.5 py-0.5 text-[10px] font-bold uppercase text-brand-600 sm:inline">
                Admin
              </span>
            </Link>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                liveConnected ? 'bg-zgreen-50 text-zgreen-700' : 'bg-amber-50 text-amber-700'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  liveConnected ? 'bg-zgreen-600' : 'bg-amber-500 animate-pulse'
                }`}
              />
              {liveConnected ? 'Live' : 'Sync'}
            </span>
          </div>

          <nav className="hidden items-center gap-1 md:flex">
            {navItems.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  `inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-sm font-semibold transition-colors ${
                    isActive
                      ? 'bg-brand-500 text-white shadow-sm'
                      : 'text-[#555555] hover:bg-brand-50 hover:text-brand-600'
                  }`
                }
              >
                <Icon className="h-4 w-4" />
                {label}
              </NavLink>
            ))}
          </nav>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={toggleSound}
              title={soundOn ? 'Order alert sound ON' : 'Order alert sound MUTED'}
              className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border transition-colors ${
                soundOn
                  ? 'border-emerald-200 bg-zgreen-50 text-zgreen-700'
                  : 'border-[#E5E5E5] bg-[#F5F5F5] text-[#999999]'
              }`}
              aria-label="Toggle order sound"
            >
              {soundOn ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-brand-600 hover:bg-brand-50"
            >
              <LogOut className="h-3.5 w-3.5" />
              Logout
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pt-4">
        <Outlet />
      </main>

      <nav className="safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-[#EFEFEF] bg-white md:hidden">
        <div className="grid grid-cols-5 px-1 pt-1">
          {navItems.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex flex-col items-center gap-0.5 rounded-xl py-1.5 text-[10px] font-bold ${
                  isActive ? 'text-brand-500' : 'text-[#828282]'
                }`
              }
            >
              <Icon className="h-4.5 w-4.5" />
              <span className="truncate">{label.split(' ')[0]}</span>
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}
