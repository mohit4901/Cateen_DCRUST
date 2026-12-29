import React, { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  Search,
  Clock,
  Sparkles,
  Flame,
  History,
  PauseCircle,
  Moon,
  ChevronRight,
  UtensilsCrossed,
} from 'lucide-react';
import { apiFetch } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useCart } from '../../context/CartContext.jsx';
import { MenuItemCard } from '../../components/MenuItemCard.jsx';
import { Badge, EmptyState, Skeleton } from '../../components/ui/index.jsx';
import { ORDER_STATUS_META } from '../../utils/format.js';

export function HomePage() {
  const { user, isAuthenticated } = useAuth();
  const { reconcileWithMenu } = useCart();

  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [vegOnly, setVegOnly] = useState(false);
  const [sort, setSort] = useState('popular');

  const menuQuery = useQuery({
    queryKey: ['menu', { search, selectedCategory, vegOnly, sort }],
    queryFn: () => {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('search', search.trim());
      if (selectedCategory !== 'all') qs.set('category', selectedCategory);
      if (vegOnly) qs.set('veg', 'true');
      if (sort) qs.set('sort', sort);
      return apiFetch(`/api/menu?${qs.toString()}`);
    },
    staleTime: 10000,
  });

  useEffect(() => {
    if (menuQuery.data?.items && !search && selectedCategory === 'all' && !vegOnly) {
      reconcileWithMenu(menuQuery.data.items);
    }
  }, [menuQuery.data?.items, search, selectedCategory, vegOnly, reconcileWithMenu]);

  const recsQuery = useQuery({
    queryKey: ['recommendations', user?._id, vegOnly],
    queryFn: () => apiFetch(`/api/recommendations?vegOnly=${vegOnly}`),
    staleTime: 60000,
  });

  const recentItemsQuery = useQuery({
    queryKey: ['recent-items', user?._id],
    queryFn: () => apiFetch('/api/orders/recent-items'),
    enabled: isAuthenticated,
    staleTime: 30000,
  });

  const activeOrdersQuery = useQuery({
    queryKey: ['orders', 'active', user?._id],
    queryFn: () => apiFetch('/api/orders/my?activeOnly=true&limit=3'),
    enabled: isAuthenticated,
    refetchInterval: 30000,
  });

  const canteenStatus = menuQuery.data?.canteenStatus;
  const categories = menuQuery.data?.categories || [];
  const items = menuQuery.data?.items || [];
  const popularItems = useMemo(
    () => items.filter((i) => i.isPopular && i.availability === 'AVAILABLE').slice(0, 6),
    [items]
  );

  const isClosed = canteenStatus && !canteenStatus.acceptingOrders;
  const isPaused = canteenStatus?.status === 'PAUSED';
  const showSections = !search.trim() && selectedCategory === 'all';

  return (
    <div className="space-y-5 pb-6">
      {/* Zomato-style crisp white & red Hero Card */}
      <section className="overflow-hidden rounded-3xl border border-brand-100 bg-gradient-to-br from-brand-50 via-white to-white p-5 shadow-card">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              {canteenStatus ? (
                canteenStatus.status === 'OPEN' ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-zgreen-600 px-3 py-0.5 text-[11px] font-bold text-white">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" />
                    OPEN NOW
                  </span>
                ) : isPaused ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500 px-3 py-0.5 text-[11px] font-bold text-white">
                    <PauseCircle className="h-3.5 w-3.5" />
                    PAUSED
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-500 px-3 py-0.5 text-[11px] font-bold text-white">
                    <Moon className="h-3.5 w-3.5" />
                    CLOSED
                  </span>
                )
              ) : (
                <span className="h-5 w-20 animate-pulse rounded-full bg-brand-100" />
              )}
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#555555]">
                <Clock className="h-3.5 w-3.5 text-brand-500" />
                {canteenStatus?.hoursLabel || '6:30 PM–2:00 AM'} IST
              </span>
            </div>

            <h1 className="mt-2.5 font-display text-2xl font-extrabold tracking-tight text-[#1C1C1C] sm:text-3xl">
              {user ? `Craving something hot, ${user.fullName.split(' ')[0]}?` : 'Hot food delivered till 2 AM.'}
            </h1>
            <p className="mt-1 text-sm text-[#696969]">
              {isClosed
                ? canteenStatus.reason
                : 'Pure Veg · Sadda Adda, Shop No. 01, DCRUST Complex.'}
            </p>
          </div>

          <Link
            to="/orders"
            className="inline-flex items-center gap-1 rounded-xl border border-brand-200 bg-white px-3.5 py-2 text-xs font-bold text-brand-600 shadow-sm hover:bg-brand-50"
          >
            Past Orders
            <ChevronRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {/* Active order tracking banner */}
        {activeOrdersQuery.data?.orders?.length > 0 && (
          <Link
            to={`/orders/${activeOrdersQuery.data.orders[0]._id}`}
            className="mt-4 flex items-center justify-between rounded-2xl bg-brand-500 px-4 py-3 text-white shadow-sm transition-colors hover:bg-brand-600"
          >
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-white/85">
                Live Order {activeOrdersQuery.data.orders[0].orderNumber}
              </p>
              <p className="truncate text-sm font-bold">
                {ORDER_STATUS_META[activeOrdersQuery.data.orders[0].status]?.label}
                {activeOrdersQuery.data.orders[0].estimatedPrepMinutes &&
                  ` · ~${activeOrdersQuery.data.orders[0].estimatedPrepMinutes}m ETA`}
              </p>
            </div>
            <span className="shrink-0 text-sm font-extrabold">Track →</span>
          </Link>
        )}
      </section>

      {/* Search + Category Pills */}
      <section className="space-y-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4.5 w-4.5 -translate-y-1/2 text-brand-500" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder='Search "Momos", "Cold Coffee", "Maggi"...'
            className="h-12 w-full rounded-2xl border border-[#EAEAEA] bg-white pl-11 pr-4 text-sm text-[#1C1C1C] shadow-search placeholder:text-[#999999] focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-100"
          />
        </div>

        <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setSelectedCategory('all')}
            className={`shrink-0 rounded-full px-4 py-1.5 text-xs font-bold transition-all ${
              selectedCategory === 'all'
                ? 'bg-brand-500 text-white shadow-sm'
                : 'border border-[#E5E5E5] bg-white text-[#4F4F4F] hover:border-brand-200 hover:text-brand-600'
            }`}
          >
            All
          </button>
          {categories.map((cat) => (
            <button
              key={cat._id}
              type="button"
              onClick={() => setSelectedCategory(cat.slug)}
              className={`shrink-0 rounded-full px-4 py-1.5 text-xs font-bold transition-all ${
                selectedCategory === cat.slug
                  ? 'bg-brand-500 text-white shadow-sm'
                  : 'border border-[#E5E5E5] bg-white text-[#4F4F4F] hover:border-brand-200 hover:text-brand-600'
              }`}
            >
              {cat.name}
            </button>
          ))}
        </div>

        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setVegOnly((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold transition-colors ${
              vegOnly
                ? 'border-zgreen-600 bg-zgreen-50 text-zgreen-700'
                : 'border-[#E5E5E5] bg-white text-[#555555]'
            }`}
          >
            <span className="h-2.5 w-2.5 rounded-full bg-zgreen-600" />
            Pure Veg
          </button>

          <select
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            aria-label="Sort menu items"
            className="h-8 rounded-full border border-[#E5E5E5] bg-white px-3 text-xs font-semibold text-[#4F4F4F] focus:border-brand-500 focus:outline-none"
          >
            <option value="popular">Sort: Popular</option>
            <option value="price_asc">Price: Low to High</option>
            <option value="price_desc">Price: High to Low</option>
            <option value="name">Name: A–Z</option>
          </select>
        </div>
      </section>

      {/* Recently Ordered */}
      {showSections && recentItemsQuery.data?.items?.length > 0 && (
        <section className="space-y-2.5">
          <h2 className="flex items-center gap-1.5 text-[17px] font-extrabold text-[#1C1C1C]">
            <History className="h-4.5 w-4.5 text-brand-500" />
            Order Again
          </h2>
          <div className="no-scrollbar flex gap-3 overflow-x-auto pb-1">
            {recentItemsQuery.data.items.map((item) => (
              <MenuItemCard key={item._id} item={item} compact />
            ))}
          </div>
        </section>
      )}

      {/* Recommended Tonight */}
      {showSections && recsQuery.data?.items?.length > 0 && (
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-1.5 text-[17px] font-extrabold text-[#1C1C1C]">
              <Sparkles className="h-4.5 w-4.5 text-brand-500" />
              Recommended for you
            </h2>
            <Badge tone="rose" className="text-[10px]">
              {recsQuery.data.source === 'ai' ? 'Smart picks' : 'Trending'}
            </Badge>
          </div>
          <div className="no-scrollbar flex gap-3 overflow-x-auto pb-1">
            {recsQuery.data.items.map((item) => (
              <MenuItemCard key={item._id} item={item} compact />
            ))}
          </div>
        </section>
      )}

      {/* Popular */}
      {showSections && popularItems.length > 0 && (
        <section className="space-y-2.5">
          <h2 className="flex items-center gap-1.5 text-[17px] font-extrabold text-[#1C1C1C]">
            <Flame className="h-4.5 w-4.5 text-brand-500" />
            Bestsellers at Sadda Adda
          </h2>
          <div className="no-scrollbar flex gap-3 overflow-x-auto pb-1">
            {popularItems.map((item) => (
              <MenuItemCard key={item._id} item={item} compact />
            ))}
          </div>
        </section>
      )}

      {/* Full Menu */}
      <section className="space-y-3">
        <div className="flex items-center justify-between border-b border-[#F2F2F2] pb-2">
          <h2 className="text-[17px] font-extrabold text-[#1C1C1C]">
            {selectedCategory === 'all'
              ? 'Full Menu'
              : categories.find((c) => c.slug === selectedCategory)?.name || 'Menu'}
          </h2>
          <span className="text-xs font-semibold text-[#828282]">
            {items.length} item{items.length === 1 ? '' : 's'}
          </span>
        </div>

        {menuQuery.isLoading ? (
          <div className="grid gap-3 sm:grid-cols-2">
            {[1, 2, 3, 4].map((n) => (
              <Skeleton key={n} className="h-32 w-full rounded-2xl" />
            ))}
          </div>
        ) : menuQuery.isError ? (
          <EmptyState
            icon={UtensilsCrossed}
            title="Could not load menu"
            description={menuQuery.error?.message || 'Check your connection and retry.'}
            action={
              <button
                type="button"
                onClick={() => menuQuery.refetch()}
                className="rounded-xl bg-brand-500 px-4 py-2 text-sm font-semibold text-white"
              >
                Retry
              </button>
            }
          />
        ) : items.length === 0 ? (
          <EmptyState
            icon={UtensilsCrossed}
            title="No dishes match your filter"
            description="Try clearing search or switching categories."
            action={
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setSelectedCategory('all');
                  setVegOnly(false);
                }}
                className="rounded-xl bg-brand-500 px-4 py-2 text-sm font-bold text-white"
              >
                Reset Filters
              </button>
            }
          />
        ) : (
          <div className="grid gap-3.5 sm:grid-cols-2">
            {items.map((item) => (
              <MenuItemCard key={item._id} item={item} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
