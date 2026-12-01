import { Link } from 'react-router-dom';
import { Check, CreditCard, Loader2 } from 'lucide-react';
import { PageHeader, PageBackLink } from './PageHeader';
import { useLang } from '../hooks/useLang';
import { usePageMetadata } from '../hooks/usePageMetadata';
import { useBillingPackages } from '../hooks/useBillingPackages';
import { formatBillingPackagePrice } from '../billingPackages';
import { CREDIT_COST } from '../types/billing';

export function PricingPage() {
  const { t } = useLang();
  const { packages, isLoading, hasError, retry } = useBillingPackages();
  const title = t('pricing') + ' – InkPoem';
  const description = t('pricingIntro');
  usePageMetadata({
    title, description, canonical: 'https://inkpoem.com/pricing', robots: 'index, follow',
    ogTitle: title, ogDescription: description, ogUrl: 'https://inkpoem.com/pricing',
  });

  return (
    <div className="app-page app-page-narrow">
      <PageHeader documentNavigation>
        <PageBackLink>{t('backToEditor')}</PageBackLink>
      </PageHeader>
      <main className="app-page-container app-page-main space-y-8">
        <div className="space-y-3">
          <h1 className="app-page-title">{t('pricing')}</h1>
          <p className="text-lg leading-relaxed text-(--app-muted)">{t('pricingIntro')}</p>
        </div>
        <section className="app-panel-surface space-y-4 p-5 sm:p-6">
          <h2 className="app-page-section-label">{t('pricingFreeTitle')}</h2>
          <ul className="grid gap-3 text-sm text-(--app-ink) sm:grid-cols-2">
            {(['builtInBackgrounds', 'typography', 'uploadImage', 'exportImage'] as const).map(key => (
              <li key={key} className="flex items-center gap-2 min-w-0">
                <Check aria-hidden="true" className="h-4 w-4 shrink-0 text-(--app-accent-600)" />
                <span>{t(key)}</span>
              </li>
            ))}
          </ul>
          <Link to="/" className="app-button-secondary inline-flex min-h-11 items-center px-4 text-sm font-medium">{t('openEditor')}</Link>
        </section>
        <section className="space-y-4">
          <h2 className="app-page-section-label">{t('pricingAiTitle')}</h2>
          <p className="text-sm leading-relaxed text-(--app-muted)">{t('pricingOneTime')}</p>
          <div className="app-panel-surface grid gap-3 p-4 text-sm sm:grid-cols-2">
            {(['openai', 'gemini'] as const).map(provider => (
              <div key={provider} className="flex items-center justify-between gap-3">
                <strong>{provider === 'openai' ? 'OpenAI' : 'Gemini'}</strong>
                <span className="text-(--app-muted)">{CREDIT_COST[provider]} {t(CREDIT_COST[provider] === 1 ? 'creditsPerGen' : 'creditsPerGenMultiple')}</span>
              </div>
            ))}
          </div>
          <h3 className="text-sm font-semibold text-(--app-ink)">{t('purchaseCredits')} (USD)</h3>
          <p className="text-xs leading-relaxed text-(--app-muted)">{t('pricingPackageHint')}</p>
          {isLoading ? (
            <div role="status" className="flex items-center gap-2 py-4 text-sm text-(--app-muted)">
              <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />{t('loadingBalance')}
            </div>
          ) : hasError || packages.length === 0 ? (
            <div className="app-panel-surface space-y-3 p-4">
              <p role="status" className="text-sm text-(--app-muted)">{t('pricingUnavailable')}</p>
              <button type="button" onClick={retry} className="app-button-secondary min-h-11 px-4 text-sm">{t('pricingRetry')}</button>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-3">
              {packages.map(pkg => (
                <article key={pkg.id} className="app-panel-surface min-w-0 space-y-2 p-4">
                  <h4 className="font-semibold text-(--app-ink) break-words">{pkg.name}</h4>
                  <p className="text-2xl font-semibold tabular-nums text-(--app-ink)">{formatBillingPackagePrice(pkg)}</p>
                  <p className="text-sm font-medium text-(--app-accent-700)">{pkg.credits} {t('creditPackageDesc')}</p>
                  <dl className="space-y-1 border-t border-(--app-line) pt-2 text-xs text-(--app-muted)">
                    {(['openai', 'gemini'] as const).map(provider => (
                      <div key={provider} className="flex flex-wrap justify-between gap-1">
                        <dt>{provider === 'openai' ? 'OpenAI' : 'Gemini'}</dt>
                        <dd>{t('pricingGenerations').replace('{count}', String(Math.floor(pkg.credits / CREDIT_COST[provider])))}</dd>
                      </div>
                    ))}
                  </dl>
                </article>
              ))}
            </div>
          )}
          <Link to="/account" className="app-button-primary inline-flex min-h-11 items-center gap-2 px-5 py-2.5 text-sm font-medium">
            <CreditCard aria-hidden="true" className="h-4 w-4 shrink-0" />{t('pricingAccountAction')}
          </Link>
        </section>
        <section className="app-panel-surface space-y-3 p-5 sm:p-6">
          <h2 className="app-page-section-label">{t('pricingRulesTitle')}</h2>
          <p className="text-sm leading-relaxed text-(--app-muted)">{t('pricingGenerationRules')}</p>
          <p className="text-sm leading-relaxed text-(--app-muted)">{t('pricingLeavingRules')}</p>
          <p className="text-sm leading-relaxed text-(--app-muted)">{t('pricingQuestions')}{' '}
            <a href="mailto:contact@inkpoem.com" className="app-accent-link underline underline-offset-2 break-all">contact@inkpoem.com</a>
          </p>
        </section>
      </main>
      <footer className="app-page-container app-page-footer">
        <p className="text-xs text-(--app-muted) text-center">© {new Date().getFullYear()} InkPoem. {t('allRightsReserved')}</p>
      </footer>
    </div>
  );
}
