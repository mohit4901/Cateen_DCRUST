import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  Minus,
  Plus,
  ShoppingBag,
  Trash2,
  ShieldCheck,
  Clock,
} from 'lucide-react';
import { useCart } from '../../context/CartContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { apiFetch } from '../../services/api.js';
import { loadRazorpayScript } from '../../services/razorpay.js';
import {
  Button,
  Card,
  EmptyState,
  Input,
  Textarea,
  VegBadge,
} from '../../components/ui/index.jsx';
import { formatINR } from '../../utils/format.js';

const checkoutFormSchema = z.object({
  fullName: z.string().trim().min(2, 'Enter your full name'),
  hostelName: z.string().trim().min(2, 'Enter your hostel name'),
  roomNumber: z.string().trim().min(1, 'Enter your room number'),
  notes: z.string().trim().max(250).optional(),
});

export function CartCheckoutPage() {
  const {
    items,
    subtotal,
    hasUnavailable,
    unavailableLines,
    addItem,
    decrementItem,
    removeItem,
    clearCart,
    reconcileWithMenu,
  } = useCart();
  const { user, isAuthenticated } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [submitting, setSubmitting] = useState(false);
  const idempotencyKeyRef = useRef(null);

  const statusQuery = useQuery({
    queryKey: ['canteen-status'],
    queryFn: () => apiFetch('/api/admin/public/status'),
    staleTime: 10000,
  });

  // Always reconcile cart against live menu snapshot when entering checkout
  const availQuery = useQuery({
    queryKey: ['menu-availability-check'],
    queryFn: () => apiFetch('/api/menu'),
    staleTime: 0,
  });

  useEffect(() => {
    if (availQuery.data?.items) {
      reconcileWithMenu(availQuery.data.items);
    }
  }, [availQuery.data?.items, reconcileWithMenu]);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(checkoutFormSchema),
    defaultValues: {
      fullName: user?.fullName || '',
      hostelName: user?.hostelName || '',
      roomNumber: user?.roomNumber || '',
      notes: '',
    },
  });

  useEffect(() => {
    if (user) {
      reset({
        fullName: user.fullName || '',
        hostelName: user.hostelName || '',
        roomNumber: user.roomNumber || '',
        notes: '',
      });
    }
  }, [user, reset]);

  const packagingFee = Number(statusQuery.data?.packagingFee || 0);
  const deliveryFee = Number(statusQuery.data?.deliveryFee || 0);
  const totalPayable = useMemo(
    () => Math.round((subtotal + packagingFee + deliveryFee) * 100) / 100,
    [subtotal, packagingFee, deliveryFee]
  );

  const canteenStatus = statusQuery.data?.status;
  const isClosed = canteenStatus && !canteenStatus.acceptingOrders;

  const onSubmit = async (values) => {
    if (!isAuthenticated) {
      toast.info('Please sign in to place your order');
      navigate('/auth?next=/cart');
      return;
    }
    if (hasUnavailable) {
      toast.error('Remove unavailable items before proceeding to payment.');
      return;
    }

    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = `chk-${crypto.randomUUID ? crypto.randomUUID() : Date.now()}`;
    }

    setSubmitting(true);
    try {
      const checkoutRes = await apiFetch('/api/orders/checkout', {
        method: 'POST',
        body: {
          items: items.map((i) => ({ menuItemId: i.menuItemId, quantity: i.quantity })),
          customer: {
            fullName: values.fullName,
            hostelName: values.hostelName,
            roomNumber: values.roomNumber,
          },
          notes: values.notes || '',
          idempotencyKey: idempotencyKeyRef.current,
        },
      });

      if (checkoutRes.alreadyPaid) {
        clearCart();
        idempotencyKeyRef.current = null;
        navigate(`/orders/${checkoutRes.order._id}?paid=1`);
        return;
      }

      const loaded = await loadRazorpayScript();
      if (!loaded || !window.Razorpay) {
        throw new Error('Could not load Razorpay Checkout. Check your internet connection.');
      }

      const { order, razorpay } = checkoutRes;
      const options = {
        key: razorpay.keyId,
        amount: razorpay.amountPaise,
        currency: razorpay.currency,
        name: 'Sadda Adda',
        description: `Order for ${values.hostelName} · Room ${values.roomNumber}`,
        order_id: razorpay.orderId,
        prefill: {
          name: values.fullName,
          contact: user?.mobile || '',
          email: user?.email || undefined,
        },
        theme: { color: '#E23744' },
        handler: async (response) => {
          try {
            const verify = await apiFetch('/api/payments/verify', {
              method: 'POST',
              body: {
                orderId: order._id,
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
              },
            });
            clearCart();
            idempotencyKeyRef.current = null;
            if (verify.captured) {
              toast.success('Payment verified! Waiting for canteen acceptance.');
            } else {
              toast.info('Payment authorized. Confirming capture...');
            }
            navigate(`/orders/${order._id}?paid=1`);
          } catch (err) {
            toast.error(err.message || 'Payment verification failed. Check My Orders.');
            navigate(`/orders/${order._id}`);
          }
        },
        modal: {
          ondismiss: () => {
            setSubmitting(false);
            toast.info('Payment cancelled. Your order has not been sent to the kitchen.');
          },
        },
      };

      const rzp = new window.Razorpay(options);
      rzp.on('payment.failed', (resp) => {
        setSubmitting(false);
        toast.error(resp?.error?.description || 'Payment failed. Please try again.');
      });
      rzp.open();
    } catch (err) {
      if (err.code === 'ITEMS_UNAVAILABLE') {
        availQuery.refetch();
      }
      if (err.code === 'RAZORPAY_NOT_CONFIGURED' || err.code === 'ITEMS_UNAVAILABLE' || err.code === 'CANTEEN_CLOSED') {
        idempotencyKeyRef.current = null;
      }
      toast.error(err.message || 'Could not initiate checkout.');
      setSubmitting(false);
    }
  };

  if (items.length === 0) {
    return (
      <div className="py-8">
        <EmptyState
          icon={ShoppingBag}
          title="Your cart is empty"
          description="Add hot Maggi, rolls, fries, or cold coffee from the Night Canteen menu."
          action={
            <Link to="/">
              <Button>Browse Menu</Button>
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-4 pb-8">
      <div className="flex items-center justify-between">
        <h1 className="font-display text-2xl font-extrabold text-slate-900">Your Cart</h1>
        <button
          type="button"
          onClick={clearCart}
          className="text-xs font-semibold text-rose-600 hover:underline"
        >
          Clear cart
        </button>
      </div>

      {isClosed && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-brand-200 bg-brand-50 p-3.5 text-sm text-amber-900">
          <Clock className="mt-0.5 h-5 w-5 shrink-0 text-brand-500" />
          <div>
            <p className="font-bold">Canteen is currently {canteenStatus.status.toLowerCase()}</p>
            <p className="text-xs text-brand-700">{canteenStatus.reason}</p>
          </div>
        </div>
      )}

      {hasUnavailable && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-rose-300 bg-rose-50 p-3.5 text-sm text-rose-900">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
          <div>
            <p className="font-bold">Some items just went unavailable</p>
            <p className="text-xs text-rose-700">
              Please remove {unavailableLines.map((l) => l.name).join(', ')} to continue.
            </p>
          </div>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-5">
        {/* Cart Lines */}
        <div className="space-y-3 lg:col-span-3">
          <Card className="divide-y divide-slate-100 p-4">
            {items.map((line) => {
              const unavailable = line.availability !== 'AVAILABLE';
              return (
                <div key={line.menuItemId} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <VegBadge isVeg={line.isVeg} />
                      <p className={`truncate font-bold ${unavailable ? 'text-rose-700 line-through' : 'text-slate-900'}`}>
                        {line.name}
                      </p>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {formatINR(line.price)} each
                      {unavailable && (
                        <span className="ml-2 font-bold text-rose-600">
                          • {line.availability === 'SOLD_OUT' ? 'Sold Out' : 'Paused'}
                        </span>
                      )}
                    </p>
                  </div>

                  <div className="flex items-center gap-2.5">
                    {!unavailable && (
                      <div className="inline-flex h-8 items-center rounded-xl border border-slate-200 bg-slate-50">
                        <button
                          type="button"
                          onClick={() => decrementItem(line.menuItemId)}
                          className="flex h-8 w-7 items-center justify-center text-slate-700"
                          aria-label="Decrease quantity"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="min-w-5 text-center text-xs font-extrabold">{line.quantity}</span>
                        <button
                          type="button"
                          onClick={() =>
                            addItem({
                              _id: line.menuItemId,
                              name: line.name,
                              price: line.price,
                              isVeg: line.isVeg,
                              availability: line.availability,
                              availabilityVersion: line.availabilityVersion,
                            })
                          }
                          className="flex h-8 w-7 items-center justify-center text-slate-700"
                          aria-label="Increase quantity"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                    <p className="w-14 text-right text-sm font-extrabold text-slate-900">
                      {formatINR(line.price * line.quantity)}
                    </p>
                    <button
                      type="button"
                      onClick={() => removeItem(line.menuItemId)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      aria-label={`Remove ${line.name}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </Card>

          <Card className="space-y-2 p-4 text-sm">
            <h2 className="font-bold text-slate-900">Bill Summary</h2>
            <div className="flex justify-between text-slate-600">
              <span>Item subtotal</span>
              <span>{formatINR(subtotal)}</span>
            </div>
            {packagingFee > 0 && (
              <div className="flex justify-between text-slate-600">
                <span>Packaging fee</span>
                <span>{formatINR(packagingFee)}</span>
              </div>
            )}
            {deliveryFee > 0 && (
              <div className="flex justify-between text-slate-600">
                <span>Delivery fee</span>
                <span>{formatINR(deliveryFee)}</span>
              </div>
            )}
            <div className="flex justify-between border-t border-slate-100 pt-2 text-base font-extrabold text-slate-900">
              <span>Estimated Total</span>
              <span>{formatINR(totalPayable)}</span>
            </div>
            <p className="flex items-center gap-1.5 pt-1 text-[11px] text-slate-500">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
              Final prices and item availability are re-verified on the server before payment.
            </p>
          </Card>
        </div>

        {/* Checkout Details */}
        <Card className="p-4 lg:col-span-2">
          <h2 className="mb-3 font-bold text-slate-900">Delivery / Pickup Details</h2>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-3">
            <Input label="Student name" placeholder="e.g. Neha Kumari" error={errors.fullName?.message} {...register('fullName')} />
            <Input
              label="Hostel name"
              list="hostel-options"
              placeholder="e.g. Gargi Hostel"
              error={errors.hostelName?.message}
              {...register('hostelName')}
            />
            <datalist id="hostel-options">
              {(statusQuery.data?.hostels || []).map((h) => (
                <option key={h} value={h} />
              ))}
            </datalist>
            <Input label="Room number" placeholder="e.g. 204" error={errors.roomNumber?.message} {...register('roomNumber')} />
            <Textarea
              label="Order notes (optional)"
              rows={2}
              placeholder="Extra spicy, less cheese, call on arrival..."
              error={errors.notes?.message}
              {...register('notes')}
            />

            <Button
              type="submit"
              size="lg"
              className="mt-2 w-full"
              loading={submitting}
              disabled={hasUnavailable || isClosed}
            >
              {isAuthenticated
                ? `Pay ${formatINR(totalPayable)} with Razorpay`
                : 'Sign In to Checkout'}
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
}
