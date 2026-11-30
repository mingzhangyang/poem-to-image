import { useState } from 'react';
import type { TranslationKey } from '../../translations';

/** Session-only filters and edit forms survive navigation and layout changes. */
export function useTemplatePanelSession() {
  const [personalOpen, setPersonalOpen] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [libraryCategory, setLibraryCategory] = useState<TranslationKey | 'all'>('all');
  const [librarySearch, setLibrarySearch] = useState('');
  return { personalOpen, setPersonalOpen, deletingId, setDeletingId, renamingId, setRenamingId, renameValue, setRenameValue, libraryCategory, setLibraryCategory, librarySearch, setLibrarySearch };
}

