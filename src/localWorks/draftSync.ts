import { ensureDraftLocalWorkId, readStoredDraft } from '../editorDraft/database';
import { getNavigationDraftFlush } from '../editorDraft/navigation';
import { mirrorDraft } from './mirror';
import { readLocalWorkDraftRevision } from './store';

export interface DraftSync {
  /** The work the stored draft belongs to; null when there is no draft. */
  id: string | null;
  /** False when the library copy is behind the draft and could not be updated. */
  kept: boolean;
}

/**
 * Bring the works library level with the stored draft. The draft and the
 * library are separate databases, so a closed tab or a failed write can leave
 * the copy one or more revisions behind. This runs when the library opens and
 * before another work takes the draft's place. It also gives a draft from
 * before local works existed its ID and first copy.
 */
export async function syncDraftToLibrary(): Promise<DraftSync> {
  // The editor that was just left may still be saving its last edit.
  await getNavigationDraftFlush()?.catch(() => undefined);
  const draft = await ensureDraftLocalWorkId();
  if (!draft) return { id: null, kept: true };
  try {
    if (await readLocalWorkDraftRevision(draft.id) !== draft.revision) {
      const { record, blobs } = await readStoredDraft();
      if (record?.scene.localWorkId !== draft.id) return { id: record?.scene.localWorkId ?? null, kept: false };
      await mirrorDraft(draft.id, record.scene, blobs, record.revision);
    }
    return { id: draft.id, kept: true };
  } catch {
    return { id: draft.id, kept: false };
  }
}
