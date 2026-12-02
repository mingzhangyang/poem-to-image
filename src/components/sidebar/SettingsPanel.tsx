import { ChevronRight, CreditCard, FileText, Globe, Info, Loader2, LogIn, Shield } from 'lucide-react';
import { Link } from 'react-router-dom';
import { EditorRouteLink } from './EditorRouteLink';
import { AuthSignInButton, AuthUserButton } from '../auth/ClerkUi';
import { useAppAuth } from '../../context/auth';
import type { BillingSectionProps, TranslateFn } from '../../types';
import type { Language } from '../../translations';

const CLERK_CONFIGURED = !!import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;

const LANGUAGES: Array<{ value: Language; label: string }> = [
  { value: 'en', label: 'English' },
  { value: 'zh-CN', label: '简体中文' },
  { value: 'zh-TW', label: '繁體中文' },
  { value: 'ja', label: '日本語' },
  { value: 'ko', label: '한국어' },
  { value: 'es', label: 'Español' },
  { value: 'fr', label: 'Français' },
  { value: 'de', label: 'Deutsch' },
];

interface SettingsPanelProps {
  t: TranslateFn;
  language: Language;
  onLanguageChange: (value: Language) => void;
  billing: Pick<BillingSectionProps, 'balance' | 'isLoadingBalance'>;
  canLeaveEditor: () => boolean;
}

function SectionTitle({ icon, label }: { icon: import('react').ReactNode; label: string }) {
  return (
    <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--app-accent-500)] mb-3">
      {icon}
      <span>{label}</span>
    </div>
  );
}

export function SettingsPanel({ t, language, onLanguageChange, billing, canLeaveEditor }: SettingsPanelProps) {
  const { isSignedIn, user } = useAppAuth();
  const email = user?.primaryEmailAddress?.emailAddress;

  return (
    <div className="app-sidebar-scrollbar flex-1 overflow-y-auto p-4 sm:p-6 space-y-7">

      {/* Language */}
      <section>
        <SectionTitle icon={<Globe className="w-3.5 h-3.5" />} label={t('language')} />
        <div className="grid grid-cols-2 gap-1.5">
          {LANGUAGES.map((lang) => (
            <button
              key={lang.value}
              type="button"
              onClick={() => onLanguageChange(lang.value)}
              aria-pressed={language === lang.value}
              className="app-choice px-3 py-2 text-left text-sm"
            >
              {lang.label}
            </button>
          ))}
        </div>
      </section>

      {/* Account — compact status row */}
      <section>
        <SectionTitle icon={<CreditCard className="w-3.5 h-3.5" />} label={t('account')} />
        {!isSignedIn ? (
          <div className="app-soft-surface rounded-xl p-4 text-center space-y-3">
            <p className="text-sm text-(--app-accent-500)">{t('errSignInRequired')}</p>
            {CLERK_CONFIGURED ? (
              <AuthSignInButton mode="modal">
                <button
                  type="button"
                  className="app-button-primary inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium"
                >
                  <LogIn className="w-4 h-4" /> {t('signIn')}
                </button>
              </AuthSignInButton>
            ) : (
              <p className="text-xs text-[rgba(34,48,52,0.4)]">Set VITE_CLERK_PUBLISHABLE_KEY to enable auth.</p>
            )}
          </div>
        ) : (
          <Link
            to="/account"
            className="app-soft-surface flex items-center justify-between gap-3 p-3 rounded-xl hover:border-[var(--app-accent-200)] hover:bg-[rgba(237,244,243,0.6)] transition-colors"
          >
            <div className="flex items-center gap-2 min-w-0">
              {CLERK_CONFIGURED && <AuthUserButton />}
              {email && <span className="text-sm text-(--app-accent-800) truncate">{email}</span>}
            </div>
            <div className="shrink-0 flex items-center gap-2 text-sm font-semibold text-[var(--app-accent-700)]">
              {billing.isLoadingBalance ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <span>{billing.balance !== null ? billing.balance : '—'} {t('credits')}</span>
              )}
              <ChevronRight className="w-4 h-4 text-[rgba(34,48,52,0.4)]" />
            </div>
          </Link>
        )}
      </section>

      {/* Pages */}
      <section className="space-y-1">
        <EditorRouteLink to="/pricing" canLeaveEditor={canLeaveEditor}
          className="flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-(--app-accent-50) transition-colors text-sm text-(--app-accent-800)">
          <CreditCard aria-hidden="true" className="w-4 h-4 text-(--app-accent-500) shrink-0" />
          <span>{t('pricing')}</span>
        </EditorRouteLink>
        <EditorRouteLink to="/privacy" canLeaveEditor={canLeaveEditor}
          className="flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-[rgba(237,244,243,0.6)] transition-colors text-sm text-(--app-accent-800)">
          <Shield aria-hidden="true" className="w-4 h-4 text-[var(--app-accent-500)] shrink-0" />
          <span>{t('privacyPolicy')}</span>
        </EditorRouteLink>
        <EditorRouteLink to="/terms" canLeaveEditor={canLeaveEditor}
          className="flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-[rgba(237,244,243,0.6)] transition-colors text-sm text-(--app-accent-800)">
          <FileText aria-hidden="true" className="w-4 h-4 text-[var(--app-accent-500)] shrink-0" />
          <span>{t('termsOfService')}</span>
        </EditorRouteLink>
        <Link
          to="/about"
          className="flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-[rgba(237,244,243,0.6)] transition-colors text-sm text-(--app-accent-800)"
        >
          <Info className="w-4 h-4 text-[var(--app-accent-500)] shrink-0" />
          <span>{t('about')}</span>
        </Link>
      </section>

    </div>
  );
}
