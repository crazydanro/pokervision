import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useSyncExternalStore } from 'react';
import { api } from '@/services/api';

/** Status is refreshed whenever the main process says that something changed. */
export function useStatus() {
  return useQuery({ queryKey: ['status'], queryFn: () => api.status(), staleTime: Infinity }).data;
}

/** Hand data. Keyed under "data" so that imports refresh it and locking discards it. */
export function useData<T>(key: unknown[], load: () => Promise<T>) {
  return useQuery({ queryKey: ['data', ...key], queryFn: load, placeholderData: keepPreviousData, staleTime: Infinity });
}

export function useAppEvents() {
  const client = useQueryClient();
  useEffect(() => {
    const offStatus = api.on('status', () => {
      void client.invalidateQueries({ queryKey: ['status'] });
      void client.invalidateQueries({ queryKey: ['imports'] });
    });
    const offData = api.on('data', () => void client.invalidateQueries({ queryKey: ['data'] }));
    return () => {
      offStatus();
      offData();
    };
  }, [client]);
}

// One short message at a time, shown at the bottom of the window.
export interface Notice {
  text: string;
  kind: 'info' | 'error';
}
let notice: Notice | null = null;
let timer: number | undefined;
const listeners = new Set<() => void>();
export function notify(text: string, kind: Notice['kind'] = 'info') {
  const set = (value: Notice | null) => {
    notice = value;
    listeners.forEach((l) => l());
  };
  window.clearTimeout(timer);
  set({ text, kind });
  timer = window.setTimeout(() => set(null), kind === 'error' ? 8000 : 4000);
}
export const useNotice = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => notice,
  );

/** Runs a change and reports the outcome. */
export function useAction<A extends unknown[], R>(run: (...args: A) => Promise<R>, done?: string | ((result: R) => string | null)) {
  const mutation = useMutation({
    mutationFn: (args: A) => run(...args),
    onSuccess: (result) => {
      const text = typeof done === 'function' ? done(result) : done;
      if (text) notify(text);
    },
    onError: (error) => notify(error.message, 'error'),
  });
  return { run: (...args: A) => mutation.mutate(args), pending: mutation.isPending };
}
