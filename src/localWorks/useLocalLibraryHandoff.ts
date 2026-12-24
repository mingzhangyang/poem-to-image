import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { hydrateStoredDraft, releaseDraftObjectUrls } from '../editorDraft/assetRegistry';
import { readDraftWorkBinding, type DraftWorkBinding } from '../editorDraft/workBinding';
import type { EditorDocument } from '../editorDocument';
import { localOpenNonce, takeLocalOpen, withoutLocalOpenNonce } from './navigation';
import { readLocalWork } from './store';

/** Open a local work, or start a new artwork, when the Library hands one over. */
export function useLocalLibraryHandoff({ prepare, open, startNew, onFailed }: {
  /** Keep the current work before it is replaced; false means stay with it. */
  prepare: () => Promise<boolean>;
  open: (document: EditorDocument, id: string, cloud: DraftWorkBinding | null) => Promise<boolean>;
  startNew: () => Promise<boolean>;
  onFailed: () => void;
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const nonce = localOpenNonce(location.state);
  const handledLocation = useRef<string | null>(null);
  const [busy, setBusy] = useState(false);
  const latest = useRef({ prepare, open, startNew, onFailed });
  latest.current = { prepare, open, startNew, onFailed };

  useEffect(() => {
    if (nonce === null) { handledLocation.current = null; return; }
    if (handledLocation.current === location.key) return;
    // StrictMode replays effects. Consume and replace this entry only once.
    handledLocation.current = location.key;
    const request = takeLocalOpen(nonce);
    void navigate({ pathname: location.pathname, search: location.search, hash: location.hash }, {
      replace: true, state: withoutLocalOpenNonce(location.state),
    });
    if (!request) return;
    setBusy(true);
    const run = async () => {
      if (!await latest.current.prepare()) return true;
      if (request.kind === 'new') return latest.current.startNew();
      const { record, blobs } = await readLocalWork(request.id);
      const hydrated = hydrateStoredDraft({ version: 2, revision: 1, scene: record.scene }, blobs);
      let adopted = false;
      try {
        if (!hydrated.state) throw new Error('LOCAL_WORK_INVALID');
        const { work: _work, localWorkId: _id, ...artwork } = hydrated.state;
        void _work; void _id;
        const result = latest.current.open({ ...artwork, presetSize: artwork.presetSize ?? 'custom' },
          request.id, readDraftWorkBinding(record.cloud));
        adopted = true;
        return await result;
      } finally {
        if (!adopted) releaseDraftObjectUrls(hydrated.objectUrls);
      }
    };
    void run().then((ok) => { if (!ok) latest.current.onFailed(); }, () => latest.current.onFailed())
      .finally(() => setBusy(false));
  }, [nonce, location, navigate]);

  return { pending: nonce !== null || busy };
}
