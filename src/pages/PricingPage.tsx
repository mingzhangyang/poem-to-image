import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { pricingCreatorCopy } from './pricingCreatorCopy';
import { Check, CreditCard, Loader2 } from 'lucide-react';
import { PageHeader, PageBackLink } from './PageHeader';
import { useLang } from '../hooks/useLang';
import { usePageMetadata } from '../hooks/usePageMetadata';
import { SUPPORT_EMAIL, SUPPORT_MAILTO } from '../support';
import { useBillingPackages } from '../hooks/useBillingPackages';
import { formatBillingPackagePrice } from '../billingPackages';
import { CREDIT_COST } from '../types/billing';
import {
  FREE_PRIVATE_STORAGE_BYTES, PACKAGE_PRIVATE_STORAGE_BYTES, formatStorageAmount, privateStorageBytesForPackage,
} from '../creatorStorage';

const paidStorage = Object.values(PACKAGE_PRIVATE_STORAGE_BYTES);
// Non-breaking spaces keep "1 GB" together when the narrow column wraps.
const keepTogether = (text: string) => text.replace(/ /g, '\u00a0');
const PAID_STORAGE_RANGE = `${keepTogether(formatStorageAmount(Math.min(...paidStorage)))} – ${keepTogether(formatStorageAmount(Math.max(...paidStorage)))}`;

export function PricingPage() {
  const { t, language } = useLang();
  const creator = pricingCreatorCopy[language];
  const [enforced, setEnforced] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]);
    // Public policy only: never authenticate or request account data on pricing.
    void fetch('/api/shares/entitlements', { cache: 'no-store', signal }).then(async response => {
      if (!response.ok) return;
      const body = await response.json() as { tier?: string; enforced?: boolean };
      if (!signal.aborted && body.tier === 'anonymous' && body.enforced === true) setEnforced(true);
    }).catch(() => {});
    return () => controller.abort();
  }, []);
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
        <section className="app-panel-surface space-y-4 p-5 sm:p-6" aria-labelledby="creator-comparison-title">
          <h2 id="creator-comparison-title" className="app-page-section-label">{creator.heading}</h2>
          <p className="text-sm leading-relaxed text-(--app-muted)">{creator.unlock}</p>
          <table className="w-full table-fixed text-sm text-left" data-testid="creator-comparison">
            <thead><tr className="border-b border-(--app-line)">
              <th scope="col" className="w-[40%] py-3" aria-label={creator.heading} />
              <th scope="col" className="w-[28%] px-1 py-3 align-bottom font-medium break-words">{creator.free}</th>
              <th scope="col" className="w-[32%] px-1 py-3 align-bottom text-(--app-accent-800) font-semibold break-words">{creator.creator}</th>
            </tr></thead>
            <tbody>{([
              [creator.privateBytes, formatStorageAmount(FREE_PRIVATE_STORAGE_BYTES), PAID_STORAGE_RANGE], [creator.projects, '5', '50'],
              [creator.publicBytes, '25 MB', '250 MB'], [creator.links, '10', '100'],
              [creator.templates, '50', '200'], [creator.versions, '1', '5'],
            ] as const).map(([label, free, paid]) => <tr key={label} className="border-b border-(--app-line)">
              <th scope="row" className="py-3 pr-2 font-normal leading-snug break-words">{label}</th>
              <td className="px-1 py-3 tabular-nums">{free}</td><td className="px-1 py-3 font-semibold tabular-nums text-(--app-accent-800)">{paid}</td>
            </tr>)}
            <tr className="border-b border-(--app-line)"><th scope="row" className="py-3 pr-2 font-normal break-words">{creator.lifetime}</th>
              <td colSpan={2} className="px-1 py-3 leading-snug">{creator.lifetimes}</td></tr></tbody>
          </table>
          <p className="text-xs leading-relaxed text-(--app-muted)">{creator.storageByPackage}</p>
          <p className="text-xs leading-relaxed text-(--app-muted)">{creator.anonymous}</p>
          {!enforced && <p className="text-xs leading-relaxed text-(--app-muted)">{creator.rollout}</p>}
          <p className="text-xs leading-relaxed text-(--app-muted)">{creator.expiry}</p>
          <a href="#credit-packages" className="app-button-primary inline-flex min-h-11 items-center px-4 text-sm font-medium">{creator.choose}</a>
        </section>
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
          <p className="text-sm text-(--app-muted)">{creator.exportFree}</p>
          <Link to="/" className="app-button-secondary inline-flex min-h-11 items-center px-4 text-sm font-medium">{t('openEditor')}</Link>
        </section>
        <section id="credit-packages" className="space-y-4 scroll-mt-6">
          <h2 className="app-page-section-label">{creator.choose} (USD)</h2>
          <p className="text-sm leading-relaxed text-(--app-muted)">{t('pricingOneTime')}</p>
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
                  <h3 className="font-semibold text-(--app-ink) break-words">{pkg.name}</h3>
                  <p className="text-2xl font-semibold tabular-nums text-(--app-ink)">{formatBillingPackagePrice(pkg)}</p>
                  {/* Creator first; AI credits are a secondary inclusion. */}
                  <p className="text-sm font-semibold text-(--app-accent-800)">{creator.included}</p>
                  <p className="text-sm font-medium text-(--app-ink)" data-testid="package-storage">
                    {creator.packageStorage.replace('{size}', formatStorageAmount(privateStorageBytesForPackage(pkg.id)))}
                  </p>
                  <div className="space-y-1 border-t border-(--app-line) pt-2 text-xs text-(--app-muted)">
                    <p data-testid="package-ai-credits">{creator.aiIncluded.replace('{count}', String(pkg.credits))}</p>
                    <dl className="space-y-1">
                      {(['openai', 'gemini'] as const).map(provider => (
                        <div key={provider} className="flex flex-wrap justify-between gap-1">
                          <dt>{provider === 'openai' ? 'OpenAI' : 'Gemini'}</dt>
                          <dd>{t('pricingGenerations').replace('{count}', String(Math.floor(pkg.credits / CREDIT_COST[provider])))}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                </article>
              ))}
            </div>
          )}
          <Link to="/account" className="app-button-primary inline-flex min-h-11 items-center gap-2 px-5 py-2.5 text-sm font-medium">
            <CreditCard aria-hidden="true" className="h-4 w-4 shrink-0" />{t('pricingAccountAction')}
          </Link>
        </section>
        <section className="app-panel-surface space-y-3 p-5 sm:p-6" aria-labelledby="ai-credits-title">
          <h2 id="ai-credits-title" className="app-page-section-label">{creator.aiSection}</h2>
          <p className="text-sm leading-relaxed text-(--app-muted)">{creator.aiOptional}</p>
          <div className="grid gap-3 text-sm sm:grid-cols-2">
            {(['openai', 'gemini'] as const).map(provider => (
              <div key={provider} className="flex items-center justify-between gap-3">
                <strong>{provider === 'openai' ? 'OpenAI' : 'Gemini'}</strong>
                <span className="text-(--app-muted)">{CREDIT_COST[provider]} {t(CREDIT_COST[provider] === 1 ? 'creditsPerGen' : 'creditsPerGenMultiple')}</span>
              </div>
            ))}
          </div>
        </section>
        <section className="app-panel-surface space-y-3 p-5 sm:p-6">
          <h2 className="app-page-section-label">{t('pricingRulesTitle')}</h2>
          <p className="text-sm leading-relaxed text-(--app-muted)">{t('pricingGenerationRules')}</p>
          <p className="text-sm leading-relaxed text-(--app-muted)">{t('pricingLeavingRules')}</p>
          <p className="text-sm leading-relaxed text-(--app-muted)">{t('pricingQuestions')}{' '}
            <a href={SUPPORT_MAILTO} className="app-accent-link underline underline-offset-2 break-all">{SUPPORT_EMAIL}</a>
          </p>
          <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
            <Link to="/terms" className="app-accent-link hover:underline">{t('termsOfService')}</Link>
            <Link to="/privacy" className="app-accent-link hover:underline">{t('privacyPolicy')}</Link>
          </div>
        </section>
      </main>
      <footer className="app-page-container app-page-footer">
        <p className="text-xs text-(--app-muted) text-center">© {new Date().getFullYear()} InkPoem. {t('allRightsReserved')}</p>
      </footer>
    </div>
  );
}
