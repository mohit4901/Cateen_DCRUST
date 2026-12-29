import { io } from 'socket.io-client';
import { getStoredToken } from './api.js';

const SOCKET_URL = (import.meta.env.VITE_API_URL || window.location.origin).replace(/\/$/, '');

let socket = null;
let currentToken = null;

export function getSocket() {
  const token = getStoredToken();
  if (socket && currentToken === token) {
    return socket;
  }
  if (socket) {
    socket.disconnect();
    socket = null;
  }
  currentToken = token;
  socket = io(SOCKET_URL, {
    withCredentials: true,
    auth: token ? { token } : undefined,
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 10000,
  });
  return socket;
}

export function resetSocket() {
  if (socket) {
    socket.disconnect();
    socket = null;
    currentToken = null;
  }
}
