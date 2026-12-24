import { ensureDraftLocalWorkId, readStoredDraft } from '../editorDraft/database';
import { listLocalWorks, saveLocalWork } from './store';

/**
 * Before local works existed the browser kept one draft. Make sure that
 * draft is in the library even if it has not been edited since: give it an
 * ID and copy it once. Later edits keep the copy current through the editor.
 * Returns the ID of the work the editor's draft belongs to.
 */
export async function ensureDraftInLibrary(): Promise<string | null> {
  const id = await ensureDraftLocalWorkId();
  if (!id) return null;
  const works = await listLocalWorks();
  if (works.some((work) => work.id === id)) return id;
  const { record, blobs } = await readStoredDraft();
  if (record && record.scene.localWorkId === id) await saveLocalWork(id, record.scene, blobs);
  return id;
}
