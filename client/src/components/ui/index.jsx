import React from 'react';

const VARIANTS = {
  primary: 'bg-brand-500 hover:bg-brand-600 active:bg-brand-700 text-white shadow-sm',
  dark: 'bg-[#1C1C1C] hover:bg-black active:bg-black text-white shadow-sm',
  secondary: 'bg-brand-50 hover:bg-brand-100 active:bg-brand-200 text-brand-600',
  outline: 'border border-[#E5E5E5] bg-white hover:bg-[#FAFAFA] text-[#1C1C1C]',
  danger: 'bg-brand-500 hover:bg-brand-600 active:bg-brand-700 text-white shadow-sm',
  success: 'bg-zgreen-600 hover:bg-zgreen-700 text-white shadow-sm',
  ghost: 'bg-transparent hover:bg-[#F5F5F5] text-[#4A4A4A]',
};

const SIZES = {
  sm: 'h-9 px-3.5 text-sm rounded-xl',
  md: 'h-11 px-4 text-sm rounded-xl',
  lg: 'h-12 px-5 text-[15px] rounded-2xl',
  xl: 'h-14 px-6 text-base rounded-2xl',
};

export function Button({
  children,
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled = false,
  className = '',
  type = 'button',
  ...props
}) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center gap-2 font-semibold transition-all focus:outline-none focus:ring-2 focus:ring-brand-200 focus:ring-offset-1 disabled:opacity-50 disabled:cursor-not-allowed select-none ${VARIANTS[variant] || VARIANTS.primary} ${SIZES[size] || SIZES.md} ${className}`}
      {...props}
    >
      {loading && (
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
      )}
      {children}
    </button>
  );
}

const TONES = {
  emerald: 'bg-zgreen-50 text-zgreen-700 border-emerald-200',
  amber: 'bg-amber-50 text-amber-800 border-amber-200',
  orange: 'bg-orange-50 text-orange-700 border-orange-200',
  rose: 'bg-brand-50 text-brand-600 border-brand-200',
  blue: 'bg-sky-50 text-sky-700 border-sky-200',
  slate: 'bg-[#F5F5F5] text-[#555555] border-[#E8E8E8]',
  dark: 'bg-[#1C1C1C] text-white border-[#1C1C1C]',
};

export function Badge({ children, tone = 'slate', className = '' }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold leading-5 ${TONES[tone] || TONES.slate} ${className}`}
    >
      {children}
    </span>
  );
}

export function Card({ children, className = '', ...props }) {
  return (
    <div
      className={`rounded-2xl border border-[#EFEFEF] bg-white shadow-card ${className}`}
      {...props}
    >
      {children}
    </div>
  );
}

export function VegBadge({ isVeg, size = 'sm' }) {
  const dim = size === 'sm' ? 'h-4 w-4' : 'h-5 w-5';
  const dot = size === 'sm' ? 'h-2 w-2' : 'h-2.5 w-2.5';
  return (
    <span
      title={isVeg ? 'Vegetarian' : 'Non-vegetarian'}
      aria-label={isVeg ? 'Vegetarian' : 'Non-vegetarian'}
      className={`inline-flex ${dim} shrink-0 items-center justify-center rounded-[4px] border-[1.5px] ${
        isVeg ? 'border-zgreen-600' : 'border-brand-500'
      }`}
    >
      <span className={`${dot} rounded-full ${isVeg ? 'bg-zgreen-600' : 'bg-brand-500'}`} />
    </span>
  );
}

export const Input = React.forwardRef(function Input(
  { label, error, className = '', id, ...props },
  ref
) {
  const inputId = id || props.name;
  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={inputId} className="block text-[13px] font-semibold text-[#333333]">
          {label}
        </label>
      )}
      <input
        ref={ref}
        id={inputId}
        className={`h-11 w-full rounded-xl border bg-white px-3.5 text-sm text-[#1C1C1C] placeholder:text-[#999999] transition-colors focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100 ${
          error ? 'border-brand-500' : 'border-[#E0E0E0]'
        } ${className}`}
        {...props}
      />
      {error && <p className="text-xs font-medium text-brand-600">{error}</p>}
    </div>
  );
});

export const Textarea = React.forwardRef(function Textarea(
  { label, error, className = '', id, ...props },
  ref
) {
  const inputId = id || props.name;
  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={inputId} className="block text-[13px] font-semibold text-[#333333]">
          {label}
        </label>
      )}
      <textarea
        ref={ref}
        id={inputId}
        className={`w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm text-[#1C1C1C] placeholder:text-[#999999] transition-colors focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100 ${
          error ? 'border-brand-500' : 'border-[#E0E0E0]'
        } ${className}`}
        {...props}
      />
      {error && <p className="text-xs font-medium text-brand-600">{error}</p>}
    </div>
  );
});

export const Select = React.forwardRef(function Select(
  { label, error, children, className = '', id, ...props },
  ref
) {
  const inputId = id || props.name;
  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={inputId} className="block text-[13px] font-semibold text-[#333333]">
          {label}
        </label>
      )}
      <select
        ref={ref}
        id={inputId}
        className={`h-11 w-full rounded-xl border bg-white px-3 text-sm text-[#1C1C1C] transition-colors focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100 ${
          error ? 'border-brand-500' : 'border-[#E0E0E0]'
        } ${className}`}
        {...props}
      >
        {children}
      </select>
      {error && <p className="text-xs font-medium text-brand-600">{error}</p>}
    </div>
  );
});

export function Modal({ open, onClose, title, children, maxWidth = 'max-w-md' }) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className={`w-full ${maxWidth} max-h-[90vh] overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl sm:p-6`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <h3 className="text-lg font-bold text-[#1C1C1C]">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-[#F5F5F5] text-[#555555] hover:bg-[#EAEAEA]"
          >
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Skeleton({ className = '' }) {
  return <div className={`animate-pulse rounded-xl bg-[#F0F0F0] ${className}`} />;
}

export function EmptyState({ icon: Icon, title, description, action }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#E2E2E2] bg-white px-6 py-12 text-center">
      {Icon && (
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-500">
          <Icon className="h-6 w-6" />
        </div>
      )}
      <h3 className="text-base font-bold text-[#1C1C1C]">{title}</h3>
      {description && <p className="mt-1 max-w-xs text-sm text-[#666666]">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
