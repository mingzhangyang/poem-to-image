import { CircleAlert, CircleCheck, Info, Loader2 } from 'lucide-react';
import type { CheckoutReturn } from '../hooks/useCheckoutReturn';
import { SUPPORT_EMAIL, SUPPORT_MAILTO } from '../support';
import type { Language } from '../translations';
import { checkoutReturnCopy } from './checkoutReturnCopy';

const ICONS = {
  confirming: { Icon: Loader2, className: 'animate-spin text-(--app-muted)' },
  fulfilled: { Icon: CircleCheck, className: 'app-status-positive rounded-full' },
  pending: { Icon: CircleAlert, className: 'app-status-warning rounded-full' },
  review: { Icon: CircleAlert, className: 'app-status-warning rounded-full' },
  canceled: { Icon: Info, className: 'text-(--app-muted)' },
} as const;

/** Result of a Stripe Checkout visit, shown at the top of the account page. */
export function CheckoutNotice({ checkout, language }: { checkout: CheckoutReturn; language: Language }) {
  const { outcome, reference } = checkout;
  const copy = checkoutReturnCopy[language];
  const { Icon, className } = ICONS[outcome];
  const needsSupport = outcome === 'pending' || outcome === 'review';
  const message = (
    <>
      <p className="font-semibold text-(--app-ink)">{copy[outcome].title}</p>
      <p className="text-sm leading-relaxed text-(--app-muted)">{copy[outcome].body}</p>
    </>
  );

  return (
    <div data-testid="checkout-notice" data-outcome={outcome} className="app-soft-surface flex items-start gap-3 p-4">
      <Icon aria-hidden="true" className={`mt-0.5 h-5 w-5 shrink-0 ${className}`} />
      <div className="min-w-0 space-y-1">
        {outcome === 'confirming' && message}
        {/* Present and empty while confirming, so only the result is announced. */}
        <div role="status" className="space-y-1">{outcome !== 'confirming' && message}</div>
        {needsSupport && (
          <div className="space-y-1 text-sm">
            {reference && (
              <p className="text-(--app-muted)">{copy.reference}: <code className="break-all text-(--app-ink)">{reference}</code></p>
            )}
            <a href={SUPPORT_MAILTO} className="app-accent-link inline-flex min-h-11 items-center break-all underline underline-offset-2">{SUPPORT_EMAIL}</a>
          </div>
        )}
      </div>
    </div>
  );
}
