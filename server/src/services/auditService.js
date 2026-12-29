import { AuditLog } from '../models/AuditLog.js';
import { logger } from '../config/logger.js';

export async function logAudit({
  actorId = null,
  actorRole = 'SYSTEM',
  action,
  resourceType,
  resourceId = null,
  details = null,
  ip = null,
}) {
  try {
    await AuditLog.create({
      actorId,
      actorRole,
      action,
      resourceType,
      resourceId: resourceId ? String(resourceId) : null,
      details,
      ip,
    });
  } catch (err) {
    logger.warn({ err: err.message, action }, 'Failed to write audit log');
  }
}
