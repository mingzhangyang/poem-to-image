import { useEffect, useRef, useState } from 'react';
import { ImageOff, Lock } from 'lucide-react';
import { readCloudThumbnail, type CloudProject } from '../../cloudProjects/api';
import type { MakeCloudOwner } from '../../cloudProjects/useCloudQueries';

/** Start authenticated reads near the viewport. Blob URLs are never written
 * to storage and are revoked on removal, revision change or account unmount.
 */
export function PrivateProjectThumbnail({ project, makeOwner, retainedVersion = false }: { project: CloudProject; makeOwner: MakeCloudOwner; retainedVersion?: boolean }) {
  const frameRef = useRef<HTMLSpanElement>(null);
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    if (!project.hasThumbnail) return;
    const controller = new AbortController();
    const owner = makeOwner(controller.signal);
    let objectUrl: string | null = null;
    let started = false;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const start = () => {
      if (started || controller.signal.aborted || !owner.isCurrent()) return;
      started = true;
      timeout = setTimeout(() => controller.abort(), 15_000);
      void readCloudThumbnail(owner, project, retainedVersion).then(blob => {
        if (controller.signal.aborted || !owner.isCurrent()) return;
        objectUrl = URL.createObjectURL(blob);
        setSrc(objectUrl);
      }).catch(() => {
        // Missing or stale previews don't hide the editable project.
      }).finally(() => { if (timeout !== undefined) clearTimeout(timeout); });
    };
    let observer: IntersectionObserver | undefined;
    if (typeof IntersectionObserver !== 'undefined' && frameRef.current) {
      observer = new IntersectionObserver(entries => {
        if (entries.some(entry => entry.isIntersecting)) { observer?.disconnect(); start(); }
      }, { rootMargin: '160px' });
      observer.observe(frameRef.current);
    } else start();
    return () => {
      observer?.disconnect();
      controller.abort();
      if (timeout !== undefined) clearTimeout(timeout);
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [project, makeOwner, retainedVersion]);

  return (
    <span ref={frameRef} className="library-thumb-frame">
      {src ? <img src={src} alt="" className="library-thumb" decoding="async" onError={() => setSrc(null)} />
        : project.hasThumbnail ? <ImageOff size={22} aria-hidden="true" /> : <Lock size={22} aria-hidden="true" />}
    </span>
  );
}
