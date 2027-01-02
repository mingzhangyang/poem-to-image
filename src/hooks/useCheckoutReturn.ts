import { useEffect, useState } from 'react';

/** What the visitor should be told after coming back from Stripe Checkout. */
export type CheckoutOutcome = 'confirming' | 'fulfilled' | 'pending' | 'review' | 'canceled';

export interface CheckoutReturn {
  outcome: CheckoutOutcome;
  /** Stripe session ID: the reference support uses to find the order. */
  reference: string | null;
}

interface CheckoutStatusResponse {
  fulfilled?: boolean;
  status?: string;
}

interface UseCheckoutReturnParams {
  getToken: () => Promise<string | null>;
  refetchBalance: () => void | Promise<void>;
  refetchHistory?: () => void | Promise<void>;
  /** Hold the return parameters in the URL until the account is known. */
  enabled?: boolean;
}

const MAX_ATTEMPTS = 5;
const RETRY_DELAY_MS = 2000;

function readCheckoutReturn(): CheckoutReturn | null {
  const params = new URLSearchParams(window.location.search);
  const billing = params.get('billing');
  if (billing === 'cancel') return { outcome: 'canceled', reference: null };
  if (billing === 'success') return { outcome: 'confirming', reference: params.get('session_id') };
  return null;
}

function cleanupBillingSearchParams() {
  const url = new URL(window.location.href);
  url.searchParams.delete('billing');
  url.searchParams.delete('session_id');
  window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
}

/** Returns a final outcome, or null when it is worth asking again. */
async function checkStatus(
  sessionId: string,
  getToken: () => Promise<string | null>,
  signal: AbortSignal,
): Promise<CheckoutOutcome | null> {
  try {
    const token = await getToken();
    signal.throwIfAborted();
    const response = await fetch(
      `/api/billing/checkout-status?session_id=${encodeURIComponent(sessionId)}`,
      { headers: token ? { Authorization: `Bearer ${token}` } : {}, signal },
    );
    if (!response.ok) return null;
    const payload = (await response.json()) as CheckoutStatusResponse;
    if (payload.fulfilled) return 'fulfilled';
    return payload.status === 'needs_review' ? 'review' : null;
  } catch {
    return null;
  }
}

export function useCheckoutReturn({
  getToken,
  refetchBalance,
  refetchHistory,
  enabled = true,
}: UseCheckoutReturnParams): CheckoutReturn | null {
  const [checkoutReturn, setCheckoutReturn] = useState(readCheckoutReturn);

  useEffect(() => {
    if (!enabled) return;
    const pending = readCheckoutReturn();
    if (!pending) return;
    if (pending.outcome === 'canceled') {
      cleanupBillingSearchParams();
      return;
    }

    const controller = new AbortController();
    const { signal } = controller;
    const { reference } = pending;

    const confirm = async () => {
      let outcome: CheckoutOutcome | null = null;
      for (let attempt = 0; reference && !outcome && attempt < MAX_ATTEMPTS; attempt += 1) {
        if (attempt > 0) await new Promise((resolve) => window.setTimeout(resolve, RETRY_DELAY_MS));
        if (signal.aborted) return;
        outcome = await checkStatus(reference, getToken, signal);
      }
      if (signal.aborted) return;

      setCheckoutReturn({ outcome: outcome ?? 'pending', reference });
      cleanupBillingSearchParams();
      await Promise.all([refetchBalance(), refetchHistory?.()]);
    };

    void confirm();

    return () => controller.abort();
  }, [enabled, getToken, refetchBalance, refetchHistory]);

  return enabled ? checkoutReturn : null;
}
