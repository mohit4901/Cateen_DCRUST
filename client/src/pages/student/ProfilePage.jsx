import React, { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Link, useNavigate } from 'react-router-dom';
import { Bell, LogOut, UserCircle2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { apiFetch } from '../../services/api.js';
import {
  disablePushNotifications,
  enablePushNotifications,
  getPushStatus,
  isIosDevice,
  isStandalonePwa,
} from '../../services/push.js';
import { Badge, Button, Card, EmptyState, Input, Select } from '../../components/ui/index.jsx';
import { formatDateTimeShort } from '../../utils/format.js';

const profileSchema = z.object({
  fullName: z.string().trim().min(2).max(80),
  hostelName: z.string().trim().min(2).max(80),
  roomNumber: z.string().trim().min(1).max(30),
  email: z.string().trim().email('Enter a valid email').optional().or(z.literal('')),
  vegPreference: z.enum(['ALL', 'VEG', 'NON_VEG']),
});

export function ProfilePage() {
  const { user, isAuthenticated, updateProfile, logout } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [pushState, setPushState] = useState('loading');
  const [pushBusy, setPushBusy] = useState(false);
  const [secCurrentPw, setSecCurrentPw] = useState('');
  const [secQ, setSecQ] = useState('What is your favourite late-night food?');
  const [secA, setSecA] = useState('');
  const [secBusy, setSecBusy] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(profileSchema),
  });

  useEffect(() => {
    if (user) {
      reset({
        fullName: user.fullName || '',
        hostelName: user.hostelName || '',
        roomNumber: user.roomNumber || '',
        email: user.email || '',
        vegPreference: user.vegPreference || 'ALL',
      });
    }
  }, [user, reset]);

  useEffect(() => {
    if (isAuthenticated) {
      getPushStatus().then((r) => setPushState(r.state));
    }
  }, [isAuthenticated]);

  if (!isAuthenticated) {
    return (
      <div className="py-8">
        <EmptyState
          icon={UserCircle2}
          title="You are browsing as a guest"
          description="Sign in to save your hostel room, track orders live, and reorder quickly."
          action={
            <Link to="/auth?next=/profile">
              <Button>Sign In / Register</Button>
            </Link>
          }
        />
      </div>
    );
  }

  const onSave = async (values) => {
    try {
      await updateProfile(values);
      toast.success('Profile updated');
    } catch (err) {
      toast.error(err.message || 'Could not update profile');
    }
  };

  const togglePush = async () => {
    setPushBusy(true);
    try {
      if (pushState === 'enabled') {
        await disablePushNotifications();
        setPushState('prompt');
        toast.info('Order status notifications disabled.');
      } else {
        await enablePushNotifications(`${user.fullName}'s Device`);
        setPushState('enabled');
        toast.success('Order status notifications enabled!');
      }
    } catch (err) {
      toast.error(err.message);
      const r = await getPushStatus();
      setPushState(r.state);
    } finally {
      setPushBusy(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    toast.info('Signed out');
    navigate('/');
  };

  return (
    <div className="space-y-4 pb-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-slate-900">Profile</h1>
          <p className="text-xs text-slate-500">
            Member since {formatDateTimeShort(user.createdAt)} · +91 {user.mobile}
          </p>
        </div>
        <Badge tone="slate">STUDENT</Badge>
      </div>

      <Card className="p-5">
        <form onSubmit={handleSubmit(onSave)} className="space-y-3.5">
          <Input label="Full name" error={errors.fullName?.message} {...register('fullName')} />
          <div className="grid gap-3.5 sm:grid-cols-2">
            <Input label="Hostel name" error={errors.hostelName?.message} {...register('hostelName')} />
            <Input label="Room number" error={errors.roomNumber?.message} {...register('roomNumber')} />
          </div>
          <div className="grid gap-3.5 sm:grid-cols-2">
            <Input label="Email (optional)" type="email" error={errors.email?.message} {...register('email')} />
            <Select label="Food preference" {...register('vegPreference')}>
              <option value="ALL">All (Veg & Non-Veg)</option>
              <option value="VEG">Vegetarian Only</option>
              <option value="NON_VEG">Non-Veg Preferred</option>
            </Select>
          </div>
          <Button type="submit" loading={isSubmitting} className="mt-1">
            Save Changes
          </Button>
        </form>
      </Card>

      {/* Optional Student Order Push */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <Bell className="mt-0.5 h-5 w-5 text-brand-500" />
            <div>
              <p className="text-sm font-bold text-slate-900">Order Status Alerts</p>
              <p className="text-xs text-slate-500">
                Get notified when the canteen accepts your order or marks it ready for pickup.
              </p>
              {isIosDevice() && !isStandalonePwa() && (
                <p className="mt-1 text-xs font-medium text-brand-600">
                  On iPhone, tap Share ↑ → “Add to Home Screen” first, open from Home Screen, and enable alerts once.
                </p>
              )}
              {pushState === 'not_configured' && (
                <p className="mt-1 text-xs text-slate-500">Web Push VAPID keys not configured on server yet.</p>
              )}
              {pushState === 'denied' && (
                <p className="mt-1 text-xs text-rose-600">Permission denied in browser settings.</p>
              )}
            </div>
          </div>
          <Button
            size="sm"
            variant={pushState === 'enabled' ? 'outline' : 'secondary'}
            disabled={['unsupported', 'not_configured', 'denied', 'loading'].includes(pushState)}
            loading={pushBusy}
            onClick={togglePush}
          >
            {pushState === 'enabled' ? 'Disable Alerts' : 'Enable Alerts'}
          </Button>
        </div>
      </Card>

      {/* Security Question (Forgot Passcode Recovery) */}
      <Card className="p-5 space-y-3">
        <div>
          <h2 className="font-bold text-[#1C1C1C]">Security Question</h2>
          <p className="text-xs text-[#696969]">
            {user.securityQuestion
              ? `Current: "${user.securityQuestion}"`
              : 'Set a question so you can reset your passcode if you forget it.'}
          </p>
        </div>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setSecBusy(true);
            try {
              await apiFetch('/api/users/me/security-question', {
                method: 'PATCH',
                body: { currentPassword: secCurrentPw, securityQuestion: secQ, securityAnswer: secA },
              });
              toast.success('Security question saved!');
              setSecCurrentPw('');
              setSecA('');
            } catch (err) {
              toast.error(err.message);
            } finally {
              setSecBusy(false);
            }
          }}
          className="space-y-3"
        >
          <Input
            label="Current passcode"
            type="password"
            value={secCurrentPw}
            onChange={(e) => setSecCurrentPw(e.target.value)}
            required
          />
          <Select label="Security question" value={secQ} onChange={(e) => setSecQ(e.target.value)}>
            <option>What is your favourite late-night food?</option>
            <option>What is your hometown?</option>
            <option>What was your school name?</option>
            <option>What is your pet name / nickname?</option>
            <option>What is your best friend name?</option>
          </Select>
          <Input
            label="Secret answer"
            placeholder="Stored encrypted in MongoDB"
            value={secA}
            onChange={(e) => setSecA(e.target.value)}
            required
          />
          <Button type="submit" size="sm" variant="secondary" loading={secBusy}>
            Save Security Question
          </Button>
        </form>
      </Card>

      <Button variant="outline" className="w-full text-rose-600 border-rose-200 hover:bg-rose-50" onClick={handleLogout}>
        <LogOut className="h-4 w-4" />
        Sign Out
      </Button>
    </div>
  );
}
