import { describe, it, expect } from 'vitest';
import {
  getServiceDate,
  isWithinOperatingHours,
  evaluateCanteenStatus,
  formatOrderNumber,
} from '../src/utils/serviceDate.js';
import { canTransitionOrder } from '../src/utils/orderStateMachine.js';
import { ORDER_STATUS } from '../src/utils/constants.js';

describe('Night Canteen Operating Hours & Cross-Midnight Service Date (IST)', () => {
  it('opens at 6:30 PM IST (13:00 UTC) and assigns same-day serviceDate', () => {
    const dt = new Date('2026-12-28T13:00:00Z'); // 2026-12-28 18:30 IST
    expect(isWithinOperatingHours({ now: dt })).toBe(true);
    expect(getServiceDate({ now: dt })).toBe('2026-12-28');
  });

  it('is closed at 6:29 PM IST (12:59 UTC)', () => {
    const dt = new Date('2026-12-28T12:59:00Z'); // 2026-12-28 18:29 IST
    expect(isWithinOperatingHours({ now: dt })).toBe(false);
  });

  it('keeps previous calendar day serviceDate at 1:15 AM IST (cross-midnight)', () => {
    const dt = new Date('2026-12-28T19:45:00Z'); // 2026-12-29 01:15 IST
    expect(isWithinOperatingHours({ now: dt })).toBe(true);
    expect(getServiceDate({ now: dt })).toBe('2026-12-28');
  });

  it('closes at 2:00 AM IST (20:30 UTC)', () => {
    const dt = new Date('2026-12-28T20:30:00Z'); // 2026-12-29 02:00 IST
    expect(isWithinOperatingHours({ now: dt })).toBe(false);
    const status = evaluateCanteenStatus({ openTime: '18:30', closeTime: '02:00' }, dt);
    expect(status.status).toBe('CLOSED');
    expect(status.acceptingOrders).toBe(false);
  });

  it('respects pause, holidays, and admin forceOpenOverride', () => {
    const openInstant = new Date('2026-12-28T15:00:00Z'); // 20:30 IST
    expect(evaluateCanteenStatus({ isPaused: true }, openInstant).status).toBe('PAUSED');
    expect(evaluateCanteenStatus({ holidays: ['2026-12-28'] }, openInstant).status).toBe('CLOSED');

    const closedInstant = new Date('2026-12-28T06:00:00Z'); // 11:30 IST
    const overridden = evaluateCanteenStatus({ forceOpenOverride: true }, closedInstant);
    expect(overridden.status).toBe('OPEN');
    expect(overridden.acceptingOrders).toBe(true);
  });

  it('formats session order numbers cleanly', () => {
    expect(formatOrderNumber(1)).toBe('#001');
    expect(formatOrderNumber(42)).toBe('#042');
    expect(formatOrderNumber(148)).toBe('#148');
    expect(formatOrderNumber(1024)).toBe('#1024');
  });
});

describe('Order State Machine', () => {
  it('allows valid lifecycle transitions and blocks arbitrary jumps', () => {
    expect(canTransitionOrder(ORDER_STATUS.PAYMENT_PENDING, ORDER_STATUS.PAID_AWAITING_ACCEPTANCE)).toBe(true);
    expect(canTransitionOrder(ORDER_STATUS.PAID_AWAITING_ACCEPTANCE, ORDER_STATUS.ACCEPTED)).toBe(true);
    expect(canTransitionOrder(ORDER_STATUS.PAID_AWAITING_ACCEPTANCE, ORDER_STATUS.REJECTED)).toBe(true);
    expect(canTransitionOrder(ORDER_STATUS.ACCEPTED, ORDER_STATUS.PREPARING)).toBe(true);
    expect(canTransitionOrder(ORDER_STATUS.PREPARING, ORDER_STATUS.READY)).toBe(true);
    expect(canTransitionOrder(ORDER_STATUS.READY, ORDER_STATUS.COMPLETED)).toBe(true);

    // Invalid shortcuts must be blocked
    expect(canTransitionOrder(ORDER_STATUS.PAYMENT_PENDING, ORDER_STATUS.ACCEPTED)).toBe(false);
    expect(canTransitionOrder(ORDER_STATUS.PAID_AWAITING_ACCEPTANCE, ORDER_STATUS.COMPLETED)).toBe(false);
    expect(canTransitionOrder(ORDER_STATUS.REJECTED, ORDER_STATUS.ACCEPTED)).toBe(false);
    expect(canTransitionOrder(ORDER_STATUS.COMPLETED, ORDER_STATUS.PREPARING)).toBe(false);
  });
});
