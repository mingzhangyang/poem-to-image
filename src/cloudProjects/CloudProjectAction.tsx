import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { cloudOpenNonce, pendingCloudOpenExpiry, takeCloudOpen, withoutCloudOpenNonce } from './navigation';
import type { CloudOpenProject } from './api';
import { useAppAuth } from '../context/auth';
import type { CloudEditorProps } from './CloudProjectDialog';

// Lazy-load the work controls; snapshot encoding and cloud requests remain
// behind an explicit user action.
const CloudProjectDialog = lazy(async () => ({ default: (await import('./CloudProjectDialog')).CloudProjectDialog }));
/** One owner for the Library handoff and onboarding suppression. The nonce
 * is only a lookup key; the confirmation survives replacing history state.
 */
export function useCloudLibraryHandoff() {
  const { isLoaded, isSignedIn, userId } = useAppAuth();
  const account = isLoaded && isSignedIn ? userId : null;
  const location = useLocation();
  const navigate = useNavigate();
  const nonce = cloudOpenNonce(location.state);
  const [entry, setEntry] = useState<{ accountId: string; project: CloudOpenProject } | null>(null);
  const handledLocation = useRef<string | null>(null);
  const [expiredNonce, setExpiredNonce] = useState<string | null>(null);
  const expiresAt = pendingCloudOpenExpiry(nonce, isLoaded ? account : undefined);
  const project = entry && entry.accountId === account ? entry.project : null;

  // If auth is still loading, do not keep onboarding suppressed past expiry.
  useEffect(() => {
    if (expiresAt === null) return;
    const timer = window.setTimeout(() => setExpiredNonce(nonce), Math.max(0, expiresAt - Date.now()));
    return () => window.clearTimeout(timer);
  }, [nonce, expiresAt]);

  useEffect(() => {
    setEntry(current => current?.accountId === account ? current : null);
  }, [account]);

  useEffect(() => {
    if (nonce === null) { handledLocation.current = null; return; }
    if (!isLoaded || handledLocation.current === location.key) return;
    // StrictMode replays effects. Consume and replace this entry only once.
    handledLocation.current = location.key;
    const selected = takeCloudOpen(nonce, account);
    setEntry(selected && account ? { accountId: account, project: selected } : null);
    void navigate({ pathname: location.pathname, search: location.search, hash: location.hash }, {
      replace: true, state: withoutCloudOpenNonce(location.state),
    });
  }, [nonce, isLoaded, account, location, navigate]);

  return { project, pending: expiresAt !== null && expiredNonce !== nonce, close: () => setEntry(null) };
}

type CloudActionProps = CloudEditorProps & {
  libraryProject: CloudOpenProject | null;
  onHandoffClose: () => void;
  desktopTarget: HTMLElement | null;
  mobileTarget: HTMLElement | null;
};

export function CloudProjectAction({ libraryProject, onHandoffClose, ...props }: CloudActionProps) {
  const { isLoaded, isSignedIn, userId, getToken } = useAppAuth();
  const account = isLoaded && isSignedIn ? userId : null;
  const lifetime = useRef({ account, isLoaded });
  if (lifetime.current.account !== account || lifetime.current.isLoaded !== isLoaded) lifetime.current = { account, isLoaded };
  const owner = lifetime.current;
  return (
    <Suspense fallback={null}>
      <CloudProjectDialog key={account ?? (isLoaded ? 'guest' : 'loading')} {...props}
        accountId={account} authLoaded={isLoaded} getToken={getToken}
        initialProject={libraryProject} onClose={onHandoffClose}
        isAccountCurrent={() => lifetime.current === owner} />
    </Suspense>
  );
}
