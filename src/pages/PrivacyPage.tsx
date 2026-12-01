import type { ReactNode } from 'react';
import { PageHeader, PageBackLink } from './PageHeader';
import { useLang } from '../hooks/useLang';
import { usePageMetadata } from '../hooks/usePageMetadata';
import { SUPPORT_EMAIL, SUPPORT_MAILTO } from '../support';
import { getPrivacyCopy, type PolicyItem } from './privacyCopy';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="text-lg font-semibold text-(--app-ink) mb-3">{title}</h2>
      <div className="text-(--app-muted) space-y-2 text-sm leading-relaxed">{children}</div>
    </section>
  );
}

function PolicyText({ item }: { item: PolicyItem }) {
  return <>{item.label ? <><strong className="text-(--app-ink)">{item.label}</strong>{' — '}</> : null}{item.text}</>;
}

export function PrivacyPage() {
  const { language, t } = useLang();
  const copy = getPrivacyCopy(language);
  const title = copy.title + ' – InkPoem';
  usePageMetadata({
    title,
    description: copy.description,
    canonical: 'https://inkpoem.com/privacy',
    ogTitle: title,
    ogDescription: copy.description,
    ogUrl: 'https://inkpoem.com/privacy',
    robots: 'index, follow',
  });

  return (
    <div className="app-page app-page-narrow">
      <PageHeader>
        <PageBackLink>{t('backToEditor')}</PageBackLink>
      </PageHeader>

      <main lang={copy.locale} className="app-page-container app-page-main space-y-8">
        <div>
          <h1 className="app-page-title">{copy.title}</h1>
          <p className="text-sm text-(--app-muted) mt-1">{copy.effectiveDate}</p>
        </div>

        {copy.sections.map(section => (
          <Section key={section.title} title={section.title}>
            {section.paragraphs.map(item => <p key={item.label ?? item.text}><PolicyText item={item} /></p>)}
            {section.bullets ? (
              <ul className={'list-disc list-inside space-y-1' + (section.paragraphs.length ? ' mt-2' : '')}>
                {section.bullets.map(item => <li key={item.label ?? item.text}><PolicyText item={item} /></li>)}
              </ul>
            ) : null}
          </Section>
        ))}

        <Section title={copy.contactTitle}>
          <p>{copy.contactBefore}<a href={SUPPORT_MAILTO} className="app-accent-link hover:underline">{SUPPORT_EMAIL}</a>{copy.contactAfter}</p>
        </Section>
      </main>

      <footer className="app-page-container app-page-footer">
        <p className="text-xs text-(--app-muted) text-center">© {new Date().getFullYear()} InkPoem. {t('allRightsReserved')}</p>
      </footer>
    </div>
  );
}
