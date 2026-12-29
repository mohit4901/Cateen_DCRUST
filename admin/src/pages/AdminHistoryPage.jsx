import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Search, RotateCcw } from 'lucide-react';
import { apiFetch } from '../services/api.js';
import { useToast } from '../context/ToastContext.jsx';
import { Badge, Button, Card, Skeleton } from '../components/ui/index.jsx';
import {
  formatDateTimeShort,
  formatINR,
  ORDER_STATUS_META,
  PAYMENT_STATUS_META,
} from '../utils/format.js';

export function AdminHistoryPage() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [search, setSearch] = useState('');
  const [serviceDate, setServiceDate] = useState('');

  const ordersQuery = useQuery({
    queryKey: ['admin-orders', 'history', search, serviceDate],
    queryFn: () => {
      const qs = new URLSearchParams({ status: 'ALL', limit: '50' });
      if (search.trim()) qs.set('search', search.trim());
      if (serviceDate) qs.set('serviceDate', serviceDate);
      return apiFetch(`/api/orders/admin/list?${qs.toString()}`);
    },
  });

  const refundsQuery = useQuery({
    queryKey: ['admin-refunds'],
    queryFn: () => apiFetch('/api/refunds'),
  });

  const retryRefund = useMutation({
    mutationFn: (refundId) => apiFetch(`/api/refunds/${refundId}/retry`, { method: 'POST' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-refunds'] });
      toast.info('Refund retry submitted');
    },
    onError: (err) => toast.error(err.message),
  });

  const orders = ordersQuery.data?.orders || [];
  const refunds = refundsQuery.data?.refunds || [];

  return (
    <div className="space-y-5 pb-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-xl font-extrabold text-slate-900 sm:text-2xl">
          Order History & Refunds
        </h1>
        <div className="flex flex-wrap gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Order #, name, hostel, pay ID..."
              className="h-9 rounded-xl border border-slate-300 bg-white pl-9 pr-3 text-xs focus:border-brand-500 focus:outline-none"
            />
          </div>
          <input
            type="date"
            value={serviceDate}
            onChange={(e) => setServiceDate(e.target.value)}
            className="h-9 rounded-xl border border-slate-300 bg-white px-3 text-xs"
          />
        </div>
      </div>

      <Card className="overflow-x-auto">
        {ordersQuery.isLoading ? (
          <div className="p-4"><Skeleton className="h-40 w-full" /></div>
        ) : (
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-bold uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Order</th>
                <th className="px-4 py-3">Student</th>
                <th className="px-4 py-3">Session</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Payment</th>
                <th className="px-4 py-3 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {orders.map((o) => {
                const st = ORDER_STATUS_META[o.status] || { label: o.status, tone: 'slate' };
                const ps = PAYMENT_STATUS_META[o.paymentStatus] || { label: o.paymentStatus, tone: 'slate' };
                return (
                  <tr key={o._id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-bold">
                      <Link to={`/orders/${o._id}`} className="text-slate-900 hover:underline">
                        {o.orderNumber || '—'}
                      </Link>
                      <p className="text-[11px] font-normal text-slate-400">{formatDateTimeShort(o.createdAt)}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-800">{o.customerSnapshot.fullName}</p>
                      <p className="text-xs text-slate-500">{o.customerSnapshot.hostelName} · Rm {o.customerSnapshot.roomNumber}</p>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">{o.serviceDate}</td>
                    <td className="px-4 py-3"><Badge tone={st.tone}>{st.label}</Badge></td>
                    <td className="px-4 py-3">
                      <Badge tone={ps.tone}>{ps.label}</Badge>
                      {o.razorpayPaymentId && (
                        <p className="mt-0.5 font-mono text-[10px] text-slate-400">{o.razorpayPaymentId}</p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-extrabold">{formatINR(o.totalAmount)}</td>
                  </tr>
                );
              })}
              {orders.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-sm text-slate-500">
                    No matching orders found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </Card>

      {refunds.length > 0 && (
        <section className="space-y-2.5">
          <h2 className="text-base font-extrabold text-slate-900">Refunds Ledger</h2>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {refunds.map((r) => (
              <Card key={r._id} className="flex items-center justify-between gap-3 p-3.5 text-sm">
                <div>
                  <p className="font-bold text-slate-900">
                    {r.orderId?.orderNumber || 'Order'} · {formatINR(r.amountRupees)}
                  </p>
                  <p className="text-xs text-slate-500">{r.reason}</p>
                  <p className="mt-1 font-mono text-[10px] text-slate-400">
                    {r.razorpayRefundId || 'Refund pending'}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-1.5">
                  <Badge tone={r.status === 'PROCESSED' ? 'emerald' : r.status === 'FAILED' ? 'rose' : 'amber'}>
                    {r.status}
                  </Badge>
                  {r.status === 'FAILED' && (
                    <Button size="sm" variant="outline" onClick={() => retryRefund.mutate(r._id)}>
                      <RotateCcw className="h-3.5 w-3.5" />
                      Retry
                    </Button>
                  )}
                </div>
              </Card>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
