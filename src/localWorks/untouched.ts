import type { EditorDraftState } from '../editorDraft/format';
import { createDefaultEditorDocument } from '../editor/defaultDocument';
import { isDeepEqual } from '../hooks/useStructuralMemo';
import { LANGUAGES } from '../translations';

/**
 * Whether an artwork is still exactly what the editor starts with: a blank new
 * artwork or the first-visit example, in any language. Such a scene is not the
 * person's work yet, so it does not become an entry in the works library.
 */
export function isUntouchedArtwork(artwork: EditorDraftState): boolean {
  return LANGUAGES.some((language) => isDeepEqual(artwork, createDefaultEditorDocument(language, true))
    || isDeepEqual(artwork, createDefaultEditorDocument(language)));
}
