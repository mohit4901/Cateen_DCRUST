import webpush from 'web-push';
import { env } from './env.js';

let initialized = false;

export function initWebPush() {
  if (!env.pushConfigured) return false;
  if (!initialized) {
    webpush.setVapidDetails(
      env.VAPID_SUBJECT,
      env.VAPID_PUBLIC_KEY,
      env.VAPID_PRIVATE_KEY
    );
    initialized = true;
  }
  return true;
}

export function isWebPushConfigured() {
  return env.pushConfigured;
}

export { webpush };
