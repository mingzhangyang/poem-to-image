import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { PageHeader, PageBackLink } from './PageHeader';
import { useAppLanguage } from '../hooks/useAppLanguage';
import { usePageMetadata } from '../hooks/usePageMetadata';
import { SUPPORT_EMAIL, SUPPORT_MAILTO } from '../support';
import { LANGUAGES, isValidLanguage } from '../translations';
import { LEGAL_EFFECTIVE_DATE, LEGAL_LANGUAGE_NAMES, LEGAL_UPDATED_DATE, type PolicyCopy } from './legalCopy';

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="text-lg font-semibold text-(--app-ink) mb-3">{title}</h2>
      <div className="text-(--app-muted) space-y-2 text-sm leading-relaxed">{children}</div>
    </section>
  );
}

export function LegalPage({ kind, getCopy }: { kind: 'privacy' | 'terms'; getCopy: (language: PolicyCopy['locale']) => PolicyCopy }) {
  const { language, t, changeLanguage } = useAppLanguage();
  const copy = getCopy(language);
  const title = copy.title + ' – InkPoem';
  const canonical = 'https://inkpoem.com/' + kind;
  const effective = LEGAL_EFFECTIVE_DATE[kind];
  usePageMetadata({
    title, description: copy.description, canonical, ogTitle: title,
    ogDescription: copy.description, ogUrl: canonical,
    robots: kind === 'terms' && !effective ? 'noindex, follow' : 'index, follow',
  });
  return (
    <div className="app-page app-page-narrow">
      <PageHeader documentNavigation><PageBackLink>{t('backToEditor')}</PageBackLink></PageHeader>
      <main lang={language} className="app-page-container app-page-main space-y-8">
        <div className="space-y-2">
          <h1 className="app-page-title">{copy.title}</h1>
          <p className="text-sm text-(--app-muted)" data-testid="legal-update">{copy.updatedLabel}: <time dateTime={LEGAL_UPDATED_DATE}>{LEGAL_UPDATED_DATE}</time></p>
          <p className="text-sm text-(--app-muted)" data-testid="legal-effective">{copy.effectiveLabel}: {effective ? <time dateTime={effective}>{effective}</time> : copy.pending}</p>
          {!effective && <p className="text-sm leading-relaxed text-(--app-muted) app-panel-surface p-4" data-testid="legal-draft">{copy.draft}</p>}
          <label className="block max-w-xs text-sm text-(--app-muted)">
            {t('language')}
            <select value={language} onChange={event => { if (isValidLanguage(event.target.value)) changeLanguage(event.target.value); }}
              className="app-select mt-1 min-h-11 w-full text-sm" data-testid="legal-language">
              {LANGUAGES.map(locale => <option key={locale} value={locale} lang={locale}>{LEGAL_LANGUAGE_NAMES[locale]}</option>)}
            </select>
          </label>
        </div>
        {copy.sections.map(section => (
          <Section key={section.id} id={'legal-' + section.id} title={section.title}>
            {section.paragraphs.map(paragraph => <p key={paragraph}>{paragraph}</p>)}
          </Section>
        ))}
        <Section id="legal-contact" title={copy.contactTitle}>
          <p>{copy.contactBefore}<a href={SUPPORT_MAILTO} className="app-accent-link underline underline-offset-2 break-all">{SUPPORT_EMAIL}</a>{copy.contactAfter}</p>
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            <Link to={kind === 'privacy' ? '/terms' : '/privacy'} className="app-accent-link hover:underline">{kind === 'privacy' ? t('termsOfService') : t('privacyPolicy')}</Link>
            <Link to="/pricing" className="app-accent-link hover:underline">{t('pricing')}</Link>
          </div>
        </Section>
      </main>
      <footer className="app-page-container app-page-footer">
        <p className="text-xs text-(--app-muted) text-center">© {new Date().getFullYear()} InkPoem. {t('allRightsReserved')}</p>
      </footer>
    </div>
  );
}
