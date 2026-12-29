import React from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { Home, ShoppingBag, ReceiptText, User, MapPin } from 'lucide-react';
import { useCart } from '../context/CartContext.jsx';
import { OfflineBanner } from '../components/OfflineBanner.jsx';
import { formatINR } from '../utils/format.js';

export function StudentLayout({ liveConnected }) {
  const { totalCount, subtotal, hasUnavailable } = useCart();
  const location = useLocation();
  const hideCartBar = location.pathname.startsWith('/cart') || totalCount === 0;

  return (
    <div className="min-h-screen bg-white pb-24 md:pb-10">
      <OfflineBanner />

      <header className="sticky top-0 z-30 border-b border-[#EFEFEF] bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-15 max-w-5xl items-center justify-between px-4 py-2.5">
          <Link to="/" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-500 font-display text-lg font-black italic text-white shadow-sm">
              S
            </span>
            <div className="leading-tight">
              <span className="font-display text-[19px] font-extrabold italic tracking-tight text-brand-500">
                Sadda Adda
              </span>
              <span className="flex items-center gap-1 text-[11px] font-medium text-[#696969]">
                <MapPin className="h-3 w-3 text-brand-500" />
                DCRUST Complex · 6:30 PM–2 AM
              </span>
            </div>
          </Link>

          <nav className="hidden items-center gap-1 md:flex">
            {[
              { to: '/', label: 'Menu', end: true },
              { to: '/orders', label: 'Orders' },
              { to: '/profile', label: 'Profile' },
            ].map(({ to, label, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  `rounded-xl px-3.5 py-2 text-sm font-semibold transition-colors ${
                    isActive ? 'bg-brand-50 text-brand-600' : 'text-[#4F4F4F] hover:bg-[#F5F5F5]'
                  }`
                }
              >
                {label}
              </NavLink>
            ))}
            <Link
              to="/cart"
              className="ml-2 inline-flex items-center gap-2 rounded-xl bg-brand-500 px-4 py-2 text-sm font-bold text-white shadow-sm transition-colors hover:bg-brand-600"
            >
              <ShoppingBag className="h-4 w-4" />
              Cart {totalCount > 0 && `(${totalCount})`}
            </Link>
          </nav>

          <div className="flex items-center gap-2 md:hidden">
            <span
              title={liveConnected ? 'Live menu synced' : 'Reconnecting'}
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                liveConnected
                  ? 'border-emerald-200 bg-zgreen-50 text-zgreen-700'
                  : 'border-amber-200 bg-amber-50 text-amber-700'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  liveConnected ? 'bg-zgreen-600' : 'bg-amber-500 animate-pulse'
                }`}
              />
              {liveConnected ? 'LIVE' : 'SYNC'}
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 pt-3">
        <Outlet />
      </main>

      {/* Zomato-style Floating Red Cart Bar */}
      {!hideCartBar && (
        <div className="fixed inset-x-0 bottom-[68px] z-30 px-3 md:bottom-5 md:flex md:justify-end md:px-6">
          <Link
            to="/cart"
            className={`flex w-full items-center justify-between rounded-2xl px-4 py-3 text-sm font-bold text-white shadow-elevated transition-transform active:scale-[0.99] md:max-w-xs ${
              hasUnavailable ? 'bg-[#1C1C1C]' : 'bg-brand-500 hover:bg-brand-600'
            }`}
          >
            <div className="leading-tight">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-white/85">
                {totalCount} ITEM{totalCount === 1 ? '' : 'S'} ADDED
              </p>
              <p className="text-base font-extrabold">
                {hasUnavailable ? 'Update unavailable item' : formatINR(subtotal)}
              </p>
            </div>
            <span className="inline-flex items-center gap-1 text-sm font-bold">
              {hasUnavailable ? 'Review' : 'View Cart'} →
            </span>
          </Link>
        </div>
      )}

      {/* Clean White Mobile Bottom Navigation */}
      <nav className="safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-[#EFEFEF] bg-white/95 backdrop-blur md:hidden">
        <div className="grid grid-cols-4 px-2 pt-1.5">
          {[
            { to: '/', label: 'Order', icon: Home, end: true },
            { to: '/cart', label: 'Cart', icon: ShoppingBag, badge: totalCount },
            { to: '/orders', label: 'Orders', icon: ReceiptText },
            { to: '/profile', label: 'Profile', icon: User },
          ].map(({ to, label, icon: Icon, badge, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `relative flex flex-col items-center gap-0.5 rounded-xl py-1.5 text-[11px] font-semibold transition-colors ${
                  isActive ? 'text-brand-500' : 'text-[#828282]'
                }`
              }
            >
              <span className="relative">
                <Icon className="h-5 w-5" />
                {badge > 0 && (
                  <span className="absolute -right-2.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand-500 px-1 text-[10px] font-bold text-white">
                    {badge}
                  </span>
                )}
              </span>
              {label}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}
