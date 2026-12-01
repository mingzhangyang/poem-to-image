import { useCallback } from 'react';
import { useAppAuth } from '../context/auth';
import { useCloudOwner, useCloudQuery } from '../cloudProjects/useCloudQueries';
import type { CloudRequestOwner } from '../cloudProjects/api';
import { getShareEntitlements } from './shareEntitlements';

/** Tag responses with their account even when a recovery dialog stays mounted. */
export function useShareEntitlements(enabled = true) {
  const auth = useAppAuth();
  const accountId = auth.isLoaded && auth.isSignedIn ? auth.userId : null;
  const makeOwner = useCloudOwner(accountId);
  const query = useCallback(async (owner: CloudRequestOwner) => ({
    accountId, usage: await getShareEntitlements(owner),
  }), [accountId]);
  const active = enabled && !!accountId;
  const state = useCloudQuery(makeOwner, query, active);
  const data = active && state.data?.accountId === accountId ? state.data.usage : null;
  return { data, loading: active && (state.loading || (!data && !state.error)),
    error: active && state.error, refetch: state.refetch };
}
