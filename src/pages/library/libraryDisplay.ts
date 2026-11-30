import type { LocalShare } from '../../sharing/shareLibrary';
import { shareCopy } from '../../sharing/copy';
import type { Language } from '../../translations';

export function shareUrl(id: string): string {
  return new URL('/s/' + id, window.location.origin).toString();
}

export function formatLocalDate(value: string, language: Language): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString(language, { year: 'numeric', month: 'short', day: 'numeric' });
}

export function localStatus(share: LocalShare, language: Language): string {
  const copy = shareCopy[language];
  return share.state === 'published' ? copy.libraryPublished
    : share.state === 'pending' ? copy.libraryPending : copy.libraryUnverified;
}
