import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CreditCard, Loader2, LogIn, MessageSquare } from 'lucide-react';
import { SUPPORT_EMAIL, SUPPORT_MAILTO } from '../support';
import { AuthUserButton, CLERK_CONFIGURED, SIGN_IN_AVAILABLE } from '../components/auth/ClerkUi';
import { PageSignInAction } from './PageSignInAction';
import { useAppAuth } from '../context/auth';
import { useBalance } from '../hooks/useBalance';
import { useBillingPackages } from '../hooks/useBillingPackages';
import { formatBillingPackagePrice } from '../billingPackages';
import { useBillingHistory, type TransactionItem } from '../hooks/useBillingHistory';
import { useCheckoutReturn } from '../hooks/useCheckoutReturn';
import { useLang } from '../hooks/useLang';
import { usePageMetadata } from '../hooks/usePageMetadata';
import { PageHeader, PageBackLink } from './PageHeader';
import { AccountShareList } from '../sharing/AccountShareList';
import { galleryCopy } from '../sharing/galleryCopy';
import { useCreatorEntitlements } from '../hooks/useCreatorEntitlements';
import { creatorCopy } from './creatorCopy';
import { CheckoutNotice } from './CheckoutNotice';
import { pricingCreatorCopy } from './pricingCreatorCopy';
import { formatStorageAmount, privateStorageBytesForPackage } from '../creatorStorage';
import { getCloudProjectUsage } from '../cloudProjects/api';
import { useCloudOwner, useCloudQuery } from '../cloudProjects/useCloudQueries';
import { CloudStorageUsage } from '../cloudProjects/CloudStorageUsage';
import { useShareEntitlements } from '../sharing/useShareEntitlements';
import { ShareStorageUsage } from '../sharing/ShareStorageUsage';
import { quotaCopy } from '../sharing/quotaCopy';
import { privateLibraryCopy } from '../cloudProjects/libraryCopy';
import { accountClosureCopy } from './accountClosureCopy';

function formatDate(dateStr: string) {
  try {
    return new Date(dateStr).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  } catch {
    return dateStr;
  }
}

export function AccountPage() {
  const { isLoaded, isSignedIn, userId } = useAppAuth();
  // Never render account A's entitlement or billing state after switching
  // identity, including A -> B -> A and sign-out during a request.
  const accountId = isLoaded && isSignedIn ? userId : null;
  return <AccountPageContent key={accountId ?? 'signed-out'} accountId={accountId} />;
}

function AccountPageContent({ accountId }: { accountId: string | null }) {
  const { isSignedIn, getToken } = useAppAuth();
  const { balance, isLoading: isLoadingBalance, refetch: refetchBalance } = useBalance();
  const { packages, isLoading: isLoadingPackages, hasError: packagesError, retry: retryPackages } = useBillingPackages();
  const { items: history, isLoading: isLoadingHistory, refetch: refetchHistory } = useBillingHistory();
  const [isPurchasing, setIsPurchasing] = useState(false);
  const [purchaseError, setPurchaseError] = useState<string | null>(null);
  const { t, language } = useLang();
  const { data: entitlements, isLoading: loadingEntitlements, hasError: entitlementsError, refetch: refetchEntitlements } = useCreatorEntitlements(accountId, getToken);
  const benefits = creatorCopy[language];
  const planCopy = pricingCreatorCopy[language];
  const closure = accountClosureCopy[language];
  const privateCopy = privateLibraryCopy[language];
  const makeCloudOwner = useCloudOwner(accountId);
  const cloudUsage = useCloudQuery(makeCloudOwner, getCloudProjectUsage, !!accountId);
  const refreshCloudUsage = cloudUsage.refetch;
  const shareUsage = useShareEntitlements(!!accountId);
  const refreshShareUsage = shareUsage.refetch;
  const refreshAccountBalance = useCallback(async () => {
    await Promise.all([refetchBalance(), refetchEntitlements(), refreshCloudUsage(), refreshShareUsage()]);
  }, [refetchBalance, refetchEntitlements, refreshCloudUsage, refreshShareUsage]);
  usePageMetadata({
    title: t('account') + ' – InkPoem',
    robots: 'noindex, nofollow',
  });

  // Returning from Stripe reloads the page signed out until Clerk is ready.
  const checkoutReturn = useCheckoutReturn({
    getToken, refetchBalance: refreshAccountBalance, refetchHistory, enabled: accountId !== null,
  });

  function typeLabel(type: TransactionItem['type']) {
    if (type === 'topup') return t('topup');
    if (type === 'generate_debit') return t('generateDebit');
    if (type === 'refund') return t('refund');
    return t('adminAdjust');
  }

  const handlePurchase = useCallback(async (packageId: string) => {
    setIsPurchasing(true);
    setPurchaseError(null);
    try {
      const token = await getToken();
      const response = await fetch('/api/billing/checkout-session', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ packageId, returnPath: window.location.pathname }),
      });
      const data = (await response.json()) as { checkoutUrl?: string; error?: string; code?: string };
      if (data.checkoutUrl) {
        window.location.href = data.checkoutUrl;
      } else {
        setPurchaseError(data.code === 'ACCOUNT_CLOSING' ? closure.frozen : data.error ?? t('checkoutFailed'));
        setIsPurchasing(false);
      }
    } catch {
      setPurchaseError(t('networkError'));
      setIsPurchasing(false);
    }
  }, [getToken, t, closure.frozen]);

  return (
    <div className="app-page app-page-narrow">
      <PageHeader>
        <PageBackLink>{t('backToEditor')}</PageBackLink>
      </PageHeader>

      <main className="app-page-container app-page-main space-y-8">
        <div className="space-y-2">
          <h1 className="app-page-title">{t('account')}</h1>
          <p className="text-sm leading-relaxed text-(--app-muted)">{t('onboardingPricingNote')}{' '}
            <Link to="/pricing" className="app-accent-link underline underline-offset-2">{t('pricing')}</Link>
          </p>
        </div>

        {checkoutReturn && <CheckoutNotice checkout={checkoutReturn} language={language} />}

        {!isSignedIn ? (
          <div className="app-panel-surface p-8 text-center space-y-4">
            <div className="w-14 h-14 bg-(--app-accent-50) rounded-full flex items-center justify-center mx-auto">
              <LogIn className="w-6 h-6 text-(--app-accent-600)" />
            </div>
            <div>
              <p className="font-semibold text-(--app-ink)">{t('signInToManage')}</p>
              <p className="text-sm text-(--app-muted) mt-1">{t('signInForCredits')}</p>
            </div>
            {SIGN_IN_AVAILABLE ? (
              <PageSignInAction>{t('signIn')}</PageSignInAction>
            ) : (
              <p className="text-xs text-(--app-muted)">{t('authNotConfigured')}</p>
            )}
          </div>
        ) : (
          <>
            {/* Profile */}
            <section className="app-panel-surface p-6">
              <h2 className="app-page-section-label mb-4">{t('profile')}</h2>
              <div className="flex items-center gap-4">
                {CLERK_CONFIGURED && <AuthUserButton />}
                <div>
                  <p className="text-sm text-(--app-muted)">{t('manageProfileDesc')}</p>
                </div>
              </div>
            </section>

            {/* Creator identity and cloud-template benefit. */}
            {accountId && (
              <section className="app-panel-surface p-6" aria-labelledby="creator-benefits-title" aria-busy={loadingEntitlements}>
                <h2 id="creator-benefits-title" className="app-page-section-label mb-4">{benefits.heading}</h2>
                {loadingEntitlements ? (
                  <Loader2 aria-label={benefits.heading} className="w-5 h-5 animate-spin text-(--app-muted)" />
                ) : entitlementsError || !entitlements ? (
                  <div className="space-y-2">
                    <p role="status" className="text-sm text-(--app-muted)">{benefits.loadFailed}</p>
                    <button type="button" onClick={() => { void refetchEntitlements(); }} className="app-button-secondary min-h-11 px-4 text-sm">{benefits.retry}</button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <p className="font-semibold text-(--app-ink)">{entitlements.tier === 'creator' ? 'InkPoem Creator' : benefits.free}</p>
                    {entitlements.expiresAt && (
                      <p className="text-sm text-(--app-muted)">
                        {entitlements.tier === 'creator' ? benefits.expires : benefits.expired}{' '}
                        <time dateTime={entitlements.expiresAt}>{new Date(entitlements.expiresAt).toLocaleString(language, { dateStyle: 'medium', timeStyle: 'short' })}</time>
                      </p>
                    )}
                    <p className="text-sm text-(--app-ink)">{benefits.templates}: <strong>{entitlements.templateCount} / {entitlements.templateLimit}</strong></p>
                    {entitlements.templateCount > entitlements.templateLimit && <p role="status" className="text-xs text-(--app-muted)">{benefits.overLimit}</p>}
                    <p className="text-xs leading-relaxed text-(--app-muted)">{benefits.upgrade}</p>
                  </div>
                )}
                <div className="mt-6 space-y-3 border-t border-(--app-line) pt-5">
                  <h3 className="text-sm font-semibold text-(--app-ink)">{benefits.plans} (USD)</h3>
                  <p className="text-xs leading-relaxed text-(--app-muted)">{t('pricingOneTime')}</p>
                  <p data-testid="storage-renewal-rule" className="text-xs leading-relaxed text-(--app-muted)">{planCopy.storageByPackage}</p>
                  {isLoadingPackages ? (
                    <div className="flex justify-center py-4"><Loader2 className="w-5 h-5 animate-spin text-(--app-muted)" /></div>
                  ) : packagesError || packages.length === 0 ? (
                    <div className="space-y-2">
                      <p role="status" className="text-sm text-(--app-muted)">{t('pricingUnavailable')}</p>
                      <button type="button" onClick={retryPackages} className="app-button-secondary min-h-11 px-4 text-sm">{t('pricingRetry')}</button>
                    </div>
                  ) : (
                    <div className="grid sm:grid-cols-3 gap-3">
                      {packages.map((pkg) => (
                        <div key={pkg.id} className="app-soft-surface flex flex-col gap-3 p-4 hover:border-(--app-accent-200) hover:bg-[rgba(237,244,243,0.5)] transition-colors">
                          {/* Creator first; AI credits are a secondary inclusion. */}
                          <div className="space-y-1">
                            <p className="font-semibold text-(--app-ink)">{pkg.name}</p>
                            <p className="text-sm font-medium text-(--app-accent-800)">{planCopy.included}</p>
                            <p className="text-sm text-(--app-ink)">{planCopy.packageStorage.replace('{size}', formatStorageAmount(privateStorageBytesForPackage(pkg.id)))}</p>
                            <p className="text-xs text-(--app-muted)">{planCopy.aiIncluded.replace('{count}', String(pkg.credits))}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handlePurchase(pkg.id)}
                            disabled={isPurchasing}
                            className="app-button-primary mt-auto w-full py-2 rounded-lg text-sm font-medium disabled:opacity-60 disabled:cursor-not-allowed"
                          >
                            {isPurchasing ? <Loader2 className="w-4 h-4 animate-spin mx-auto" /> : formatBillingPackagePrice(pkg)}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                  {purchaseError && (
                    <p className="app-status-warning inline-flex rounded-full px-3 py-1 text-xs">{purchaseError}</p>
                  )}
                </div>
              </section>
            )}

            {accountId && (
              <section className="app-panel-surface p-6 space-y-4" aria-labelledby="private-storage-title" aria-busy={cloudUsage.loading}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 id="private-storage-title" className="app-page-section-label">{privateCopy.storage}</h2>
                  <Link to="/library?tab=private" className="app-accent-link inline-flex min-h-11 items-center gap-1 text-sm font-medium">{privateCopy.manage}<ArrowRight size={15} aria-hidden="true"/></Link>
                </div>
                <CloudStorageUsage language={language} {...cloudUsage} retry={() => void cloudUsage.refetch()} />
              </section>
            )}

            {accountId && (
              <section className="app-panel-surface p-6 space-y-4" aria-labelledby="public-storage-title" aria-busy={shareUsage.loading}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 id="public-storage-title" className="app-page-section-label">{quotaCopy[language].heading}</h2>
                  <Link to="/library" className="app-accent-link inline-flex min-h-11 items-center gap-1 text-sm font-medium">{quotaCopy[language].manage}<ArrowRight size={15} aria-hidden="true"/></Link>
                </div>
                <ShareStorageUsage language={language} {...shareUsage} retry={() => void refreshShareUsage()} />
              </section>
            )}

            {/* Credits */}
            <section className="app-panel-surface p-6">
              <h2 className="app-page-section-label mb-4">{t('credits')}</h2>
              <div className="flex items-center gap-3 mb-6">
                <div className="w-12 h-12 bg-(--app-accent-50) rounded-xl flex items-center justify-center">
                  <CreditCard className="w-5 h-5 text-(--app-accent-600)" />
                </div>
                <div>
                  <p className="text-xs text-(--app-muted)">{t('availableBalance')}</p>
                  {isLoadingBalance ? (
                    <Loader2 className="w-4 h-4 animate-spin text-(--app-muted) mt-0.5" />
                  ) : (
                    <p className="text-2xl font-bold text-(--app-accent-700)">{balance ?? '—'} <span className="text-base font-medium">{t('creditPackageDesc')}</span></p>
                  )}
                </div>
              </div>

              <p className="text-xs text-(--app-muted) mt-3">
                {t('creditCostInfo')}
              </p>
              <p className="mt-2 text-xs leading-relaxed text-(--app-muted)">{t('pricingGenerationShort')}</p>
            </section>

            {/* Published artworks, manageable from any device */}
            <section className="app-panel-surface p-6">
              <AccountShareList
                language={language}
                onUsageChange={() => void refreshShareUsage()}
                headingClassName="app-page-section-label mb-4"
              />
              <Link to="/library" className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-(--app-accent-800) underline">
                {galleryCopy[language].managerOpen}<ArrowRight className="w-4 h-4" />
              </Link>
            </section>

            {/* Transaction history */}
            <section className="app-panel-surface p-6">
              <h2 className="app-page-section-label mb-4">{t('transactionHistory')}</h2>
              {isLoadingHistory ? (
                <div className="flex justify-center py-4"><Loader2 className="w-5 h-5 animate-spin text-(--app-muted)" /></div>
              ) : history.length === 0 ? (
                <p className="text-sm text-(--app-muted) text-center py-4">{t('noTransactions')}</p>
              ) : (
                <div className="divide-y divide-(--app-line)">
                  {history.map((item) => (
                    <div key={item.id} className="flex items-center justify-between py-3 text-sm">
                      <div>
                        <span className="text-(--app-ink) font-medium">{typeLabel(item.type)}</span>
                        {item.provider && <span className="ml-1.5 text-xs text-(--app-muted) capitalize">({item.provider})</span>}
                        <p className="text-xs text-(--app-muted) mt-0.5">{formatDate(item.created_at)}</p>
                      </div>
                      <span className={`rounded-full px-2.5 py-0.5 font-semibold ${item.amount > 0 ? 'app-status-positive' : 'app-status-warning'}`}>
                        {item.amount > 0 ? `+${item.amount}` : item.amount}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
        <section className="app-panel-surface p-6 space-y-2" aria-labelledby="account-closure-title">
          <h2 id="account-closure-title" className="app-page-section-label">{closure.heading}</h2>
          <p className="text-sm leading-relaxed text-(--app-muted)">{closure.backup}</p>
          <p className="text-sm leading-relaxed text-(--app-muted)">{closure.contact}</p>
          <a href={SUPPORT_MAILTO} className="app-accent-link inline-flex min-h-11 items-center text-sm underline underline-offset-2 break-all">{SUPPORT_EMAIL}</a>
        </section>
        <section className="app-panel-surface p-6 space-y-2" aria-labelledby="account-feedback-title">
          <h2 id="account-feedback-title" className="app-page-section-label">{t('helpFeedback')}</h2>
          <p className="text-sm leading-relaxed text-(--app-muted)">{t('feedbackHint')}</p>
          <a href={SUPPORT_MAILTO} className="app-accent-link inline-flex min-h-11 max-w-full items-center gap-2 text-sm font-medium underline underline-offset-2">
            <MessageSquare aria-hidden="true" className="h-4 w-4 shrink-0" />
            <span className="break-all">{SUPPORT_EMAIL}</span>
          </a>
          <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
            <Link to="/privacy" className="app-accent-link hover:underline">{t('privacyPolicy')}</Link>
            <Link to="/terms" className="app-accent-link hover:underline">{t('termsOfService')}</Link>
          </div>
        </section>
      </main>
    </div>
  );
}
