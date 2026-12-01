import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { cloudOpenNonce, takeCloudOpen } from './navigation';
import type { CloudProject } from './api';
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

function AccountCloudAction(props: CloudEditorProps & { accountId: string; isAccountCurrent: () => boolean; getToken: () => Promise<string | null> }) {
  const [visited, setVisited] = useState(false);
  const [open, setOpen] = useState(false);
  const label = labels[props.language];
  const location = useLocation();
  const nonce = cloudOpenNonce(location.state);
  const [entry, setEntry] = useState<CloudProject | null>(null);
  useEffect(() => {
    if (!nonce) return;
    const project = takeCloudOpen(nonce, props.accountId);
    if (project) { setEntry(project); setVisited(true); setOpen(true); }
  }, [nonce, props.accountId]);
  return (
    <>
      <button type="button" aria-label={label} title={label} aria-haspopup="dialog" aria-expanded={open}
        onClick={() => { setVisited(true); setOpen(true); }}
        className="app-icon-button flex h-9 w-9 items-center justify-center rounded-full text-(--app-accent-700) lg:h-10 lg:w-10">
        <Cloud aria-hidden="true" size={17}/>
      </button>
      {visited && <Suspense fallback={open ? <span role="status" aria-label={label} className="px-1">…</span> : null}>
        <CloudProjectDialog {...props} initialProject={entry} isOpen={open} onClose={() => { setOpen(false); setEntry(null); }} />
      </Suspense>}
    </>
  );
}

export function CloudProjectAction(props: CloudEditorProps) {
  const { isLoaded, isSignedIn, userId, getToken } = useAppAuth();
  const account = isLoaded && isSignedIn ? userId : null;
  const lifetime = useRef({ account });
  if (lifetime.current.account !== account) lifetime.current = { account };
  const owner = lifetime.current;
  if (!account) return null;
  // Lease identity (not just account string) rejects A -> B -> A late work
  // even before passive effect cleanup. The dialog never displays old data.
  return <AccountCloudAction key={account} accountId={account} {...props} getToken={getToken}
    isAccountCurrent={() => lifetime.current === owner} />;
}
