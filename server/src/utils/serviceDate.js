import { CANTEEN_STATUS, DEFAULT_CLOSE_TIME, DEFAULT_OPEN_TIME, TIMEZONE } from './constants.js';

/**
 * Parse "HH:MM" (24-hour) into minutes since midnight.
 */
export function parseTimeToMinutes(hhmm) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(hhmm || '').trim());
  if (!match) {
    throw new Error(`Invalid time format "${hhmm}", expected HH:MM`);
  }
  return Number(match[1]) * 60 + Number(match[2]);
}

/**
 * Extract date parts in the given IANA timezone without relying on server local TZ.
 */
export function getZonedParts(date = new Date(), timeZone = TIMEZONE) {
  const dtf = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const parts = Object.fromEntries(dtf.formatToParts(date).map((p) => [p.type, p.value]));
  const hour = parts.hour === '24' ? 0 : Number(parts.hour);
  const minute = Number(parts.minute);
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour,
    minute,
    minutesOfDay: hour * 60 + minute,
    dateStr: `${parts.year}-${parts.month}-${parts.day}`,
  };
}

/**
 * Shift a YYYY-MM-DD calendar date by deltaDays (pure calendar math, UTC-safe).
 */
export function shiftDateStr(dateStr, deltaDays) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

/**
 * Compute cross-midnight night-session serviceDate.
 * Example with open=18:30, close=02:00:
 *   2026-12-28 20:00 IST -> 2026-12-28
 *   2026-12-29 01:15 IST -> 2026-12-28  (belongs to previous night's session!)
 *   2026-12-29 02:00 IST -> closed, session date would be 2026-12-28 until open
 */
export function getServiceDate({
  now = new Date(),
  openTime = DEFAULT_OPEN_TIME,
  closeTime = DEFAULT_CLOSE_TIME,
  timeZone = TIMEZONE,
} = {}) {
  const zoned = getZonedParts(now, timeZone);
  const openMin = parseTimeToMinutes(openTime);
  const closeMin = parseTimeToMinutes(closeTime);
  const crossesMidnight = closeMin <= openMin;

  if (crossesMidnight && zoned.minutesOfDay < closeMin) {
    return shiftDateStr(zoned.dateStr, -1);
  }
  return zoned.dateStr;
}

/**
 * Determine whether `now` falls within the configured operating window.
 */
export function isWithinOperatingHours({
  now = new Date(),
  openTime = DEFAULT_OPEN_TIME,
  closeTime = DEFAULT_CLOSE_TIME,
  timeZone = TIMEZONE,
} = {}) {
  const zoned = getZonedParts(now, timeZone);
  const openMin = parseTimeToMinutes(openTime);
  const closeMin = parseTimeToMinutes(closeTime);
  const crossesMidnight = closeMin <= openMin;

  if (crossesMidnight) {
    // Open from openTime..23:59 OR 00:00..closeTime (exclusive of closeTime)
    return zoned.minutesOfDay >= openMin || zoned.minutesOfDay < closeMin;
  }
  return zoned.minutesOfDay >= openMin && zoned.minutesOfDay < closeMin;
}

/**
 * Format 24h "18:30" -> "6:30 PM" for display.
 */
export function formatTime12h(hhmm) {
  const mins = parseTimeToMinutes(hhmm);
  const h24 = Math.floor(mins / 60);
  const m = mins % 60;
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${period}`;
}

/**
 * Authoritative canteen status evaluation combining schedule, holidays, pause flag,
 * and optional admin override.
 */
export function evaluateCanteenStatus(settings, now = new Date()) {
  const openTime = settings?.openTime || DEFAULT_OPEN_TIME;
  const closeTime = settings?.closeTime || DEFAULT_CLOSE_TIME;
  const timeZone = settings?.timezone || TIMEZONE;
  const isPaused = Boolean(settings?.isPaused);
  const forceOpenOverride = Boolean(settings?.forceOpenOverride);
  const holidays = Array.isArray(settings?.holidays) ? settings.holidays : [];

  const serviceDate = getServiceDate({ now, openTime, closeTime, timeZone });
  const withinHours = isWithinOperatingHours({ now, openTime, closeTime, timeZone });
  const isHoliday = holidays.includes(serviceDate);
  const hoursLabel = `${formatTime12h(openTime)}–${formatTime12h(closeTime)}`;

  if (isPaused) {
    return {
      status: CANTEEN_STATUS.PAUSED,
      acceptingOrders: false,
      reason: settings?.pauseMessage || 'Ordering is temporarily paused by the canteen.',
      serviceDate,
      openTime,
      closeTime,
      timezone: timeZone,
      hoursLabel,
      withinHours,
      isHoliday,
      forceOpenOverride,
      serverTime: now.toISOString(),
    };
  }

  if (forceOpenOverride) {
    return {
      status: CANTEEN_STATUS.OPEN,
      acceptingOrders: true,
      reason: 'Open by admin override',
      serviceDate,
      openTime,
      closeTime,
      timezone: timeZone,
      hoursLabel,
      withinHours,
      isHoliday,
      forceOpenOverride,
      serverTime: now.toISOString(),
    };
  }

  if (isHoliday) {
    return {
      status: CANTEEN_STATUS.CLOSED,
      acceptingOrders: false,
      reason: 'Night Canteen is closed today for a scheduled holiday.',
      serviceDate,
      openTime,
      closeTime,
      timezone: timeZone,
      hoursLabel,
      withinHours,
      isHoliday,
      forceOpenOverride,
      serverTime: now.toISOString(),
    };
  }

  if (!withinHours) {
    return {
      status: CANTEEN_STATUS.CLOSED,
      acceptingOrders: false,
      reason: `Night Canteen is closed. Ordering hours are ${hoursLabel} IST.`,
      serviceDate,
      openTime,
      closeTime,
      timezone: timeZone,
      hoursLabel,
      withinHours,
      isHoliday,
      forceOpenOverride,
      serverTime: now.toISOString(),
    };
  }

  return {
    status: CANTEEN_STATUS.OPEN,
    acceptingOrders: true,
    reason: null,
    serviceDate,
    openTime,
    closeTime,
    timezone: timeZone,
    hoursLabel,
    withinHours,
    isHoliday,
    forceOpenOverride,
    serverTime: now.toISOString(),
  };
}

/**
 * Format numeric sequence to #001, #012, #148, #1024
 */
export function formatOrderNumber(seq) {
  return `#${String(seq).padStart(3, '0')}`;
}
