import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { cloudOpenNonce, pendingCloudOpenExpiry, takeCloudOpen, withoutCloudOpenNonce } from './navigation';
import type { CloudOpenProject } from './api';
import { Cloud } from 'lucide-react';
import { useAppAuth } from '../context/auth';
import type { CloudEditorProps } from './CloudProjectDialog';

// Keep codec, API, dialog and eight-language copy out of the guest editor
// startup path. Nothing is fetched from cloud projects merely by signing in.
const CloudProjectDialog = lazy(async () => ({ default: (await import('./CloudProjectDialog')).CloudProjectDialog }));
const labels = {
  en: 'Cloud projects', 'zh-CN': '云端作品', 'zh-TW': '雲端作品', ja: 'クラウド作品',
  ko: '클라우드 작품', es: 'Proyectos en la nube', fr: 'Projets dans le cloud', de: 'Cloud-Projekte',
} as const;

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

type CloudActionProps = CloudEditorProps & { libraryProject: CloudOpenProject | null; onHandoffClose: () => void };

function AccountCloudAction({ libraryProject, onHandoffClose, ...props }: CloudActionProps & { isAccountCurrent: () => boolean; getToken: () => Promise<string | null> }) {
  const [visited, setVisited] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const open = manualOpen || libraryProject !== null;
  const label = labels[props.language];
  return (
    <>
      <button type="button" aria-label={label} title={label} aria-haspopup="dialog" aria-expanded={open}
        onClick={() => { setVisited(true); setManualOpen(true); }}
        className="app-icon-button flex h-9 w-9 items-center justify-center rounded-full text-(--app-accent-700) lg:h-10 lg:w-10">
        <Cloud aria-hidden="true" size={17}/>
      </button>
      {(visited || libraryProject !== null) && <Suspense fallback={open ? <span role="status" aria-label={label} className="px-1">…</span> : null}>
        <CloudProjectDialog {...props} initialProject={libraryProject} isOpen={open}
          onClose={() => { setVisited(true); setManualOpen(false); onHandoffClose(); }} />
      </Suspense>}
    </>
  );
}

export function CloudProjectAction(props: CloudActionProps) {
  const { isLoaded, isSignedIn, userId, getToken } = useAppAuth();
  const account = isLoaded && isSignedIn ? userId : null;
  const lifetime = useRef({ account });
  if (lifetime.current.account !== account) lifetime.current = { account };
  const owner = lifetime.current;
  if (!account) return null;
  // Lease identity (not just account string) rejects A -> B -> A late work
  // even before passive effect cleanup. The dialog never displays old data.
  return <AccountCloudAction key={account} {...props} getToken={getToken}
    isAccountCurrent={() => lifetime.current === owner} />;
}
