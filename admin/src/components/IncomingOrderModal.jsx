import React, { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { BellRing, Check, X, MapPin } from 'lucide-react';
import { apiFetch } from '../services/api.js';
import { useToast } from '../context/ToastContext.jsx';
import { Button, VegBadge } from './ui/index.jsx';
import { formatINR } from '../utils/format.js';

const QUICK_REASONS = ['Item sold out', 'Kitchen closing soon', 'Too busy right now'];

/**
 * Zomato Partner-style live incoming order popup with instant ACCEPT / REJECT buttons.
 * Appears automatically on any admin screen the moment a paid order arrives.
 */
export function IncomingOrderModal({ order, onClose }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [prepMins, setPrepMins] = useState(15);
  const [rejectMode, setRejectMode] = useState(false);
  const [reason, setReason] = useState('');

  const respond = useMutation({
    mutationFn: ({ action, body }) =>
      apiFetch(`/api/orders/${order._id}/${action}`, { method: 'POST', body }),
    onSuccess: (_d, vars) => {
      queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
      queryClient.invalidateQueries({ queryKey: ['admin-overview'] });
      queryClient.invalidateQueries({ queryKey: ['order', order._id] });
      toast.success(
        vars.action === 'accept'
          ? `Order ${order.orderNumber} accepted!`
          : `Order ${order.orderNumber} rejected & refund initiated.`
      );
      setRejectMode(false);
      setReason('');
      onClose?.();
    },
    onError: (err) => toast.error(err.message || 'Could not update order'),
  });

  if (!order) return null;

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/60 p-3 backdrop-blur-sm sm:items-center">
      <div className="w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-2xl">
        {/* Urgent red header strip */}
        <div className="flex items-center justify-between bg-brand-500 px-5 py-4 text-white">
          <div className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 animate-bounce items-center justify-center rounded-2xl bg-white/20">
              <BellRing className="h-5 w-5" />
            </span>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-white/85">
                New Paid Order
              </p>
              <h2 className="font-display text-2xl font-extrabold leading-none">
                {order.orderNumber}
              </h2>
            </div>
          </div>
          <p className="font-display text-2xl font-extrabold">{formatINR(order.totalAmount)}</p>
        </div>

        <div className="space-y-4 p-5">
          {/* Customer */}
          <div className="rounded-2xl bg-[#F8F8F8] p-3.5">
            <p className="text-base font-bold text-[#1C1C1C]">{order.customerSnapshot?.fullName}</p>
            <p className="mt-0.5 flex items-center gap-1 text-xs font-medium text-[#555555]">
              <MapPin className="h-3.5 w-3.5 text-brand-500" />
              {order.customerSnapshot?.hostelName} · Room {order.customerSnapshot?.roomNumber}
            </p>
          </div>

          {/* Items */}
          <ul className="max-h-40 space-y-1.5 overflow-y-auto px-1 text-sm">
            {(order.items || []).map((i, idx) => (
              <li key={idx} className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 font-semibold text-[#1C1C1C]">
                  <VegBadge isVeg={i.isVeg} />
                  {i.quantity}× {i.name}
                </span>
                <span className="font-bold text-[#555555]">{formatINR(i.lineTotal)}</span>
              </li>
            ))}
          </ul>

          {order.notes && (
            <p className="rounded-xl bg-brand-50 px-3 py-2 text-xs font-semibold text-brand-700">
              Note: {order.notes}
            </p>
          )}

          {!rejectMode ? (
            <>
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-[#696969]">ETA:</span>
                {[10, 15, 20, 25].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setPrepMins(m)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-bold ${
                      prepMins === m ? 'bg-[#1C1C1C] text-white' : 'bg-[#F0F0F0] text-[#555555]'
                    }`}
                  >
                    {m}m
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-3 pt-1">
                <Button
                  size="xl"
                  variant="outline"
                  className="border-brand-300 text-brand-600 hover:bg-brand-50"
                  onClick={() => setRejectMode(true)}
                >
                  <X className="h-5 w-5" />
                  Reject
                </Button>
                <Button
                  size="xl"
                  variant="success"
                  loading={respond.isPending}
                  onClick={() =>
                    respond.mutate({
                      action: 'accept',
                      body: { estimatedPrepMinutes: prepMins },
                    })
                  }
                >
                  <Check className="h-5 w-5" />
                  Accept
                </Button>
              </div>
            </>
          ) : (
            <div className="space-y-2.5 pt-1">
              <p className="text-xs font-bold text-brand-600">Select reason (triggers full refund):</p>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_REASONS.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setReason(r)}
                    className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                      reason === r
                        ? 'border-brand-500 bg-brand-50 text-brand-600'
                        : 'border-[#E5E5E5] bg-white text-[#555555]'
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
              <input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Or type reason..."
                className="h-10 w-full rounded-xl border border-[#E0E0E0] px-3 text-sm focus:border-brand-500 focus:outline-none"
              />
              <div className="grid grid-cols-2 gap-2.5">
                <Button variant="outline" onClick={() => setRejectMode(false)}>
                  Back
                </Button>
                <Button
                  variant="danger"
                  loading={respond.isPending}
                  disabled={reason.trim().length < 2}
                  onClick={() =>
                    respond.mutate({
                      action: 'reject',
                      body: { reason: reason.trim() },
                    })
                  }
                >
                  Confirm Reject
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
