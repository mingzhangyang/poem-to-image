import type {
  PoemContentData,
  PoemLayerStyle,
  TemplateBackgroundConfig,
  TemplateDecorationsConfig,
  TemplateTypographyConfig,
} from '../types';

import type { DraftWorkBinding } from './workBinding';

export const DB_NAME = 'inkpoem-editor-drafts';
export const DB_VERSION = 1;
export const DOCUMENT_STORE = 'documents';
export const ASSET_STORE = 'assets';
export const DOCUMENT_KEY = 'current';
export const ASSET_PREFIX = 'draft-asset:';
export const LEGACY_KEY = 'inkpoem.editor-state.v1';
export const LEGACY_LIMIT_BYTES = 3_000_000;
export const EMERGENCY_KEY = 'inkpoem.editor-pending.v2';

/** The complete artwork, not a representation with image layers removed. */
export interface EditorDraftState {
  poem: PoemContentData;
  poemStyle: PoemLayerStyle;
  canvasWidth: number;
  canvasHeight: number;
  presetSize?: string;
  background: TemplateBackgroundConfig;
  typography: TemplateTypographyConfig;
  decorations: TemplateDecorationsConfig;
}

export interface LocalEditorDraftState extends EditorDraftState {
  work?: DraftWorkBinding;
  /** The browser-local work this draft is mirrored into (see src/localWorks). */
  localWorkId?: string;
}

export interface StoredDraft {
  version: 2;
  revision: number;
  scene: LocalEditorDraftState;
}

export interface LoadedEditorDraft {
  state: LocalEditorDraftState | null;
  revision: number;
  objectUrls: string[];
  recoveredPending: boolean;
}

export class DraftConflictError extends Error {
  constructor() {
    super('DRAFT_CONFLICT');
    this.name = 'DraftConflictError';
  }
}
