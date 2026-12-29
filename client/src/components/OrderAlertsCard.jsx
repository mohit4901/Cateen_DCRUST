import React, { useEffect, useState } from 'react';
import { Bell, CheckCircle2, Smartphone } from 'lucide-react';
import {
  enablePushNotifications,
  getPushStatus,
  isIosDevice,
  isStandalonePwa,
} from '../services/push.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { Button, Card } from './ui/index.jsx';

/**
 * Clean one-time student notification prompt (Zomato White + Red).
 * Once turned ON on a device, stays ON permanently and shows a subtle green confirmation pill.
 */
export function OrderAlertsCard({ compact = false }) {
  const { user, isAuthenticated } = useAuth();
  const toast = useToast();
  const [state, setState] = useState('loading');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (isAuthenticated) {
      getPushStatus().then((r) => setState(r.state));
    }
  }, [isAuthenticated]);

  if (!isAuthenticated || state === 'loading' || state === 'not_configured') return null;

  if (state === 'enabled') {
    return (
      <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-zgreen-50 px-3.5 py-2.5 text-xs font-semibold text-zgreen-700">
        <CheckCircle2 className="h-4 w-4 shrink-0" />
        Phone alerts are ON — we&apos;ll notify you when your order is accepted &amp; ready (even if closed).
      </div>
    );
  }

  const handleTurnOn = async () => {
    setBusy(true);
    try {
      await enablePushNotifications(`${user?.fullName || 'Student'}'s Phone`);
      setState('enabled');
      toast.success('Order alerts ON! We will notify you live.');
    } catch (err) {
      toast.error(err.message);
      const st = await getPushStatus();
      setState(st.state);
    } finally {
      setBusy(false);
    }
  };

  if (isIosDevice() && !isStandalonePwa()) {
    return (
      <Card className="border-brand-200 bg-brand-50 p-3.5 text-xs text-[#1C1C1C]">
        <p className="flex items-center gap-1.5 font-bold text-brand-600">
          <Smartphone className="h-4 w-4" />
          Get alerts on iPhone even when closed
        </p>
        <p className="mt-1 text-[#4F4F4F]">
          Tap <strong>Share ↑</strong> → <strong>Add to Home Screen</strong>, open Sadda Adda from there, and tap <strong>Turn On Alerts</strong> once.
        </p>
      </Card>
    );
  }

  if (state === 'denied') {
    return (
      <p className="rounded-xl bg-[#F5F5F5] px-3 py-2 text-xs text-[#696969]">
        Notifications are blocked in browser settings. Enable them from the address bar lock icon to get ready-for-pickup alerts.
      </p>
    );
  }

  if (state === 'unsupported') return null;

  return (
    <Card className={`flex flex-wrap items-center justify-between gap-3 border-brand-100 bg-brand-50/60 ${compact ? 'p-3.5' : 'p-4'}`}>
      <div className="flex items-start gap-2.5">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-500 text-white">
          <Bell className="h-4 w-4" />
        </span>
        <div>
          <p className="text-sm font-bold text-[#1C1C1C]">Turn On Order Alerts (1-time)</p>
          <p className="text-xs text-[#555555]">
            No need to keep this page open — get notified when accepted &amp; ready!
          </p>
        </div>
      </div>
      <Button size="sm" loading={busy} onClick={handleTurnOn}>
        Turn On Alerts
      </Button>
    </Card>
  );
}
