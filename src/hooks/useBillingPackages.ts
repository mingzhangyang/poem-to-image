import { useCallback, useEffect, useState } from 'react';
import type { BillingPackage } from '../types/billing';
import { parseBillingPackages } from '../billingPackages';

export type { BillingPackage } from '../types/billing';

interface UseBillingPackagesResult {
  packages: BillingPackage[];
  isLoading: boolean;
  hasError: boolean;
  retry: () => void;
}

export function useBillingPackages(): UseBillingPackagesResult {
  const [packages, setPackages] = useState<BillingPackage[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [hasError, setHasError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => {
    setPackages([]);
    setHasError(false);
    setIsLoading(true);
    setAttempt((current) => current + 1);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    const timeout = setTimeout(() => controller.abort(), 10_000);

    void (async () => {
      try {
        const response = await fetch('/api/billing/packages', { signal: controller.signal });
        if (!response.ok) throw new Error('Billing packages unavailable.');
        const next = parseBillingPackages(await response.json());
        if (!cancelled) setPackages(next);
      } catch {
        if (!cancelled) {
          setPackages([]);
          setHasError(true);
        }
      } finally {
        clearTimeout(timeout);
        if (!cancelled) setIsLoading(false);
      }
    })();

    return () => {
      cancelled = true;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [attempt]);

  return { packages, isLoading, hasError, retry };
}
