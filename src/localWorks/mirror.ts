import type { LocalEditorDraftState } from '../editorDraft/format';
import { readDraftWorkBinding } from '../editorDraft/workBinding';
import { artworkOnly, saveLocalWork } from './store';
import { isUntouchedArtwork } from './untouched';

/** Copy one stored draft revision, with its cloud link, into the works library. */
export function mirrorDraft(id: string, scene: LocalEditorDraftState, assets: ReadonlyMap<string, Blob>, draftRevision: number): Promise<void> {
  return saveLocalWork(id, scene, assets, {
    cloud: readDraftWorkBinding(scene.work),
    draftRevision,
    onlyIfPresent: isUntouchedArtwork(artworkOnly(scene)),
  });
}
