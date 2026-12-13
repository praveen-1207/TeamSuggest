import { useSyncExternalStore } from 'react';
import { serverWake } from '../../services/api';

const subscribeOnline = (cb: () => void) => {
  window.addEventListener('online', cb); window.addEventListener('offline', cb);
  return () => { window.removeEventListener('online', cb); window.removeEventListener('offline', cb); };
};
const isOnline = () => navigator.onLine;

/**
 * Status strip for two situations the user would otherwise not understand:
 *  - offline: queries are paused by the browser's connectivity state and resume automatically when it returns;
 *  - waking: free hosting sleeps when idle and needs up to a minute to wake (requests are being retried).
 */
export function ServerStatusBanner() {
  const waking = useSyncExternalStore(serverWake.subscribe, serverWake.getSnapshot);
  const online = useSyncExternalStore(subscribeOnline, isOnline);
  if (online && !waking) return null;
  const offline = !online;
  return (
    <div role="status" aria-live="polite"
      className={`fixed inset-x-0 top-0 z-50 flex items-center justify-center gap-2 border-b px-4 py-2 ${offline ? 'border-warning bg-warning-container text-on-warning-container' : 'border-info bg-info-container text-on-info-container'}`}>
      <span className={`w-2 h-2 inline-block animate-pulse ${offline ? 'bg-warning' : 'bg-info'}`} aria-hidden="true" />
      <span className="font-label text-label-sm uppercase">
        {offline ? 'You appear to be offline — reconnecting automatically when your connection returns…'
          : 'Server is waking up from idle — this can take up to a minute…'}
      </span>
    </div>
  );
}
