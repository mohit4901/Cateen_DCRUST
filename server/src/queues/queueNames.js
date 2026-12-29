export const QUEUE_NAMES = Object.freeze({
  NOTIFICATIONS: 'nc-notifications',
  PAYMENTS: 'nc-payments',
  REFUNDS: 'nc-refunds',
  MAINTENANCE: 'nc-maintenance',
});

export const JOB_NAMES = Object.freeze({
  ADMIN_ORDER_PUSH: 'admin-order-push',
  STUDENT_STATUS_PUSH: 'student-status-push',
  RECONCILE_PAYMENT: 'reconcile-payment',
  PROCESS_REFUND: 'process-refund',
  CLEANUP_EXPIRED_CHECKOUTS: 'cleanup-expired-checkouts',
  WARM_RECOMMENDATIONS: 'warm-recommendations',
});
