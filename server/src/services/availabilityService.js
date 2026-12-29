import { MenuItem } from '../models/MenuItem.js';
import { AVAILABILITY, OUTBOX_EVENTS, SOCKET_EVENTS } from '../utils/constants.js';
import { Errors } from '../utils/errors.js';
import { emitRealtime } from './eventBus.js';
import { recordOutboxEvent } from './outboxService.js';
import { logAudit } from './auditService.js';

/**
 * Atomically update a menu item's manual availability state (AVAILABLE / SOLD_OUT / PAUSED)
 * and monotonically increment availabilityVersion.
 * Separated from menu CRUD so editing prices/descriptions never reopens a SOLD_OUT item.
 */
export async function setItemAvailability({ itemId, availability, adminId, ip = null }) {
  if (!Object.values(AVAILABILITY).includes(availability)) {
    throw Errors.badRequest('Invalid availability state', 'INVALID_AVAILABILITY');
  }

  const now = new Date();
  const updated = await MenuItem.findOneAndUpdate(
    { _id: itemId, isArchived: false },
    {
      $set: {
        availability,
        availabilityUpdatedAt: now,
        availabilityUpdatedBy: adminId || null,
      },
      $inc: { availabilityVersion: 1 },
    },
    { new: true }
  ).populate('category', 'name slug');

  if (!updated) {
    throw Errors.notFound('Menu item not found');
  }

  const payload = {
    itemId: String(updated._id),
    name: updated.name,
    availability: updated.availability,
    availabilityVersion: updated.availabilityVersion,
    availabilityUpdatedAt: updated.availabilityUpdatedAt.toISOString(),
  };

  await recordOutboxEvent({
    eventType: OUTBOX_EVENTS.MENU_AVAILABILITY_UPDATED,
    aggregateType: 'MenuItem',
    aggregateId: updated._id,
    dedupeKey: `menu:${updated._id}:v${updated.availabilityVersion}`,
    payload,
  });

  // Emit immediately after durable MongoDB update
  emitRealtime(SOCKET_EVENTS.MENU_AVAILABILITY_UPDATED, payload);

  await logAudit({
    actorId: adminId,
    actorRole: 'ADMIN',
    action: 'MENU_AVAILABILITY_UPDATED',
    resourceType: 'MenuItem',
    resourceId: updated._id,
    details: { name: updated.name, availability, version: updated.availabilityVersion },
    ip,
  });

  return updated;
}
