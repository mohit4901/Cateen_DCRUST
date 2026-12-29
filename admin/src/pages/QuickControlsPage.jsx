import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ArrowLeft, RefreshCw, Zap, Search } from 'lucide-react';
import { apiFetch } from '../services/api.js';
import { useToast } from '../context/ToastContext.jsx';
import { OfflineBanner } from '../components/OfflineBanner.jsx';
import { Skeleton, VegBadge } from '../components/ui/index.jsx';
import { formatINR } from '../utils/format.js';

/**
 * Ultra-lightweight mobile Quick Controls (Zomato White + Red aesthetic).
 * One-tap MARK SOLD OUT / REOPEN — zero quantities, zero forms.
 */
export function QuickControlsPage() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [filter, setFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState(null);

  const qcQuery = useQuery({
    queryKey: ['quick-controls'],
    queryFn: () => apiFetch('/api/menu/quick-controls'),
    refetchInterval: 15000,
  });

  const toggleMutation = useMutation({
    mutationFn: ({ itemId, availability }) =>
      apiFetch(`/api/menu/${itemId}/availability`, {
        method: 'PATCH',
        body: { availability },
      }),
    onMutate: ({ itemId }) => setBusyId(itemId),
    onSuccess: (data) => {
      const updated = data.item;
      queryClient.setQueryData(['quick-controls'], (old) => {
        if (!old) return old;
        return {
          ...old,
          items: old.items.map((it) => (it._id === updated._id ? updated : it)),
        };
      });
      queryClient.invalidateQueries({ queryKey: ['menu'] });
      toast.success(
        updated.availability === 'AVAILABLE'
          ? `${updated.name} is now AVAILABLE`
          : `${updated.name} marked SOLD OUT`
      );
    },
    onError: (err) => toast.error(err.message || 'Could not update availability'),
    onSettled: () => setBusyId(null),
  });

  const items = (qcQuery.data?.items || []).filter((it) => {
    if (filter === 'SOLD_OUT' && it.availability === 'AVAILABLE') return false;
    if (filter === 'AVAILABLE' && it.availability !== 'AVAILABLE') return false;
    if (search.trim() && !it.name.toLowerCase().includes(search.trim().toLowerCase())) return false;
    return true;
  });

  const soldOutCount = (qcQuery.data?.items || []).filter((i) => i.availability !== 'AVAILABLE').length;

  return (
    <div className="min-h-screen bg-[#F7F7F7] text-[#1C1C1C]">
      <OfflineBanner />

      <header className="sticky top-0 z-20 border-b border-[#EFEFEF] bg-white">
        <div className="mx-auto flex h-14 max-w-2xl items-center justify-between px-4">
          <div className="flex items-center gap-2.5">
            <Link
              to="/"
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-50 text-brand-600 hover:bg-brand-100"
              aria-label="Back to Admin Dashboard"
            >
              <ArrowLeft className="h-4.5 w-4.5" />
            </Link>
            <div>
              <h1 className="flex items-center gap-1.5 font-display text-base font-extrabold text-[#1C1C1C]">
                <Zap className="h-4 w-4 text-brand-500" />
                Quick Controls
              </h1>
              <p className="text-[11px] font-medium text-[#696969]">
                Instant live sync · {soldOutCount} unavailable
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => qcQuery.refetch()}
            className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F5F5F5] text-[#555555] hover:bg-[#EAEAEA]"
            aria-label="Refresh items"
          >
            <RefreshCw className={`h-4 w-4 ${qcQuery.isFetching ? 'animate-spin' : ''}`} />
          </button>
        </div>

        <div className="mx-auto max-w-2xl space-y-2.5 px-4 pb-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-brand-500" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Find dish..."
              className="h-10 w-full rounded-xl border border-[#E5E5E5] bg-white pl-9 pr-3 text-sm text-[#1C1C1C] placeholder:text-[#999999] focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100"
            />
          </div>
          <div className="grid grid-cols-3 gap-2">
            {[
              { id: 'ALL', label: `All (${qcQuery.data?.items?.length || 0})` },
              { id: 'AVAILABLE', label: 'Available' },
              { id: 'SOLD_OUT', label: `Sold Out (${soldOutCount})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`h-9 rounded-xl text-xs font-bold transition-colors ${
                  filter === tab.id
                    ? 'bg-brand-500 text-white shadow-sm'
                    : 'border border-[#E5E5E5] bg-white text-[#555555]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-2xl space-y-2.5 px-4 py-4 pb-10">
        {qcQuery.isLoading ? (
          <div className="space-y-2.5">
            {[1, 2, 3, 4, 5].map((i) => (
              <Skeleton key={i} className="h-20 w-full rounded-2xl" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-2xl border border-[#EFEFEF] bg-white p-8 text-center text-sm text-[#696969]">
            No items match this filter.
          </div>
        ) : (
          items.map((item) => {
            const isAvailable = item.availability === 'AVAILABLE';
            const busy = busyId === item._id;
            return (
              <div
                key={item._id}
                className={`flex items-center justify-between gap-3 rounded-2xl border p-3.5 shadow-card transition-colors ${
                  isAvailable
                    ? 'border-[#EFEFEF] bg-white'
                    : 'border-brand-200 bg-brand-50/70'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <VegBadge isVeg={item.isVeg} />
                    <p className="truncate text-[15px] font-bold text-[#1C1C1C]">{item.name}</p>
                  </div>
                  <div className="mt-1 flex items-center gap-2 text-xs">
                    <span
                      className={`font-extrabold uppercase tracking-wide ${
                        isAvailable ? 'text-zgreen-600' : 'text-brand-600'
                      }`}
                    >
                      {item.availability.replace('_', ' ')}
                    </span>
                    <span className="text-[#BDBDBD]">·</span>
                    <span className="font-semibold text-[#555555]">{formatINR(item.price)}</span>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    toggleMutation.mutate({
                      itemId: item._id,
                      availability: isAvailable ? 'SOLD_OUT' : 'AVAILABLE',
                    })
                  }
                  className={`h-11 min-w-[136px] shrink-0 rounded-xl px-4 text-xs font-extrabold uppercase tracking-wider transition-all active:scale-95 disabled:opacity-50 ${
                    isAvailable
                      ? 'bg-brand-500 text-white hover:bg-brand-600 shadow-sm'
                      : 'bg-zgreen-600 text-white hover:bg-zgreen-700 shadow-sm'
                  }`}
                >
                  {busy ? 'Updating...' : isAvailable ? 'Mark Sold Out' : 'Reopen'}
                </button>
              </div>
            );
          })
        )}
      </main>
    </div>
  );
}
