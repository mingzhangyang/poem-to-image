import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useAppAuth } from '../context/auth';
import type { CloudRequestOwner } from './api';

export type MakeCloudOwner = (signal: AbortSignal) => CloudRequestOwner;

/** Route/account lifetime, independent of how often Clerk refreshes its token.
 * Consumers are keyed by account and never retain data in browser storage.
 */
export function useCloudOwner(accountId: string | null): MakeCloudOwner {
  const auth = useAppAuth();
  const authRef = useRef(auth);
  authRef.current = auth;
  const lease = useRef<object | null>(null);
  useLayoutEffect(() => {
    const current = {};
    lease.current = current;
    return () => { if (lease.current === current) lease.current = null; };
  }, [accountId]);
  return useCallback((signal: AbortSignal) => {
    const current = lease.current;
    const isCurrent = () => !!accountId && current !== null && lease.current === current
      && authRef.current.isLoaded && authRef.current.isSignedIn && authRef.current.userId === accountId;
    return { signal, isCurrent, getToken: () => isCurrent() ? authRef.current.getToken() : Promise.resolve(null) };
  }, [accountId]);
}

interface QueryState<T> {
  data: T | null;
  loading: boolean;
  error: boolean;
}

export function useCloudQuery<T>(makeOwner: MakeCloudOwner, query: (owner: CloudRequestOwner) => Promise<T>, enabled = true) {
  const [state, setState] = useState<QueryState<T>>({ data: null, loading: enabled, error: false });
  const running = useRef<AbortController | null>(null);
  const refetch = useCallback(async () => {
    if (!enabled) return;
    running.current?.abort();
    const controller = new AbortController();
    running.current = controller;
    const owner = makeOwner(controller.signal);
    if (!owner.isCurrent()) { running.current = null; return; }
    const current = () => running.current === controller && owner.isCurrent();
    setState({ data: null, loading: true, error: false });
    const timer = setTimeout(() => controller.abort(), 15_000);
    try {
      const data = await query(owner);
      if (current() && !controller.signal.aborted) setState({ data, loading: false, error: false });
    } catch {
      if (current()) setState({ data: null, loading: false, error: true });
    } finally {
      clearTimeout(timer);
      if (running.current === controller) running.current = null;
    }
  }, [enabled, makeOwner, query]);

  useEffect(() => {
    void refetch();
    return () => {
      running.current?.abort();
      running.current = null;
    };
  }, [refetch]);

  return { ...state, refetch };
}
