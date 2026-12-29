import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { apiFetch } from '../services/api.js';
import { Button, Card, Input } from '../components/ui/index.jsx';

const loginSchema = z.object({
  mobile: z.string().trim().regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit admin mobile number'),
  password: z.string().min(1, 'Passcode is required'),
});

export function AdminLoginPage() {
  const { login } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [forgot, setForgot] = useState(false);
  const [step, setStep] = useState(1);
  const [mobile, setMobile] = useState('');
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [busy, setBusy] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(loginSchema) });

  const onSubmit = async (values) => {
    try {
      await login(values);
      toast.success('Signed in to Sadda Adda Admin');
      navigate('/');
    } catch (err) {
      toast.error(err.message || 'Login failed');
    }
  };

  const loadQuestion = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await apiFetch('/api/auth/forgot-password/question', {
        method: 'POST',
        body: { mobile: mobile.trim() },
      });
      setQuestion(res.question);
      setStep(2);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const doReset = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await apiFetch('/api/auth/forgot-password/reset', {
        method: 'POST',
        body: { mobile: mobile.trim(), securityAnswer: answer.trim(), newPassword },
      });
      toast.success('Admin passcode updated! Please sign in.');
      setForgot(false);
      setStep(1);
      setAnswer('');
      setNewPassword('');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-b from-brand-50 via-white to-[#F7F7F7] px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-6 text-center">
          <div className="inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-500 font-display text-3xl font-black italic text-white shadow-elevated">
            S
          </div>
          <h1 className="mt-3 font-display text-2xl font-extrabold italic text-brand-500">
            Sadda Adda Admin
          </h1>
          <p className="mt-1 text-sm text-[#696969]">
            {forgot ? 'Reset admin passcode' : 'Kitchen orders, Quick Controls & push alerts'}
          </p>
        </div>

        <Card className="p-6">
          {!forgot ? (
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
              <Input
                label="Admin mobile number (Login ID)"
                type="tel"
                inputMode="numeric"
                placeholder="9999999999"
                error={errors.mobile?.message}
                {...register('mobile')}
              />
              <Input
                label="Passcode"
                type="password"
                placeholder="Enter admin passcode"
                error={errors.password?.message}
                {...register('password')}
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setForgot(true);
                    setStep(1);
                  }}
                  className="text-xs font-semibold text-brand-500 hover:underline"
                >
                  Forgot passcode?
                </button>
              </div>
              <Button type="submit" variant="primary" size="lg" className="w-full" loading={isSubmitting}>
                Sign In to Admin
              </Button>
            </form>
          ) : step === 1 ? (
            <form onSubmit={loadQuestion} className="space-y-4">
              <Input
                label="Admin mobile number"
                type="tel"
                inputMode="numeric"
                placeholder="9999999999"
                value={mobile}
                onChange={(e) => setMobile(e.target.value)}
                required
              />
              <Button type="submit" size="lg" className="w-full" loading={busy}>
                Continue
              </Button>
              <button
                type="button"
                onClick={() => setForgot(false)}
                className="w-full text-center text-xs font-semibold text-[#696969]"
              >
                ← Back to Sign In
              </button>
            </form>
          ) : (
            <form onSubmit={doReset} className="space-y-3.5">
              <div className="rounded-xl border border-brand-200 bg-brand-50 p-3">
                <p className="text-[11px] font-bold uppercase text-brand-600">Security Question</p>
                <p className="mt-0.5 text-sm font-bold text-[#1C1C1C]">{question}</p>
              </div>
              <Input
                label="Your answer"
                value={answer}
                onChange={(e) => setAnswer(e.target.value)}
                required
              />
              <Input
                label="New passcode"
                type="password"
                placeholder="At least 6 characters"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
              />
              <Button type="submit" size="lg" className="w-full" loading={busy}>
                Reset Passcode
              </Button>
              <button
                type="button"
                onClick={() => {
                  setForgot(false);
                  setStep(1);
                }}
                className="w-full text-center text-xs font-semibold text-[#696969]"
              >
                ← Back to Sign In
              </button>
            </form>
          )}
        </Card>
      </div>
    </div>
  );
}
