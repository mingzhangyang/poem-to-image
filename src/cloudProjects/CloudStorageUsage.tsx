import type { Language } from '../translations';
import type { CloudProjectUsage } from './api';
import { privateLibraryCopy } from './libraryCopy';
import { cloudProjectCopy } from './copy';

export function formatCloudBytes(bytes: number, language: Language): string {
  const unit = bytes >= 1_000_000 ? 'MB' : bytes >= 1_000 ? 'KB' : 'B';
  const divisor = unit === 'MB' ? 1_000_000 : unit === 'KB' ? 1_000 : 1;
  return new Intl.NumberFormat(language, { maximumFractionDigits: 2 }).format(bytes / divisor) + ' ' + unit;
}

/** Use the authoritative quota and actual counts; display temporary bytes
 * independently. The visual bars clamp at 100%, not the textual values.
 */
export function CloudStorageUsage({ language, data, loading, error, retry }: {
  language: Language;
  data: CloudProjectUsage | null;
  loading: boolean;
  error: boolean;
  retry: () => void;
}) {
  const copy = privateLibraryCopy[language];
  if (loading) return <p role="status" className="text-sm text-(--app-muted)">{cloudProjectCopy[language].working}</p>;
  if (error || !data) return (
    <div className="flex flex-wrap items-center gap-2 text-sm text-(--app-muted)">
      <p role="status">{copy.usageFailed}</p>
      <button type="button" className="app-button-secondary min-h-11 px-3 text-xs" onClick={retry}>{copy.reload}</button>
    </div>
  );
  const over = data.projectCount > data.projectLimit || data.usedBytes > data.byteLimit;
  const values = [
    { label: copy.projects, value: data.projectCount, max: data.projectLimit,
      text: data.projectCount.toLocaleString(language) + ' / ' + data.projectLimit.toLocaleString(language) },
    { label: copy.used, value: data.usedBytes, max: data.byteLimit,
      text: formatCloudBytes(data.usedBytes, language) + ' / ' + formatCloudBytes(data.byteLimit, language) },
  ];
  return (
    <div className="space-y-3">
      {values.map(({ label, value, max, text }) => (
        <div key={label}>
          <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-sm">
            <span>{label}</span><strong className="tabular-nums">{text}</strong>
          </div>
          <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={max}
            aria-valuenow={Math.min(value, max)} aria-valuetext={text}
            className="h-1.5 overflow-hidden rounded-full bg-(--app-accent-100)">
            <div className="h-full rounded-full bg-(--app-brand)" style={{ width: Math.min(100, value / max * 100) + '%' }} />
          </div>
        </div>
      ))}
      <p className="text-xs leading-relaxed text-(--app-muted)">{copy.historyUsage}</p>
      {data.reservedBytes > 0 && <p className="text-xs text-(--app-muted)">{copy.reserved}: {formatCloudBytes(data.reservedBytes, language)}</p>}
      {data.cleanupBytes > 0 && <p className="text-xs text-(--app-muted)">{copy.cleanup}: {formatCloudBytes(data.cleanupBytes, language)}</p>}
      {over && <p role="status" className="text-xs leading-relaxed text-(--app-muted)">{copy.overLimit}</p>}
    </div>
  );
}
