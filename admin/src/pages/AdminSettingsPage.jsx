import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  BellOff,
  Send,
  Trash2,
  Clock,
  PauseCircle,
  PlayCircle,
  Volume2,
  ChevronDown,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import { apiFetch } from '../services/api.js';
import {
  disablePushNotifications,
  enablePushNotifications,
  getPushStatus,
  isIosDevice,
  isStandalonePwa,
} from '../services/push.js';
import { playNewOrderChime } from '../services/sound.js';
import { useToast } from '../context/ToastContext.jsx';
import { Badge, Button, Card, Input, Textarea } from '../components/ui/index.jsx';
import { formatDateTimeShort } from '../utils/format.js';

const PUSH_STATUS_LABEL = {
  loading: { label: 'Checking...', tone: 'slate' },
  enabled: { label: 'ON', tone: 'emerald' },
  prompt: { label: 'Ready to Turn ON', tone: 'amber' },
  denied: { label: 'Blocked in Browser', tone: 'rose' },
  unsupported: { label: 'Not Supported', tone: 'rose' },
  not_configured: { label: 'Needs Server Setup', tone: 'slate' },
  error: { label: 'Error', tone: 'rose' },
};

export function AdminSettingsPage() {
  const queryClient = useQueryClient();
  const toast = useToast();

  const [pushState, setPushState] = useState('loading');
  const [deviceLabel, setDeviceLabel] = useState('');
  const [pushBusy, setPushBusy] = useState(false);

  const [form, setForm] = useState({
    openTime: '18:30',
    closeTime: '02:00',
    isPaused: false,
    pauseMessage: 'Kitchen is taking a short break. Back soon!',
    forceOpenOverride: false,
    defaultPrepTimeMinutes: 15,
    maxActiveOrders: 40,
    packagingFee: 0,
    deliveryFee: 0,
    holidaysText: '',
  });

  const settingsQuery = useQuery({
    queryKey: ['admin-settings'],
    queryFn: () => apiFetch('/api/admin/settings'),
  });

  const devicesQuery = useQuery({
    queryKey: ['push-devices'],
    queryFn: () => apiFetch('/api/notifications/devices'),
  });

  useEffect(() => {
    getPushStatus().then((r) => setPushState(r.state));
  }, []);

  useEffect(() => {
    const s = settingsQuery.data?.settings;
    if (s) {
      setForm({
        openTime: s.openTime || '18:30',
        closeTime: s.closeTime || '02:00',
        isPaused: Boolean(s.isPaused),
        pauseMessage: s.pauseMessage || '',
        forceOpenOverride: Boolean(s.forceOpenOverride),
        defaultPrepTimeMinutes: s.defaultPrepTimeMinutes || 15,
        maxActiveOrders: s.maxActiveOrders || 40,
        packagingFee: s.packagingFee || 0,
        deliveryFee: s.deliveryFee || 0,
        holidaysText: (s.holidays || []).join(', '),
      });
    }
  }, [settingsQuery.data?.settings]);

  const saveSettings = useMutation({
    mutationFn: (override = null) => {
      const target = override ? { ...form, ...override } : form;
      return apiFetch('/api/admin/settings', {
        method: 'PATCH',
        body: {
          openTime: target.openTime,
          closeTime: target.closeTime,
          isPaused: target.isPaused,
          pauseMessage: target.pauseMessage,
          forceOpenOverride: target.forceOpenOverride,
          defaultPrepTimeMinutes: Number(target.defaultPrepTimeMinutes),
          maxActiveOrders: Number(target.maxActiveOrders),
          packagingFee: Number(target.packagingFee),
          deliveryFee: Number(target.deliveryFee),
          holidays: target.holidaysText
            .split(',')
            .map((d) => d.trim())
            .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)),
        },
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-settings'] });
      queryClient.invalidateQueries({ queryKey: ['canteen-status'] });
      queryClient.invalidateQueries({ queryKey: ['admin-overview'] });
      toast.success('Saved! Students see the update instantly.');
    },
    onError: (err) => toast.error(err.message),
  });

  const testPush = useMutation({
    mutationFn: () => apiFetch('/api/notifications/test', { method: 'POST' }),
    onSuccess: (res) => {
      const okCount = (res.results || []).filter((r) => r.ok).length;
      toast.success(`Test alert sent to ${okCount}/${res.results.length} phone(s)!`);
      devicesQuery.refetch();
    },
    onError: (err) => toast.error(err.message),
  });

  const deleteDevice = useMutation({
    mutationFn: (id) => apiFetch(`/api/notifications/devices/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      devicesQuery.refetch();
      toast.info('Device removed');
    },
  });

  const handleEnablePush = async () => {
    setPushBusy(true);
    try {
      await enablePushNotifications(deviceLabel);
      setPushState('enabled');
      devicesQuery.refetch();
      toast.success('Order alerts turned ON for this device!');
    } catch (err) {
      toast.error(err.message);
      const st = await getPushStatus();
      setPushState(st.state);
    } finally {
      setPushBusy(false);
    }
  };

  const handleDisablePush = async () => {
    setPushBusy(true);
    try {
      await disablePushNotifications();
      setPushState('prompt');
      devicesQuery.refetch();
      toast.info('Alerts turned off for this browser.');
    } finally {
      setPushBusy(false);
    }
  };

  const togglePauseQuick = () => {
    const nextPaused = !form.isPaused;
    setForm((f) => ({ ...f, isPaused: nextPaused }));
    saveSettings.mutate({ isPaused: nextPaused });
  };

  const pushMeta = PUSH_STATUS_LABEL[pushState] || PUSH_STATUS_LABEL.loading;
  const liveStatus = settingsQuery.data?.status;
  const isOpenNow = liveStatus?.status === 'OPEN';

  return (
    <div className="mx-auto max-w-2xl space-y-4 pb-10">
      <div>
        <h1 className="font-display text-2xl font-extrabold text-[#1C1C1C]">Settings</h1>
        <p className="text-sm text-[#696969]">Shop status, order sound, phone alerts & timings.</p>
      </div>

      {/* 1. BIG ONE-TAP SHOP STATUS CARD */}
      <Card className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span
                className={`h-2.5 w-2.5 rounded-full ${
                  isOpenNow ? 'bg-zgreen-600 animate-pulse' : 'bg-brand-500'
                }`}
              />
              <h2 className="text-lg font-extrabold text-[#1C1C1C]">
                {form.isPaused ? 'Orders Paused' : isOpenNow ? 'Shop is OPEN' : 'Shop is CLOSED'}
              </h2>
            </div>
            <p className="text-xs text-[#696969]">
              {form.isPaused
                ? 'Students cannot place new orders right now.'
                : `Normal timings: ${liveStatus?.hoursLabel || '6:30 PM–2:00 AM'}`}
            </p>
          </div>

          <Button
            size="lg"
            variant={form.isPaused ? 'success' : 'primary'}
            loading={saveSettings.isPending}
            onClick={togglePauseQuick}
          >
            {form.isPaused ? (
              <>
                <PlayCircle className="h-5 w-5" />
                Resume Orders
              </>
            ) : (
              <>
                <PauseCircle className="h-5 w-5" />
                Pause Orders
              </>
            )}
          </Button>
        </div>

        {form.isPaused && (
          <div className="mt-4">
            <Textarea
              label="Message shown to students while paused"
              rows={2}
              value={form.pauseMessage}
              onChange={(e) => setForm({ ...form, pauseMessage: e.target.value })}
            />
          </div>
        )}

        <label className="mt-4 flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-[#EFEFEF] bg-[#FAFAFA] px-3.5 py-3">
          <div>
            <p className="flex items-center gap-1.5 text-sm font-bold text-[#1C1C1C]">
              <Sparkles className="h-4 w-4 text-brand-500" />
              Keep Open Outside Normal Hours
            </p>
            <p className="text-xs text-[#696969]">Useful for exam nights or daytime testing.</p>
          </div>
          <input
            type="checkbox"
            checked={form.forceOpenOverride}
            onChange={(e) => {
              const next = e.target.checked;
              setForm((f) => ({ ...f, forceOpenOverride: next }));
              saveSettings.mutate({ forceOpenOverride: next });
            }}
            className="h-5 w-5 accent-brand-500"
          />
        </label>
      </Card>

      {/* 2. SIMPLE ORDER ALERTS (SOUND + PHONE PUSH) */}
      <Card className="p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-500">
              <Bell className="h-5 w-5" />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-bold text-[#1C1C1C]">Order Alerts</h2>
                <Badge tone={pushMeta.tone}>{pushMeta.label}</Badge>
              </div>
              <p className="mt-0.5 text-xs text-[#696969]">
                Get a bell sound when open, and a phone notification even if the tab is closed.
              </p>
            </div>
          </div>

          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              playNewOrderChime({ force: true });
              toast.info('Bell sound played!');
            }}
          >
            <Volume2 className="h-4 w-4" />
            Test Sound
          </Button>
        </div>

        {isIosDevice() && !isStandalonePwa() && (
          <div className="space-y-1.5 rounded-2xl border border-brand-200 bg-brand-50 p-4 text-xs text-[#1C1C1C]">
            <p className="flex items-center gap-1.5 text-sm font-extrabold text-brand-600">
              <Smartphone className="h-4.5 w-4.5" />
              iPhone par sirf 1 baar install karo (phir lifetime ON!)
            </p>
            <p className="text-[#4F4F4F]">
              iPhone me normal browser tab (Chrome/Safari) ko background push allowed nahi hota. Bas ye 3 steps ek baar karo:
            </p>
            <ol className="list-decimal space-y-1 pl-4 font-semibold text-[#1C1C1C]">
              <li>Ye link <strong>Safari</strong> me kholo (ya upar <strong>Share ↑</strong> icon dabao).</li>
              <li><strong>Add to Home Screen</strong> → <strong>Add</strong> dabao.</li>
              <li>Home Screen wale <strong>Sadda Adda</strong> icon se kholo &amp; yahan <strong>Turn On Notifications</strong> dabao.</li>
            </ol>
          </div>
        )}

        {pushState === 'denied' && (
          <p className="rounded-xl bg-brand-50 px-3 py-2 text-xs font-medium text-brand-700">
            Browser blocked notifications for this site. Click the lock icon in the address bar → Allow Notifications, then reload.
          </p>
        )}

        {pushState === 'not_configured' && (
          <p className="rounded-xl bg-[#F5F5F5] px-3 py-2 text-xs text-[#555555]">
            Server notification keys aren&apos;t loaded yet. Restart the backend server after adding them to <code className="font-semibold">.env</code>.
          </p>
        )}

        <div className="flex flex-wrap items-end gap-2.5">
          <div className="min-w-[180px] flex-1">
            <Input
              label="Phone / Device name (optional)"
              placeholder="e.g. Kitchen Phone"
              value={deviceLabel}
              onChange={(e) => setDeviceLabel(e.target.value)}
            />
          </div>
          {pushState === 'enabled' ? (
            <>
              <Button variant="secondary" loading={testPush.isPending} onClick={() => testPush.mutate()}>
                <Send className="h-4 w-4" />
                Send Test Alert
              </Button>
              <Button variant="outline" loading={pushBusy} onClick={handleDisablePush}>
                <BellOff className="h-4 w-4" />
                Turn Off
              </Button>
            </>
          ) : (
            <Button
              variant="primary"
              loading={pushBusy}
              disabled={['unsupported', 'not_configured', 'denied'].includes(pushState)}
              onClick={handleEnablePush}
            >
              <Bell className="h-4 w-4" />
              Turn On Notifications
            </Button>
          )}
        </div>

        {devicesQuery.data?.devices?.length > 0 && (
          <div className="space-y-2 border-t border-[#F0F0F0] pt-3">
            <p className="text-[11px] font-bold uppercase tracking-wide text-[#828282]">
              Connected Devices ({devicesQuery.data.devices.length})
            </p>
            {devicesQuery.data.devices.map((d) => (
              <div
                key={d._id}
                className="flex items-center justify-between gap-2 rounded-xl border border-[#EFEFEF] bg-[#FAFAFA] px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-[#1C1C1C]">{d.deviceLabel}</span>
                    <Badge tone={d.isActive ? 'emerald' : 'rose'}>
                      {d.isActive ? 'Active' : 'Expired'}
                    </Badge>
                  </div>
                  <p className="text-[#7A7A7A]">
                    {d.lastDeliveredAt
                      ? `Last alert: ${formatDateTimeShort(d.lastDeliveredAt)}`
                      : 'Ready for orders'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => deleteDevice.mutate(d._id)}
                  className="rounded-lg p-1.5 text-[#999999] hover:bg-brand-50 hover:text-brand-600"
                  aria-label="Remove device"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* 3. TIMINGS & CHARGES */}
      <Card className="p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Clock className="h-5 w-5 text-brand-500" />
          <h2 className="font-bold text-[#1C1C1C]">Timings &amp; Charges</h2>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Input
            label="Opens at"
            type="time"
            value={form.openTime}
            onChange={(e) => setForm({ ...form, openTime: e.target.value })}
          />
          <Input
            label="Closes at"
            type="time"
            value={form.closeTime}
            onChange={(e) => setForm({ ...form, closeTime: e.target.value })}
          />
        </div>

        <div className="grid grid-cols-3 gap-3">
          <Input
            label="Prep time (min)"
            type="number"
            min={5}
            max={90}
            value={form.defaultPrepTimeMinutes}
            onChange={(e) => setForm({ ...form, defaultPrepTimeMinutes: e.target.value })}
          />
          <Input
            label="Packing (₹)"
            type="number"
            min={0}
            max={100}
            value={form.packagingFee}
            onChange={(e) => setForm({ ...form, packagingFee: e.target.value })}
          />
          <Input
            label="Delivery (₹)"
            type="number"
            min={0}
            max={100}
            value={form.deliveryFee}
            onChange={(e) => setForm({ ...form, deliveryFee: e.target.value })}
          />
        </div>

        {/* Advanced options tucked away cleanly */}
        <details className="group rounded-xl border border-[#EFEFEF] bg-[#FAFAFA] px-3.5 py-2.5">
          <summary className="flex cursor-pointer list-none items-center justify-between text-xs font-bold text-[#555555]">
            Advanced (Holidays &amp; Max Orders)
            <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" />
          </summary>
          <div className="mt-3 space-y-3">
            <Input
              label="Max active orders at once"
              type="number"
              min={1}
              max={500}
              value={form.maxActiveOrders}
              onChange={(e) => setForm({ ...form, maxActiveOrders: e.target.value })}
            />
            <Input
              label="Closed / Holiday dates (YYYY-MM-DD, comma-separated)"
              placeholder="2026-12-31, 2027-01-26"
              value={form.holidaysText}
              onChange={(e) => setForm({ ...form, holidaysText: e.target.value })}
            />
          </div>
        </details>

        <Button
          size="lg"
          className="w-full"
          loading={saveSettings.isPending}
          onClick={() => saveSettings.mutate()}
        >
          Save Changes
        </Button>
      </Card>
    </div>
  );
}
