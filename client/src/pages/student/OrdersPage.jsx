import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { ReceiptText, RotateCcw, ChevronRight } from 'lucide-react';
import { apiFetch } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useCart } from '../../context/CartContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { Badge, Button, Card, EmptyState, Skeleton } from '../../components/ui/index.jsx';
import {
  formatDateTimeShort,
  formatINR,
  ORDER_STATUS_META,
  PAYMENT_STATUS_META,
} from '../../utils/format.js';

export function OrdersPage() {
  const { isAuthenticated } = useAuth();
  const { replaceWithOrderItems } = useCart();
  const toast = useToast();
  const navigate = useNavigate();

  const ordersQuery = useQuery({
    queryKey: ['orders', 'my'],
    queryFn: () => apiFetch('/api/orders/my?limit=30'),
    enabled: isAuthenticated,
  });

  if (!isAuthenticated) {
    return (
      <div className="py-8">
        <EmptyState
          icon={ReceiptText}
          title="Sign in to view your orders"
          description="Track live preparation updates and reorder late-night favourites."
          action={
            <Link to="/auth?next=/orders">
              <Button>Sign In</Button>
            </Link>
          }
        />
      </div>
    );
  }

  const handleReorder = async (order) => {
    try {
      const menu = await apiFetch('/api/menu');
      replaceWithOrderItems(order.items, menu.items);
      toast.success('Available items added to your cart.');
      navigate('/cart');
    } catch {
      toast.error('Could not check live menu availability for reorder.');
    }
  };

  const orders = ordersQuery.data?.orders || [];

  return (
    <div className="space-y-4 pb-8">
      <h1 className="font-display text-2xl font-extrabold text-slate-900">My Orders</h1>

      {ordersQuery.isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-28 w-full rounded-2xl" />
          ))}
        </div>
      ) : orders.length === 0 ? (
        <EmptyState
          icon={ReceiptText}
          title="No orders yet"
          description="Once you place an order, you can track it live right here."
          action={
            <Link to="/">
              <Button>Order Now</Button>
            </Link>
          }
        />
      ) : (
        <div className="space-y-3">
          {orders.map((ord) => {
            const st = ORDER_STATUS_META[ord.status] || { label: ord.status, tone: 'slate' };
            const ps = PAYMENT_STATUS_META[ord.paymentStatus] || { label: ord.paymentStatus, tone: 'slate' };
            return (
              <Card key={ord._id} className="p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-display text-base font-extrabold text-slate-900">
                        {ord.orderNumber || 'Pending Payment'}
                      </span>
                      <Badge tone={st.tone}>{st.label}</Badge>
                      <Badge tone={ps.tone}>{ps.label}</Badge>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">{formatDateTimeShort(ord.createdAt)}</p>
                  </div>
                  <p className="text-base font-extrabold text-slate-900">{formatINR(ord.totalAmount)}</p>
                </div>

                <p className="mt-2.5 text-sm text-slate-700">
                  {ord.items.map((i) => `${i.quantity}x ${i.name}`).join(', ')}
                </p>

                <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
                  <button
                    type="button"
                    onClick={() => handleReorder(ord)}
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-brand-500 hover:text-brand-600"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reorder
                  </button>
                  <Link
                    to={`/orders/${ord._id}`}
                    className="inline-flex items-center gap-1 text-xs font-bold text-slate-900 hover:underline"
                  >
                    Track & Details
                    <ChevronRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
