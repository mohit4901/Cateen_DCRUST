import React, { useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, RefreshCw, BellRing } from 'lucide-react';
import { apiFetch } from '../services/api.js';
import { useToast } from '../context/ToastContext.jsx';
import { Badge, Button, Card, Skeleton, Textarea } from '../components/ui/index.jsx';
import {
  formatDateTimeShort,
  formatINR,
  ORDER_STATUS_META,
  PAYMENT_STATUS_META,
} from '../utils/format.js';

export function AdminOrderDetailPage() {
  const { id } = useParams();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [rejectReason, setRejectReason] = useState('');

  const orderQuery = useQuery({
    queryKey: ['order', id],
    queryFn: () => apiFetch(`/api/orders/${id}`),
  });

  const transition = useMutation({
    mutationFn: ({ action, body = {} }) =>
      apiFetch(`/api/orders/${id}/${action}`, { method: 'POST', body }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['order', id] });
      queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
      queryClient.invalidateQueries({ queryKey: ['admin-overview'] });
      toast.success('Order updated');
    },
    onError: (err) => toast.error(err.message),
  });

  const reconcile = useMutation({
    mutationFn: () => apiFetch(`/api/payments/reconcile/${id}`, { method: 'POST' }),
    onSuccess: (d) => {
      queryClient.invalidateQueries({ queryKey: ['order', id] });
      toast.info(d.captured ? 'Payment captured & reconciled!' : 'No captured payment found yet.');
    },
    onError: (err) => toast.error(err.message),
  });

  const retryPush = useMutation({
    mutationFn: () => apiFetch(`/api/notifications/retry-order/${id}`, { method: 'POST' }),
    onSuccess: (d) => toast.success(`Push retried: ${d.sent}/${d.total} delivered`),
    onError: (err) => toast.error(err.message),
  });

  if (orderQuery.isLoading) {
    return <Skeleton className="h-64 w-full rounded-2xl" />;
  }
  if (!orderQuery.data?.order) {
    return (
      <Card className="p-6 text-center">
        <p className="font-bold">Order not found</p>
        <Link to="/" className="mt-2 inline-block text-sm font-semibold text-brand-600">
          ← Back to Board
        </Link>
      </Card>
    );
  }

  const { order, payment, refund } = orderQuery.data;
  const st = ORDER_STATUS_META[order.status] || { label: order.status, tone: 'slate' };
  const ps = PAYMENT_STATUS_META[order.paymentStatus] || { label: order.paymentStatus, tone: 'slate' };

  return (
    <div className="space-y-4 pb-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link to="/" className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-slate-900">
          <ArrowLeft className="h-4 w-4" />
          Kitchen Board
        </Link>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" loading={reconcile.isPending} onClick={() => reconcile.mutate()}>
            <RefreshCw className="h-3.5 w-3.5" />
            Reconcile Payment
          </Button>
          <Button size="sm" variant="outline" loading={retryPush.isPending} onClick={() => retryPush.mutate()}>
            <BellRing className="h-3.5 w-3.5" />
            Retry Push
          </Button>
        </div>
      </div>

      <Card className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-display text-2xl font-extrabold text-slate-900">
                {order.orderNumber || 'Pending'}
              </h1>
              <Badge tone={st.tone}>{st.label}</Badge>
              <Badge tone={ps.tone}>{ps.label}</Badge>
            </div>
            <p className="mt-1 text-sm font-semibold text-slate-800">
              {order.customerSnapshot.fullName} · {order.customerSnapshot.hostelName} · Room {order.customerSnapshot.roomNumber}
            </p>
            <p className="text-xs text-slate-500">Mobile: {order.customerSnapshot.mobile} · Session: {order.serviceDate}</p>
          </div>
          <p className="font-display text-2xl font-extrabold text-slate-900">{formatINR(order.totalAmount)}</p>
        </div>

        <div className="mt-4 divide-y divide-slate-100 rounded-xl border border-slate-200 px-3">
          {order.items.map((line, i) => (
            <div key={i} className="flex justify-between py-2.5 text-sm">
              <span className="font-semibold">{line.quantity}× {line.name}</span>
              <span>{formatINR(line.lineTotal)}</span>
            </div>
          ))}
        </div>

        {order.status === 'PAID_AWAITING_ACCEPTANCE' && (
          <div className="mt-4 space-y-3 border-t border-slate-100 pt-4">
            <div className="flex flex-wrap gap-2">
              <Button variant="success" loading={transition.isPending} onClick={() => transition.mutate({ action: 'accept', body: { estimatedPrepMinutes: 15 } })}>
                Accept (15m)
              </Button>
              <Button variant="success" loading={transition.isPending} onClick={() => transition.mutate({ action: 'accept', body: { estimatedPrepMinutes: 25 } })}>
                Accept (25m)
              </Button>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Textarea
                rows={1}
                placeholder="Rejection reason (triggers full refund)"
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
              />
              <Button
                variant="danger"
                disabled={rejectReason.trim().length < 2}
                loading={transition.isPending}
                onClick={() => transition.mutate({ action: 'reject', body: { reason: rejectReason.trim() } })}
              >
                Reject & Refund
              </Button>
            </div>
          </div>
        )}

        {order.status === 'ACCEPTED' && (
          <div className="mt-4 flex gap-2">
            <Button variant="primary" onClick={() => transition.mutate({ action: 'preparing' })}>
              Start Preparing
            </Button>
          </div>
        )}
        {order.status === 'PREPARING' && (
          <div className="mt-4 flex gap-2">
            <Button variant="success" onClick={() => transition.mutate({ action: 'ready' })}>
              Mark Ready
            </Button>
          </div>
        )}
        {order.status === 'READY' && (
          <div className="mt-4 flex gap-2">
            <Button variant="dark" onClick={() => transition.mutate({ action: 'complete' })}>
              Mark Completed
            </Button>
          </div>
        )}
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card className="p-4 text-xs space-y-1.5">
          <h2 className="text-sm font-bold text-slate-900">Payment & Refund</h2>
          <p>Razorpay Order: <span className="font-mono">{payment?.razorpayOrderId || order.razorpayOrderId || '—'}</span></p>
          <p>Razorpay Payment: <span className="font-mono">{payment?.razorpayPaymentId || order.razorpayPaymentId || '—'}</span></p>
          <p>Signature Verified: <strong>{payment?.signatureVerified ? 'Yes' : 'No'}</strong></p>
          <p>Webhook Verified: <strong>{payment?.webhookVerified ? 'Yes' : 'No'}</strong></p>
          {refund && (
            <div className="mt-2 rounded-xl bg-rose-50 p-2.5 text-rose-900">
              <p className="font-bold">Refund: {refund.status} ({formatINR(refund.amountRupees)})</p>
              <p>Ref ID: <span className="font-mono">{refund.razorpayRefundId || 'pending'}</span></p>
              {refund.lastError && <p>Error: {refund.lastError}</p>}
            </div>
          )}
        </Card>

        <Card className="p-4 text-xs space-y-2">
          <h2 className="text-sm font-bold text-slate-900">Timeline</h2>
          <ul className="space-y-1.5">
            {(order.timeline || []).map((t, i) => (
              <li key={i} className="flex justify-between gap-2 border-b border-slate-100 pb-1 last:border-0">
                <div>
                  <span className="font-bold text-slate-800">{t.status}</span>{' '}
                  <span className="text-slate-500">({t.source})</span>
                  <p className="text-slate-600">{t.note}</p>
                </div>
                <span className="shrink-0 text-slate-400">{formatDateTimeShort(t.at)}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
