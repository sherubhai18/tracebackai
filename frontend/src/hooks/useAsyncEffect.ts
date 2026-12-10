import { useEffect } from 'react';

/**
 * Schedules a memoized async data loader immediately after effect commit via microtask
 * with unmount cancellation safety to prevent synchronous setState cascading renders.
 */
export function useAsyncEffect(loader: () => void | Promise<void>): void {
  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) {
        void loader();
      }
    });
    return () => {
      cancelled = true;
    };
  }, [loader]);
}
