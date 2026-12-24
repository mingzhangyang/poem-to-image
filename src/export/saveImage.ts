/** Saving an image where the visitor expects to find it.
 *
 * iPhone and iPad browsers put an `<a download>` image in the Files app. Only
 * the native share sheet offers "Save Image", which adds it to Photos. */

type ShareNavigator = Pick<Navigator, 'userAgent' | 'platform' | 'maxTouchPoints'>
  & Partial<Pick<Navigator, 'share' | 'canShare'>>;

export function downloadUrl(url: string, filename: string) {
  const link = document.createElement('a');
  link.download = filename;
  link.href = url;
  link.click();
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  downloadUrl(url, filename);
  URL.revokeObjectURL(url);
}

export function supportsFileShare(nav: ShareNavigator | undefined = globalThis.navigator) {
  // navigator.share alone may support URLs/text but not image files.
  // Rely on it only when the device explicitly confirms Web Share Level 2
  // file support.
  if (!nav
    || typeof nav.share !== 'function'
    || typeof nav.canShare !== 'function'
    || typeof File === 'undefined') {
    return false;
  }

  try {
    const probeFile = new File(['share'], 'share-test.png', { type: 'image/png' });
    return nav.canShare({ files: [probeFile] });
  } catch {
    return false;
  }
}

/** True on iPhone and iPad (which reports itself as a Mac) with file sharing. */
export function savesThroughShareSheet(nav: ShareNavigator | undefined = globalThis.navigator) {
  if (!nav) return false;
  const isAppleMobile = /iPad|iPhone|iPod/.test(nav.userAgent)
    || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1);
  return isAppleMobile && supportsFileShare(nav);
}

export type ShareSheetResult = 'shared' | 'cancelled' | 'needs-tap' | 'failed';

/** Open the share sheet with the image alone. The browser only allows this
 * shortly after a tap; `needs-tap` means that it no longer counted the tap,
 * typically because preparing the image took too long. */
export async function openShareSheet(file: File, nav: ShareNavigator = navigator): Promise<ShareSheetResult> {
  try {
    if (!nav.share || !nav.canShare?.({ files: [file] })) return 'failed';
    await nav.share({ files: [file] });
    return 'shared';
  } catch (error) {
    const name = error instanceof Error ? error.name : '';
    if (name === 'AbortError') return 'cancelled';
    return name === 'NotAllowedError' ? 'needs-tap' : 'failed';
  }
}
