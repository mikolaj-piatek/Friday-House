// Watches user activity: extends the server session while active, locks when idle.
// The server enforces the same limit on its own; this only makes the screen follow it.
import { useEffect } from 'preact/hooks';
import { http } from '../http.ts';

const CHECK_MS = 5_000;
const TOUCH_MS = 30_000;

export function useIdleLock(idleMinutes: number, onIdle: () => void): void {
  useEffect(() => {
    const limit = idleMinutes * 60_000;
    let lastActivity = Date.now();
    let lastTouch = Date.now();
    const check = () => {
      const now = Date.now();
      if (now - lastActivity >= limit) onIdle();
      else if (lastActivity > lastTouch && now - lastTouch >= TOUCH_MS) {
        lastTouch = now;
        // Offline is fine; a 401 is handled by the gate.
        http.post('/api/auth/touch').catch(() => {});
      }
    };
    const active = () => {
      // Timers sleep in the background, so the first tap after a break must not count as activity.
      if (Date.now() - lastActivity >= limit) onIdle();
      else lastActivity = Date.now();
    };
    const events = ['pointerdown', 'keydown', 'wheel', 'touchmove'] as const;
    for (const e of events) window.addEventListener(e, active, { passive: true });
    document.addEventListener('visibilitychange', check);
    const timer = setInterval(check, CHECK_MS);
    return () => {
      for (const e of events) window.removeEventListener(e, active);
      document.removeEventListener('visibilitychange', check);
      clearInterval(timer);
    };
  }, [idleMinutes, onIdle]);
}
