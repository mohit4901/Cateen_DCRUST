import { ORDER_STATUS } from './constants.js';
import { Errors } from './errors.js';

export const ALLOWED_ORDER_TRANSITIONS = Object.freeze({
  [ORDER_STATUS.PAYMENT_PENDING]: [
    ORDER_STATUS.PAID_AWAITING_ACCEPTANCE,
    ORDER_STATUS.CANCELLED,
  ],
  [ORDER_STATUS.PAID_AWAITING_ACCEPTANCE]: [
    ORDER_STATUS.ACCEPTED,
    ORDER_STATUS.REJECTED,
  ],
  [ORDER_STATUS.ACCEPTED]: [
    ORDER_STATUS.PREPARING,
    ORDER_STATUS.READY,
    ORDER_STATUS.REJECTED,
  ],
  [ORDER_STATUS.PREPARING]: [
    ORDER_STATUS.READY,
  ],
  [ORDER_STATUS.READY]: [
    ORDER_STATUS.COMPLETED,
  ],
  [ORDER_STATUS.COMPLETED]: [],
  [ORDER_STATUS.REJECTED]: [],
  [ORDER_STATUS.CANCELLED]: [],
});

export function canTransitionOrder(fromStatus, toStatus) {
  const allowed = ALLOWED_ORDER_TRANSITIONS[fromStatus] || [];
  return allowed.includes(toStatus);
}

export function assertOrderTransition(fromStatus, toStatus) {
  if (!canTransitionOrder(fromStatus, toStatus)) {
    throw Errors.conflict(
      `Cannot transition order from ${fromStatus} to ${toStatus}`,
      'INVALID_ORDER_TRANSITION',
      { from: fromStatus, to: toStatus }
    );
  }
}

export const ORDER_TIMESTAMP_FIELD = Object.freeze({
  [ORDER_STATUS.PAID_AWAITING_ACCEPTANCE]: 'paidAt',
  [ORDER_STATUS.ACCEPTED]: 'acceptedAt',
  [ORDER_STATUS.PREPARING]: 'preparingAt',
  [ORDER_STATUS.READY]: 'readyAt',
  [ORDER_STATUS.COMPLETED]: 'completedAt',
  [ORDER_STATUS.REJECTED]: 'rejectedAt',
  [ORDER_STATUS.CANCELLED]: 'cancelledAt',
});
