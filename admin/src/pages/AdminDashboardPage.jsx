import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Clock,
  Zap,
  BellRing,
  ChevronRight,
  Search,
} from 'lucide-react';
import { apiFetch } from '../services/api.js';
import { useToast } from '../context/ToastContext.jsx';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  Modal,
  Skeleton,
  Textarea,
} from '../components/ui/index.jsx';
import {
  formatINR,
  formatTimeShort,
  ORDER_STATUS_META,
  PAYMENT_STATUS_META,
  timeAgo,
} from '../utils/format.js';

const TABS = [
  { id: 'PAID_AWAITING_ACCEPTANCE', label: 'New', countKey: 'awaitingAcceptance' },
  { id: 'ACCEPTED', label: 'Accepted', countKey: 'accepted' },
  { id: 'PREPARING', label: 'Preparing', countKey: 'preparing' },
  { id: 'READY', label: 'Ready', countKey: 'ready' },
  { id: 'COMPLETED', label: 'Completed', countKey: 'completed' },
  { id: 'REJECTED', label: 'Rejected', countKey: 'rejected' },
];

export function AdminDashboardPage() {
  const queryClient = useQueryClient();
  const toast = useToast();

  const [tab, setTab] = useState('PAID_AWAITING_ACCEPTANCE');
  const [search, setSearch] = useState('');
  const [rejectTarget, setRejectTarget] = useState(null);
  const [rejectReason, setRejectReason] = useState('');
  const [acceptTarget, setAcceptTarget] = useState(null);
  const [prepMins, setPrepMins] = useState('15');
  const [etaTarget, setEtaTarget] = useState(null);

  const overviewQuery = useQuery({
    queryKey: ['admin-overview'],
    queryFn: () => apiFetch('/api/admin/overview'),
    refetchInterval: 15000,
  });

  const ordersQuery = useQuery({
    queryKey: ['admin-orders', tab, search],
    queryFn: () => {
      const qs = new URLSearchParams({ status: tab, limit: '30' });
      if (search.trim()) qs.set('search', search.trim());
      return apiFetch(`/api/orders/admin/list?${qs.toString()}`);
    },
    refetchInterval: 12000,
  });

  const actionMutation = useMutation({
    mutationFn: ({ orderId, action, body = {} }) =>
      apiFetch(`/api/orders/${orderId}/${action}`, {
        method: action === 'eta' ? 'PATCH' : 'POST',
        body,
      }),
    onSuccess: (_data, vars) => {
      queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
      queryClient.invalidateQueries({ queryKey: ['admin-overview'] });
      toast.success(`Order updated (${vars.action})`);
      setAcceptTarget(null);
      setRejectTarget(null);
      setRejectReason('');
      setEtaTarget(null);
    },
    onError: (err) => toast.error(err.message || 'Action failed'),
  });

  const kpis = overviewQuery.data?.kpis || {};
  const status = overviewQuery.data?.canteenStatus;
  const orders = ordersQuery.data?.orders || [];

  return (
    <div className="space-y-4 pb-8">
      {/* Top Action Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-display text-xl font-extrabold text-slate-900 sm:text-2xl">
              Live Kitchen Board
            </h1>
            {status && (
              <Badge tone={status.status === 'OPEN' ? 'emerald' : status.status === 'PAUSED' ? 'amber' : 'rose'}>
                {status.status}
              </Badge>
            )}
          </div>
          <p className="text-xs text-slate-500">
            Session {overviewQuery.data?.serviceDate || '—'} · Avg prep: {kpis.avgPrepMinutes || 15} mins
          </p>
        </div>

        <div className="flex gap-2">
          <Link to="/quick-controls">
            <Button variant="primary" size="sm">
              <Zap className="h-4 w-4" />
              Quick Controls
            </Button>
          </Link>
          <Link to="/settings">
            <Button variant="outline" size="sm">
              <BellRing className="h-4 w-4" />
              Alerts
            </Button>
          </Link>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <Card className="p-3.5">
          <p className="text-xs font-medium text-slate-500">Session Orders</p>
          <p className="mt-1 font-display text-2xl font-extrabold text-slate-900">{kpis.totalOrders ?? '—'}</p>
        </Card>
        <Card className="p-3.5">
          <p className="text-xs font-medium text-slate-500">Captured Revenue</p>
          <p className="mt-1 font-display text-2xl font-extrabold text-emerald-700">
            {kpis.revenueCaptured !== undefined ? formatINR(kpis.revenueCaptured) : '—'}
          </p>
        </Card>
        <Card className="p-3.5 border-brand-200 bg-brand-50/50">
          <p className="text-xs font-medium text-brand-700">Needs Acceptance</p>
          <p className="mt-1 font-display text-2xl font-extrabold text-brand-600">
            {kpis.awaitingAcceptance ?? '—'}
          </p>
        </Card>
        <Card className="p-3.5">
          <p className="text-xs font-medium text-slate-500">Active Kitchen</p>
          <p className="mt-1 font-display text-2xl font-extrabold text-slate-900">
            {(kpis.accepted || 0) + (kpis.preparing || 0) + (kpis.ready || 0)}
          </p>
        </Card>
      </div>

      {/* Tabs + Search */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-0.5">
          {TABS.map((t) => {
            const count = kpis[t.countKey] || 0;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition-colors ${
                  active
                    ? 'bg-brand-500 text-white shadow-sm'
                    : 'border border-[#E5E5E5] bg-white text-[#555555] hover:border-brand-200'
                }`}
              >
                {t.label}
                <span
                  className={`rounded-md px-1.5 py-0.5 text-[10px] font-extrabold ${
                    active ? 'bg-white text-brand-600' : 'bg-[#F5F5F5] text-[#555555]'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative sm:w-60">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Order #, name, hostel..."
            className="h-9 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-xs focus:border-brand-500 focus:outline-none"
          />
        </div>
      </div>

      {/* Order Cards */}
      {ordersQuery.isLoading ? (
        <div className="grid gap-3 md:grid-cols-2">
          {[1, 2].map((i) => (
            <Skeleton key={i} className="h-44 w-full rounded-2xl" />
          ))}
        </div>
      ) : orders.length === 0 ? (
        <EmptyState
          title={`No ${TABS.find((t) => t.id === tab)?.label.toLowerCase()} orders`}
          description={
            tab === 'PAID_AWAITING_ACCEPTANCE'
              ? 'New paid orders appear here instantly (and via push notification even if this tab is closed).'
              : 'Orders in this stage will show up here automatically.'
          }
        />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {orders.map((ord) => {
            const st = ORDER_STATUS_META[ord.status] || { label: ord.status, tone: 'slate' };
            const ps = PAYMENT_STATUS_META[ord.paymentStatus] || { label: ord.paymentStatus, tone: 'slate' };
            return (
              <Card
                key={ord._id}
                className={`p-4 ${
                  ord.availabilityConflictOnCapture
                    ? 'border-rose-300 ring-1 ring-rose-200'
                    : ord.status === 'PAID_AWAITING_ACCEPTANCE'
                    ? 'border-brand-200'
                    : ''
                }`}
              >
                {ord.availabilityConflictOnCapture && (
                  <div className="mb-2.5 flex items-center gap-1.5 rounded-xl bg-rose-50 px-2.5 py-1.5 text-xs font-bold text-rose-700">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    Conflict: {ord.availabilityConflictItems?.join(', ')} went Sold Out during payment!
                  </div>
                )}

                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-display text-lg font-extrabold text-slate-900">
                        {ord.orderNumber || '—'}
                      </span>
                      <Badge tone={st.tone}>{st.label}</Badge>
                      <Badge tone={ps.tone}>{ps.label}</Badge>
                    </div>
                    <p className="mt-1 text-sm font-bold text-slate-800">
                      {ord.customerSnapshot.fullName}
                    </p>
                    <p className="text-xs text-slate-500">
                      {ord.customerSnapshot.hostelName} · Room {ord.customerSnapshot.roomNumber} · {timeAgo(ord.paidAt || ord.createdAt)} ({formatTimeShort(ord.paidAt || ord.createdAt)})
                    </p>
                  </div>
                  <p className="text-lg font-extrabold text-slate-900">{formatINR(ord.totalAmount)}</p>
                </div>

                <ul className="mt-3 space-y-1 rounded-xl bg-slate-50 p-2.5 text-sm">
                  {ord.items.map((i, idx) => (
                    <li key={idx} className="flex justify-between">
                      <span className="font-semibold text-slate-800">
                        {i.quantity}× {i.name}
                      </span>
                      <span className="text-slate-500">{formatINR(i.lineTotal)}</span>
                    </li>
                  ))}
                </ul>

                {ord.notes && (
                  <p className="mt-2 rounded-lg bg-brand-50 px-2.5 py-1 text-xs font-medium text-amber-900">
                    Note: {ord.notes}
                  </p>
                )}

                {ord.estimatedPrepMinutes && ['ACCEPTED', 'PREPARING'].includes(ord.status) && (
                  <p className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-slate-600">
                    <Clock className="h-3.5 w-3.5 text-brand-500" />
                    ETA: ~{ord.estimatedPrepMinutes} mins
                  </p>
                )}

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                  <div className="flex flex-wrap gap-2">
                    {ord.status === 'PAID_AWAITING_ACCEPTANCE' && (
                      <>
                        <Button
                          size="sm"
                          variant="success"
                          onClick={() => {
                            setAcceptTarget(ord);
                            setPrepMins(String(Math.max(...ord.items.map((i) => i.prepTimeMinutes || 15))));
                          }}
                        >
                          Accept
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => {
                            setRejectTarget(ord);
                            setRejectReason(
                              ord.availabilityConflictOnCapture
                                ? `${ord.availabilityConflictItems?.join(', ')} sold out`
                                : ''
                            );
                          }}
                        >
                          Reject
                        </Button>
                      </>
                    )}
                    {ord.status === 'ACCEPTED' && (
                      <>
                        <Button
                          size="sm"
                          variant="primary"
                          loading={actionMutation.isPending}
                          onClick={() => actionMutation.mutate({ orderId: ord._id, action: 'preparing' })}
                        >
                          Start Preparing
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setEtaTarget(ord);
                            setPrepMins(String(ord.estimatedPrepMinutes || 15));
                          }}
                        >
                          Update ETA
                        </Button>
                      </>
                    )}
                    {ord.status === 'PREPARING' && (
                      <>
                        <Button
                          size="sm"
                          variant="success"
                          loading={actionMutation.isPending}
                          onClick={() => actionMutation.mutate({ orderId: ord._id, action: 'ready' })}
                        >
                          Mark Ready
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setEtaTarget(ord);
                            setPrepMins(String(ord.estimatedPrepMinutes || 15));
                          }}
                        >
                          ETA
                        </Button>
                      </>
                    )}
                    {ord.status === 'READY' && (
                      <Button
                        size="sm"
                        variant="dark"
                        loading={actionMutation.isPending}
                        onClick={() => actionMutation.mutate({ orderId: ord._id, action: 'complete' })}
                      >
                        Mark Completed
                      </Button>
                    )}
                  </div>

                  <Link
                    to={`/orders/${ord._id}`}
                    className="inline-flex items-center gap-0.5 text-xs font-bold text-slate-600 hover:text-slate-900"
                  >
                    Details
                    <ChevronRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Accept Order Modal */}
      <Modal
        open={Boolean(acceptTarget)}
        onClose={() => setAcceptTarget(null)}
        title={`Accept ${acceptTarget?.orderNumber || ''}`}
      >
        <div className="space-y-4">
          <Input
            label="Estimated preparation time (minutes)"
            type="number"
            min={1}
            max={180}
            value={prepMins}
            onChange={(e) => setPrepMins(e.target.value)}
          />
          <div className="flex flex-wrap gap-2">
            {[10, 15, 20, 25, 30].map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setPrepMins(String(m))}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                  Number(prepMins) === m ? 'bg-brand-500 text-white' : 'bg-slate-100 text-slate-700'
                }`}
              >
                {m}m
              </button>
            ))}
          </div>
          <Button
            className="w-full"
            variant="success"
            loading={actionMutation.isPending}
            onClick={() =>
              actionMutation.mutate({
                orderId: acceptTarget._id,
                action: 'accept',
                body: { estimatedPrepMinutes: Number(prepMins) || 15 },
              })
            }
          >
            Confirm Acceptance
          </Button>
        </div>
      </Modal>

      {/* Reject Order Modal */}
      <Modal
        open={Boolean(rejectTarget)}
        onClose={() => setRejectTarget(null)}
        title={`Reject ${rejectTarget?.orderNumber || ''} & Refund`}
      >
        <div className="space-y-4">
          <p className="text-xs text-slate-600">
            Rejecting a captured order automatically initiates a full refund of{' '}
            <strong>{formatINR(rejectTarget?.totalAmount)}</strong> via Razorpay.
          </p>
          <Textarea
            label="Reason for rejection"
            rows={2}
            placeholder="e.g. Chowmein Roll just sold out"
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
          />
          <Button
            className="w-full"
            variant="danger"
            loading={actionMutation.isPending}
            disabled={rejectReason.trim().length < 2}
            onClick={() =>
              actionMutation.mutate({
                orderId: rejectTarget._id,
                action: 'reject',
                body: { reason: rejectReason.trim() },
              })
            }
          >
            Reject & Initiate Full Refund
          </Button>
        </div>
      </Modal>

      {/* ETA Update Modal */}
      <Modal
        open={Boolean(etaTarget)}
        onClose={() => setEtaTarget(null)}
        title={`Update ETA · ${etaTarget?.orderNumber || ''}`}
      >
        <div className="space-y-4">
          <Input
            label="Remaining preparation time (minutes)"
            type="number"
            min={1}
            max={180}
            value={prepMins}
            onChange={(e) => setPrepMins(e.target.value)}
          />
          <Button
            className="w-full"
            loading={actionMutation.isPending}
            onClick={() =>
              actionMutation.mutate({
                orderId: etaTarget._id,
                action: 'eta',
                body: { estimatedPrepMinutes: Number(prepMins) || 15 },
              })
            }
          >
            Update ETA
          </Button>
        </div>
      </Modal>
    </div>
  );
}
