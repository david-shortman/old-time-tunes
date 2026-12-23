'use client';
import { useCallback, useEffect, useRef } from 'react';

const FOR = 5 * 60_000;

/**
 * Keeps the screen on while someone's hands are full. Call the result on every touch: the screen stays on
 * for five minutes after the last one, so a phone left on the stand can still go to sleep.
 */
export function useAwake(): () => void {
  const lock = useRef<WakeLockSentinel | null>(null);
  const until = useRef(0);
  const timer = useRef<number>();
  const asking = useRef(false);

  const hold = useCallback(async () => {
    if (lock.current || asking.current || document.hidden) return;
    asking.current = true;
    try {
      const held = await navigator.wakeLock?.request('screen');
      if (!held) return;
      if (Date.now() > until.current) return void held.release(); // left while it was being granted
      lock.current = held;
      held.addEventListener('release', () => {
        if (lock.current === held) lock.current = null;
      });
    } catch {
      // Low Power Mode can refuse
    } finally {
      asking.current = false;
    }
  }, []);

  useEffect(() => {
    // the phone lets go whenever the page is hidden
    const back = () => {
      if (!document.hidden && Date.now() < until.current) void hold();
    };
    document.addEventListener('visibilitychange', back);
    return () => {
      document.removeEventListener('visibilitychange', back);
      until.current = 0;
      window.clearTimeout(timer.current);
      void lock.current?.release();
    };
  }, [hold]);

  return useCallback(() => {
    until.current = Date.now() + FOR;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void lock.current?.release(), FOR);
    void hold();
  }, [hold]);
}
