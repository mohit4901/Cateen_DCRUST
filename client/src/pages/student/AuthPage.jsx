import React, { useState } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { apiFetch } from '../../services/api.js';
import { Button, Card, Input, Select } from '../../components/ui/index.jsx';

const SECURITY_QUESTIONS = [
  'What is your favourite late-night food?',
  'What is your hometown?',
  'What was your school name?',
  'What is your pet name / nickname?',
  'What is your best friend name?',
];

const loginSchema = z.object({
  mobile: z.string().trim().regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit mobile number'),
  password: z.string().min(1, 'Passcode is required'),
});

const registerSchema = z.object({
  fullName: z.string().trim().min(2, 'Enter your full name'),
  mobile: z.string().trim().regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit mobile number'),
  password: z.string().min(6, 'At least 6 characters'),
  hostelName: z.string().trim().min(2, 'Enter your hostel name'),
  roomNumber: z.string().trim().min(1, 'Enter your room number'),
  securityQuestion: z.string().min(5, 'Select a security question'),
  securityAnswer: z.string().trim().min(2, 'Enter your answer (used for forgot passcode)'),
});

export function AuthPage() {
  const [mode, setMode] = useState('login'); // 'login' | 'register' | 'forgot'
  const [forgotStep, setForgotStep] = useState(1);
  const [forgotMobile, setForgotMobile] = useState('');
  const [forgotQuestion, setForgotQuestion] = useState('');
  const [forgotAnswer, setForgotAnswer] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [forgotBusy, setForgotBusy] = useState(false);

  const { login, register: registerUser } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const next = searchParams.get('next') || '/';

  const loginForm = useForm({ resolver: zodResolver(loginSchema) });
  const regForm = useForm({
    resolver: zodResolver(registerSchema),
    defaultValues: { securityQuestion: SECURITY_QUESTIONS[0] },
  });

  const onLogin = async (values) => {
    try {
      const user = await login(values);
      toast.success(`Welcome back, ${user.fullName.split(' ')[0]}!`);
      navigate(next);
    } catch (err) {
      toast.error(err.message || 'Sign in failed');
    }
  };

  const onRegister = async (values) => {
    try {
      const user = await registerUser(values);
      toast.success(`Account created! Welcome, ${user.fullName.split(' ')[0]}.`);
      navigate(next);
    } catch (err) {
      toast.error(err.message || 'Registration failed');
    }
  };

  const fetchSecurityQuestion = async (e) => {
    e.preventDefault();
    if (!/^[6-9]\d{9}$/.test(forgotMobile.trim())) {
      toast.error('Enter a valid 10-digit mobile number');
      return;
    }
    setForgotBusy(true);
    try {
      const res = await apiFetch('/api/auth/forgot-password/question', {
        method: 'POST',
        body: { mobile: forgotMobile.trim() },
      });
      setForgotQuestion(res.question);
      setForgotStep(2);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setForgotBusy(false);
    }
  };

  const resetWithAnswer = async (e) => {
    e.preventDefault();
    if (newPassword.length < 6) {
      toast.error('New passcode must be at least 6 characters');
      return;
    }
    setForgotBusy(true);
    try {
      await apiFetch('/api/auth/forgot-password/reset', {
        method: 'POST',
        body: {
          mobile: forgotMobile.trim(),
          securityAnswer: forgotAnswer.trim(),
          newPassword,
        },
      });
      toast.success('Passcode reset! Sign in with your new passcode.');
      setMode('login');
      setForgotStep(1);
      setForgotAnswer('');
      setNewPassword('');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setForgotBusy(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-[82vh] max-w-md flex-col justify-center py-6">
      <div className="mb-6 text-center">
        <Link to="/" className="inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-500 font-display text-3xl font-black italic text-white shadow-elevated">
          S
        </Link>
        <h1 className="mt-3 font-display text-2xl font-extrabold text-[#1C1C1C]">
          {mode === 'login'
            ? 'Sign in to Sadda Adda'
            : mode === 'register'
            ? 'Create your hostel account'
            : 'Reset your passcode'}
        </h1>
        <p className="mt-1 text-sm text-[#696969]">
          DCRUST Complex · 6:30 PM–2:00 AM IST
        </p>
      </div>

      <Card className="p-5 sm:p-6">
        {mode !== 'forgot' && (
          <div className="mb-5 grid grid-cols-2 rounded-xl bg-[#F5F5F5] p-1">
            <button
              type="button"
              onClick={() => setMode('login')}
              className={`rounded-lg py-2 text-sm font-bold transition-colors ${
                mode === 'login' ? 'bg-white text-[#1C1C1C] shadow-sm' : 'text-[#7A7A7A]'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => setMode('register')}
              className={`rounded-lg py-2 text-sm font-bold transition-colors ${
                mode === 'register' ? 'bg-white text-[#1C1C1C] shadow-sm' : 'text-[#7A7A7A]'
              }`}
            >
              Register
            </button>
          </div>
        )}

        {mode === 'login' && (
          <form onSubmit={loginForm.handleSubmit(onLogin)} className="space-y-3.5">
            <Input
              label="Mobile number (Login ID)"
              type="tel"
              inputMode="numeric"
              placeholder="9876543210"
              error={loginForm.formState.errors.mobile?.message}
              {...loginForm.register('mobile')}
            />
            <Input
              label="Passcode"
              type="password"
              placeholder="Enter passcode"
              error={loginForm.formState.errors.password?.message}
              {...loginForm.register('password')}
            />
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setMode('forgot');
                  setForgotStep(1);
                }}
                className="text-xs font-semibold text-brand-500 hover:underline"
              >
                Forgot passcode?
              </button>
            </div>
            <Button type="submit" size="lg" className="w-full" loading={loginForm.formState.isSubmitting}>
              Sign In
            </Button>
          </form>
        )}

        {mode === 'register' && (
          <form onSubmit={regForm.handleSubmit(onRegister)} className="space-y-3">
            <Input
              label="Full name"
              placeholder="Neha Kumari"
              error={regForm.formState.errors.fullName?.message}
              {...regForm.register('fullName')}
            />
            <Input
              label="Mobile number (Login ID)"
              type="tel"
              inputMode="numeric"
              placeholder="9876543210"
              error={regForm.formState.errors.mobile?.message}
              {...regForm.register('mobile')}
            />
            <div className="grid grid-cols-2 gap-3">
              <Input
                label="Hostel"
                placeholder="Gargi Hostel"
                error={regForm.formState.errors.hostelName?.message}
                {...regForm.register('hostelName')}
              />
              <Input
                label="Room No."
                placeholder="204"
                error={regForm.formState.errors.roomNumber?.message}
                {...regForm.register('roomNumber')}
              />
            </div>
            <Input
              label="Passcode"
              type="password"
              placeholder="At least 6 characters"
              error={regForm.formState.errors.password?.message}
              {...regForm.register('password')}
            />
            <div className="space-y-2.5 rounded-xl border border-[#EFEFEF] bg-[#FAFAFA] p-3">
              <p className="text-[11px] font-bold uppercase tracking-wide text-[#696969]">
                Recovery Question (for forgot passcode)
              </p>
              <Select
                label="Security question"
                error={regForm.formState.errors.securityQuestion?.message}
                {...regForm.register('securityQuestion')}
              >
                {SECURITY_QUESTIONS.map((q) => (
                  <option key={q} value={q}>{q}</option>
                ))}
              </Select>
              <Input
                label="Your secret answer"
                placeholder="Remember this answer"
                error={regForm.formState.errors.securityAnswer?.message}
                {...regForm.register('securityAnswer')}
              />
            </div>
            <Button type="submit" size="lg" className="w-full" loading={regForm.formState.isSubmitting}>
              Create Account
            </Button>
          </form>
        )}

        {mode === 'forgot' && (
          forgotStep === 1 ? (
            <form onSubmit={fetchSecurityQuestion} className="space-y-4">
              <p className="text-xs text-[#696969]">
                Enter your registered mobile number to answer your security question and reset your passcode.
              </p>
              <Input
                label="Mobile number"
                type="tel"
                inputMode="numeric"
                placeholder="9876543210"
                value={forgotMobile}
                onChange={(e) => setForgotMobile(e.target.value)}
              />
              <Button type="submit" size="lg" className="w-full" loading={forgotBusy}>
                Find My Security Question
              </Button>
              <button
                type="button"
                onClick={() => setMode('login')}
                className="w-full text-center text-xs font-semibold text-[#696969] hover:text-[#1C1C1C]"
              >
                ← Back to Sign In
              </button>
            </form>
          ) : (
            <form onSubmit={resetWithAnswer} className="space-y-3.5">
              <div className="rounded-xl border border-brand-200 bg-brand-50 p-3">
                <p className="text-[11px] font-bold uppercase text-brand-600">Your Question</p>
                <p className="mt-0.5 text-sm font-bold text-[#1C1C1C]">{forgotQuestion}</p>
              </div>
              <Input
                label="Your answer"
                placeholder="Type your answer"
                value={forgotAnswer}
                onChange={(e) => setForgotAnswer(e.target.value)}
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
              <Button type="submit" size="lg" className="w-full" loading={forgotBusy}>
                Reset Passcode
              </Button>
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setForgotStep(1);
                }}
                className="w-full text-center text-xs font-semibold text-[#696969] hover:text-[#1C1C1C]"
              >
                ← Back to Sign In
              </button>
            </form>
          )
        )}
      </Card>
    </div>
  );
}
