'use client';
import { useEffect } from 'react';

/** Keeps a copy of the app on the device, so it opens at a jam with no signal. Built site only. */
export function Offline() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') return;
    navigator.serviceWorker?.register('/sw.js').catch(() => undefined);
  }, []);
  return null;
}
