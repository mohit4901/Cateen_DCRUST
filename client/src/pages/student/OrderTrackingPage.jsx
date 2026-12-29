import React, { useEffect } from 'react';
import { useParams, Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  CheckCircle2,
  Clock,
  ChefHat,
  PackageCheck,
  XCircle,
  ArrowLeft,
  CreditCard,
  RotateCcw,
} from 'lucide-react';
import { apiFetch } from '../../services/api.js';
import { getSocket } from '../../services/socket.js';
import { Badge, Card, Skeleton, VegBadge } from '../../components/ui/index.jsx';
import { OrderAlertsCard } from '../../components/OrderAlertsCard.jsx';
import {
  formatDateTimeShort,
  formatINR,
  formatTimeShort,
  ORDER_STATUS_META,
  PAYMENT_STATUS_META,
} from '../../utils/format.js';

const STEPS = [
  { key: 'PAID_AWAITING_ACCEPTANCE', label: 'Payment Confirmed', sub: 'Received by canteen — awaiting acceptance', icon: CheckCircle2, tsField: 'paidAt' },
  { key: 'ACCEPTED', label: 'Canteen Accepted', sub: 'Order confirmed by kitchen', icon: Clock, tsField: 'acceptedAt' },
  { key: 'PREPARING', label: 'Preparing Food', sub: 'Cooking fresh and hot', icon: ChefHat, tsField: 'preparingAt' },
  { key: 'READY', label: 'Ready for Collection', sub: 'Pick up at the Night Canteen counter', icon: PackageCheck, tsField: 'readyAt' },
  { key: 'COMPLETED', label: 'Completed', sub: 'Collected — enjoy your meal!', icon: CheckCircle2, tsField: 'completedAt' },
];

const STATUS_INDEX = {
  PAYMENT_PENDING: -1,
  PAID_AWAITING_ACCEPTANCE: 0,
  ACCEPTED: 1,
  PREPARING: 2,
  READY: 3,
  COMPLETED: 4,
};

export function OrderTrackingPage() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const justPaid = searchParams.get('paid') === '1';

  const orderQuery = useQuery({
    queryKey: ['order', id],
    queryFn: () => apiFetch(`/api/orders/${id}`),
    refetchInterval: 20000,
  });

  // Join the authorized order-specific Socket.IO room for live updates
  useEffect(() => {
    const socket = getSocket();
    socket.emit('order:subscribe', id);
    return () => {
      socket.emit('order:unsubscribe', id);
    };
  }, [id]);

  if (orderQuery.isLoading) {
    return (
      <div className="space-y-4 py-4">
        <Skeleton className="h-32 w-full rounded-3xl" />
        <Skeleton className="h-64 w-full rounded-2xl" />
      </div>
    );
  }

  if (orderQuery.isError || !orderQuery.data?.order) {
    return (
      <Card className="p-6 text-center">
        <p className="font-bold text-slate-900">Order not found</p>
        <Link to="/orders" className="mt-3 inline-block text-sm font-semibold text-brand-500">
          ← Back to My Orders
        </Link>
      </Card>
    );
  }

  const { order, payment, refund } = orderQuery.data;
  const isRejected = order.status === 'REJECTED';
  const isCancelled = order.status === 'CANCELLED';
  const activeStepIdx = STATUS_INDEX[order.status] ?? -1;
  const st = ORDER_STATUS_META[order.status] || { label: order.status, tone: 'slate' };
  const ps = PAYMENT_STATUS_META[order.paymentStatus] || { label: order.paymentStatus, tone: 'slate' };

  return (
    <div className="space-y-4 pb-8">
      <Link to="/orders" className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-slate-900">
        <ArrowLeft className="h-4 w-4" />
        All Orders
      </Link>

      {/* Top Live Status Banner (Zomato Red / Green) */}
      <div
        className={`rounded-3xl p-5 text-white shadow-elevated ${
          isRejected || isCancelled
            ? 'bg-gradient-to-br from-brand-700 to-brand-500'
            : order.status === 'READY' || order.status === 'COMPLETED'
            ? 'bg-gradient-to-br from-zgreen-700 to-zgreen-600'
            : 'bg-gradient-to-br from-brand-600 to-brand-500'
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-white/75">
              Night Session {order.serviceDate}
            </p>
            <h1 className="mt-1 font-display text-3xl font-extrabold tracking-tight">
              {order.orderNumber || 'Order Pending'}
            </h1>
          </div>
          <Badge tone={st.tone} className="bg-white/95">
            {st.label}
          </Badge>
        </div>

        <p className="mt-2 text-sm text-white/90">
          {order.status === 'PAID_AWAITING_ACCEPTANCE' &&
            (justPaid
              ? 'Payment successful! Your order has been received and is awaiting canteen acceptance.'
              : 'Payment verified. Awaiting canteen acceptance — please keep this screen or enable notifications.')}
          {order.status === 'ACCEPTED' &&
            `Accepted by the kitchen! Estimated prep time: ~${order.estimatedPrepMinutes || 15} mins.`}
          {order.status === 'PREPARING' &&
            `Your food is being cooked right now.${order.etaAt ? ` Ready around ${formatTimeShort(order.etaAt)}.` : ''}`}
          {order.status === 'READY' && 'Your food is hot and ready for collection at Sadda Adda counter!'}
          {order.status === 'COMPLETED' && 'Order collected. Enjoy your late-night meal!'}
          {isRejected && `Rejected: ${order.rejectionReason || 'Unable to fulfill.'} Full refund initiated.`}
          {order.status === 'PAYMENT_PENDING' && 'Payment has not been captured yet.'}
          {isCancelled && 'Order expired or cancelled before payment completion.'}
        </p>

        {order.estimatedPrepMinutes && ['ACCEPTED', 'PREPARING'].includes(order.status) && (
          <div className="mt-3 inline-flex items-center gap-2 rounded-xl bg-white/15 px-3 py-1.5 text-xs font-bold">
            <Clock className="h-3.5 w-3.5 text-amber-300" />
            ETA: ~{order.estimatedPrepMinutes} mins
            {order.etaAt && ` (by ${formatTimeShort(order.etaAt)})`}
          </div>
        )}
      </div>

      {/* 1-time Phone Alert Opt-in so students don't have to keep the page open */}
      {!isRejected && !isCancelled && order.status !== 'COMPLETED' && (
        <OrderAlertsCard compact />
      )}

      {/* Zomato-style Progress Tracker */}
      {!isRejected && !isCancelled && (
        <Card className="p-5">
          <h2 className="mb-4 font-bold text-slate-900">Order Progress</h2>
          <ol className="space-y-4">
            {STEPS.map((step, idx) => {
              const done = idx <= activeStepIdx;
              const isCurrent = idx === activeStepIdx;
              const Icon = step.icon;
              const ts = order[step.tsField];
              return (
                <li key={step.key} className="relative flex items-start gap-3.5">
                  {idx < STEPS.length - 1 && (
                    <span
                      className={`absolute left-[15px] top-8 h-full w-0.5 ${
                        idx < activeStepIdx ? 'bg-emerald-500' : 'bg-slate-200'
                      }`}
                    />
                  )}
                  <span
                    className={`relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 ${
                      done
                        ? 'border-emerald-500 bg-emerald-500 text-white'
                        : 'border-slate-300 bg-white text-slate-400'
                    } ${isCurrent ? 'ring-4 ring-emerald-100' : ''}`}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1 pt-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className={`text-sm font-bold ${done ? 'text-slate-900' : 'text-slate-400'}`}>
                        {step.label}
                      </p>
                      {ts && (
                        <span className="text-[11px] font-medium text-slate-500">
                          {formatTimeShort(ts)}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500">{step.sub}</p>
                  </div>
                </li>
              );
            })}
          </ol>
        </Card>
      )}

      {/* Rejection & Refund Details */}
      {isRejected && (
        <Card className="border-rose-200 bg-rose-50/70 p-4">
          <div className="flex items-start gap-3">
            <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
            <div className="space-y-1 text-sm">
              <p className="font-bold text-rose-900">Order Rejected & Refund Tracked</p>
              <p className="text-rose-800">{order.rejectionReason}</p>
              {refund && (
                <p className="pt-1 text-xs font-semibold text-rose-700">
                  Refund Status: {refund.status} · Amount: {formatINR(refund.amountRupees)}
                  {refund.razorpayRefundId && ` · Ref: ${refund.razorpayRefundId}`}
                </p>
              )}
            </div>
          </div>
        </Card>
      )}

      {/* Items Snapshot */}
      <Card className="p-5">
        <h2 className="mb-3 font-bold text-slate-900">Items Ordered</h2>
        <div className="divide-y divide-slate-100">
          {order.items.map((line, i) => (
            <div key={i} className="flex items-center justify-between py-2.5 text-sm">
              <div className="flex items-center gap-2">
                <VegBadge isVeg={line.isVeg} />
                <span className="font-semibold text-slate-900">
                  {line.quantity}x {line.name}
                </span>
              </div>
              <span className="font-bold text-slate-800">{formatINR(line.lineTotal)}</span>
            </div>
          ))}
        </div>
        <div className="mt-2 space-y-1 border-t border-slate-100 pt-3 text-sm">
          <div className="flex justify-between text-slate-600">
            <span>Subtotal</span>
            <span>{formatINR(order.subtotal)}</span>
          </div>
          {order.packagingFee > 0 && (
            <div className="flex justify-between text-slate-600">
              <span>Packaging fee</span>
              <span>{formatINR(order.packagingFee)}</span>
            </div>
          )}
          {order.deliveryFee > 0 && (
            <div className="flex justify-between text-slate-600">
              <span>Delivery fee</span>
              <span>{formatINR(order.deliveryFee)}</span>
            </div>
          )}
          <div className="flex justify-between pt-1 text-base font-extrabold text-slate-900">
            <span>Total Paid</span>
            <span>{formatINR(order.totalAmount)}</span>
          </div>
        </div>
      </Card>

      {/* Delivery + Payment Details */}
      <div className="grid gap-4 sm:grid-cols-2">
        <Card className="p-4 text-sm space-y-1">
          <h3 className="font-bold text-slate-900">Delivery Details</h3>
          <p className="font-medium text-slate-800">{order.customerSnapshot.fullName}</p>
          <p className="text-slate-600">
            {order.customerSnapshot.hostelName} · Room {order.customerSnapshot.roomNumber}
          </p>
          <p className="text-slate-500">{order.customerSnapshot.mobile}</p>
          {order.notes && <p className="pt-1 text-xs italic text-slate-500">Note: “{order.notes}”</p>}
        </Card>

        <Card className="p-4 text-sm space-y-1.5">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-1.5 font-bold text-slate-900">
              <CreditCard className="h-4 w-4 text-slate-500" />
              Payment
            </h3>
            <Badge tone={ps.tone}>{ps.label}</Badge>
          </div>
          <p className="text-xs text-slate-600">
            Order Ref: <span className="font-mono">{payment?.razorpayOrderId || order.razorpayOrderId || '—'}</span>
          </p>
          <p className="text-xs text-slate-600">
            Payment ID: <span className="font-mono">{payment?.razorpayPaymentId || order.razorpayPaymentId || '—'}</span>
          </p>
          {payment?.method && (
            <p className="text-xs text-slate-500 uppercase">Method: {payment.method}</p>
          )}
          <p className="text-xs text-slate-500">Placed: {formatDateTimeShort(order.createdAt)}</p>
        </Card>
      </div>

      <div className="flex justify-center pt-1">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-600 hover:underline"
        >
          <RotateCcw className="h-4 w-4" />
          Back to Menu
        </Link>
      </div>
    </div>
  );
}
