import { useCallback, useEffect, useRef, useState } from 'react';
import { parseCreatorEntitlements, type CreatorEntitlements } from '../creatorEntitlements';

interface EntitlementView {
  data: CreatorEntitlements | null;
  isLoading: boolean;
  hasError: boolean;
}

/** Mount within an account view keyed by the authenticated Clerk user ID. */
export function useCreatorEntitlements(userId: string | null, getToken: () => Promise<string | null>) {
  const [view, setView] = useState<EntitlementView>({ data: null, isLoading: !!userId, hasError: false });
  const active = useRef(false);
  const pending = useRef<AbortController | null>(null);

  const refetch = useCallback(async () => {
    if (!userId || !active.current) return;
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    const current = () => active.current && pending.current === controller;
    setView({ data: null, isLoading: true, hasError: false });
    // Also bound a stalled token lookup; it must not leave the panel loading
    // indefinitely or dispatch a late request after an identity change.
    const timeout = window.setTimeout(() => {
      controller.abort();
      if (current()) {
        pending.current = null;
        setView({ data: null, isLoading: false, hasError: true });
      }
    }, 15_000);
    try {
      const token = await getToken();
      if (!current() || controller.signal.aborted) return;
      if (!token) throw new Error('ENTITLEMENTS_AUTH_UNAVAILABLE');
      const response = await fetch('/api/me/entitlements', {
        cache: 'no-store', signal: controller.signal,
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) throw new Error('ENTITLEMENTS_HTTP_ERROR');
      const data = parseCreatorEntitlements(await response.json() as unknown, userId);
      if (current() && !controller.signal.aborted) {
        setView({ data, isLoading: false, hasError: false });
      }
    } catch {
      if (current() && !controller.signal.aborted) {
        setView({ data: null, isLoading: false, hasError: true });
      }
    } finally {
      window.clearTimeout(timeout);
      if (current()) pending.current = null;
    }
  }, [getToken, userId]);

  useEffect(() => {
    active.current = true;
    void refetch();
    return () => {
      active.current = false;
      pending.current?.abort();
      pending.current = null;
    };
  }, [refetch]);

  return { ...view, refetch };
}
