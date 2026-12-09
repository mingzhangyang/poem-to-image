import type { Language } from '../translations';
import type { ShareEntitlements } from './shareEntitlements';
import { formatShareBytes, shareCapacityReached, shareQuotaUnknown } from './shareEntitlements';
import { quotaCopy } from './quotaCopy';
import { shareCopy } from './copy';

export function ShareStorageUsage({ language, data, loading, error, retry, compact = false }: {
  language: Language; data: ShareEntitlements | null; loading: boolean;
  error: boolean; retry: () => void; compact?: boolean;
}) {
  const copy = quotaCopy[language];
  if (loading) return <p role="status" className="text-sm text-(--app-muted)">{shareCopy[language].loading}</p>;
  if (error || !data) return (
    <div className="flex flex-wrap items-center gap-2 text-sm text-(--app-muted)">
      <p role="status">{copy.loadFailed}</p>
      <button type="button" className="app-button-secondary min-h-11 px-3 text-xs" onClick={retry}>{copy.retry}</button>
    </div>
  );
  const values = [
    { label: copy.count, value: data.shareCount, max: data.countLimit,
      text: data.shareCount.toLocaleString(language) + ' / ' + data.countLimit.toLocaleString(language) },
    { label: copy.bytes, value: data.usedBytes, max: data.byteLimit,
      text: (data.unknownShareCount ? '≥ ' : '') + formatShareBytes(data.usedBytes, language) + ' / ' + formatShareBytes(data.byteLimit, language) },
  ];
  return <div className="space-y-2 text-sm" data-testid="public-share-usage">
    {values.map(({ label, value, max, text }) => (
      <div key={label}>
        <div className="flex flex-wrap items-baseline justify-between gap-2"><span>{label}</span><strong className="tabular-nums">{text}</strong></div>
        {!compact && <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={Math.min(value, max)}
          aria-valuetext={text} className="mt-1 h-1.5 overflow-hidden rounded-full bg-(--app-accent-100)">
          <div className="h-full rounded-full bg-(--app-brand)" style={{ width: Math.min(100, value / max * 100) + '%' }} />
        </div>}
      </div>
    ))}
    {!compact && <p className="text-xs leading-relaxed text-(--app-muted)">{copy.usageHint}</p>}
    {(data.reservedBytes > 0 || data.reservedCount > 0) && <p className="text-xs text-(--app-muted)">{copy.reserved}: {data.reservedCount.toLocaleString(language)} · {formatShareBytes(data.reservedBytes, language)}</p>}
    {!data.enforced && <p className="text-xs text-(--app-muted)">{copy.rollout}</p>}
    {shareQuotaUnknown(data) && <p role="status" className="text-xs leading-relaxed text-(--app-muted)">{copy.unknown}</p>}
    {shareCapacityReached(data) && <div className="space-y-1 text-xs leading-relaxed text-(--app-muted)">
      <p role="status">{copy.full}</p>
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        <a href="/library" target="_blank" rel="noopener" className="app-accent-link underline">{copy.manage}</a>
        {data.tier === 'free' && <a href="/pricing" target="_blank" rel="noopener" className="app-accent-link underline">{copy.compare}</a>}
      </div>
    </div>}
  </div>;
}
