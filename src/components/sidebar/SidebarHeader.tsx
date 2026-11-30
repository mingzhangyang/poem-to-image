import type { TranslateFn } from '../../types';
import { useAppAuth } from '../../context/auth';
import { Logo } from '../logo';

interface SidebarHeaderProps {
  t: TranslateFn;
  balance?: number | null;
}

/** App title, subtitle and credits at the top of the mobile Settings sheet. */
export function SidebarHeader({ t, balance }: SidebarHeaderProps) {
  const { isSignedIn } = useAppAuth();

  return (
    <div className="app-surface-header px-4 py-4 flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h1
          className="text-xl sm:text-2xl font-semibold flex items-center gap-2 text-(--app-accent-900)"
          style={{ fontFamily: 'var(--app-font-display)' }}
        >
          <Logo className="w-7 h-7" />
          <span className="truncate">{t('appTitle')}</span>
        </h1>
        <p
          className="text-sm text-(--app-accent-500) mt-1"
          style={{ fontFamily: 'var(--app-font-display)' }}
        >
          {t('subtitle')}
        </p>
        {isSignedIn && balance !== null && balance !== undefined && (
          <p className="text-xs text-(--app-accent-600) mt-0.5 font-medium">
            {balance} {t('credits')}
          </p>
        )}
      </div>
    </div>
  );
}
