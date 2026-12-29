/**
 * Web Audio API kitchen order chime (zero external audio file dependencies).
 * Plays a distinct loud 3-note ascending chime when a new paid order arrives
 * while the Admin app is open.
 *
 * Note: When the browser tab is closed, background Web Push notifications use
 * the OS/browser default notification sound + vibration pattern.
 */

const SOUND_PREF_KEY = 'sa_admin_sound_enabled';
let audioCtx = null;

export function isSoundEnabled() {
  try {
    const val = localStorage.getItem(SOUND_PREF_KEY);
    return val === null ? true : val === 'true';
  } catch {
    return true;
  }
}

export function setSoundEnabled(enabled) {
  try {
    localStorage.setItem(SOUND_PREF_KEY, enabled ? 'true' : 'false');
  } catch {
    // ignore storage errors
  }
}

function getAudioContext() {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) audioCtx = new Ctx();
  return audioCtx;
}

export function unlockAudio() {
  const ctx = getAudioContext();
  if (ctx && ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
}

export async function playNewOrderChime({ force = false } = {}) {
  if (!force && !isSoundEnabled()) return false;
  const ctx = getAudioContext();
  if (!ctx) return false;

  if (ctx.state === 'suspended') {
    await ctx.resume().catch(() => {});
  }

  const now = ctx.currentTime;
  // Bright 3-note kitchen bell chime played twice for urgency
  const notes = [
    { freq: 880, start: 0.0, dur: 0.16 },   // A5
    { freq: 1174.66, start: 0.14, dur: 0.18 }, // D6
    { freq: 1567.98, start: 0.28, dur: 0.34 }, // G6
    { freq: 880, start: 0.72, dur: 0.16 },
    { freq: 1174.66, start: 0.86, dur: 0.18 },
    { freq: 1567.98, start: 1.0, dur: 0.42 },
  ];

  for (const n of notes) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(n.freq, now + n.start);

    gain.gain.setValueAtTime(0.001, now + n.start);
    gain.gain.exponentialRampToValueAtTime(0.32, now + n.start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + n.start + n.dur);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + n.start);
    osc.stop(now + n.start + n.dur + 0.02);
  }

  return true;
}

