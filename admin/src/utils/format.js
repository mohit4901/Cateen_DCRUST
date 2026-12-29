export function formatINR(amount) {
  const num = Number(amount || 0);
  return `₹${Number.isInteger(num) ? num : num.toFixed(2)}`;
}

export function formatTimeShort(dateInput) {
  if (!dateInput) return '';
  return new Date(dateInput).toLocaleTimeString('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata',
  });
}

export function formatDateTimeShort(dateInput) {
  if (!dateInput) return '';
  return new Date(dateInput).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata',
  });
}

export const ORDER_STATUS_META = {
  PAYMENT_PENDING: { label: 'Payment Pending', tone: 'slate' },
  PAID_AWAITING_ACCEPTANCE: { label: 'Awaiting Acceptance', tone: 'amber' },
  ACCEPTED: { label: 'Accepted', tone: 'blue' },
  PREPARING: { label: 'Preparing', tone: 'orange' },
  READY: { label: 'Ready for Pickup', tone: 'emerald' },
  COMPLETED: { label: 'Completed', tone: 'emerald' },
  REJECTED: { label: 'Rejected', tone: 'rose' },
  CANCELLED: { label: 'Cancelled', tone: 'slate' },
};

export const PAYMENT_STATUS_META = {
  PENDING: { label: 'Pending', tone: 'slate' },
  CAPTURED: { label: 'Paid', tone: 'emerald' },
  FAILED: { label: 'Failed', tone: 'rose' },
  REFUND_PENDING: { label: 'Refund Pending', tone: 'amber' },
  REFUNDED: { label: 'Refunded', tone: 'blue' },
};

export function timeAgo(dateInput) {
  if (!dateInput) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(dateInput).getTime()) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const min = Math.floor(diffSec / 60);
  if (min < 60) return `${min}m ago`;
  const hrs = Math.floor(min / 60);
  return `${hrs}h ago`;
}
