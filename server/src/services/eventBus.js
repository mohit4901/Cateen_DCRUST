import { EventEmitter } from 'events';

/**
 * Decouples domain services from Socket.IO server instance.
 * `server/src/realtime/socket.js` subscribes and broadcasts to authorized rooms.
 */
export const domainEvents = new EventEmitter();
domainEvents.setMaxListeners(50);

export function emitRealtime(eventName, payload) {
  domainEvents.emit('realtime', { eventName, payload });
}
