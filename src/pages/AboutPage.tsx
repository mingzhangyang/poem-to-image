import { Link } from 'react-router-dom';
import { Cpu, Globe, ImageIcon, Layers, Sparkles, Zap } from 'lucide-react';
import { Logo } from '../components/logo';
import { PageHeader, PageBackLink } from './PageHeader';
import { useLang } from '../hooks/useLang';
import { usePageMetadata } from '../hooks/usePageMetadata';
import { SUPPORT_MAILTO } from '../support';

function FeatureCard({ icon, title, description }: { icon: import('react').ReactNode; title: string; description: string }) {
  return (
    <div className="app-panel-surface flex gap-4 p-4">
      <div className="w-10 h-10 bg-[var(--app-accent-50)] rounded-xl flex items-center justify-center shrink-0">
        {icon}
      </div>
      <div>
        <p className="font-semibold text-(--app-ink) text-sm">{title}</p>
        <p className="text-sm text-(--app-muted) mt-0.5">{description}</p>
      </div>
    </div>
  );
}

function PoweredByBadge({ name, description }: { name: string; description: string }) {
  return (
    <div className="app-panel-surface px-4 py-3">
      <p className="font-semibold text-(--app-ink) text-sm">{name}</p>
      <p className="text-xs text-(--app-muted) mt-0.5">{description}</p>
    </div>
  );
}

export function AboutPage() {
  const { t, language } = useLang();
  const title = language === 'en' ? 'About InkPoem – AI Poetry Art Generator' : t('about') + ' – InkPoem';
  const description = language === 'en'
    ? 'InkPoem turns your poems into beautiful visual art using AI. Learn about our features, technology, and how it works.'
    : t('aboutDescription');
  usePageMetadata({
    title,
    description,
    canonical: 'https://inkpoem.com/about',
    ogTitle: title,
    ogDescription: description,
    ogUrl: 'https://inkpoem.com/about',
    robots: 'index, follow',
  });

  return (
    <div className="app-page app-page-narrow">
      <PageHeader>
        <PageBackLink>{t('backToEditor')}</PageBackLink>
      </PageHeader>

      <main className="app-page-container app-page-main space-y-10">

        {/* Hero */}
        <div className="text-center space-y-4 py-4">
          <Logo className="w-20 h-20 mx-auto" />
          <div>
            <h1 className="app-page-title">InkPoem</h1>
            <p className="text-(--app-muted) mt-2 text-lg">{t('aboutDescription')}</p>
          </div>
          <Link
            to="/"
            className="app-button-primary inline-flex min-h-11 items-center gap-2 px-5 py-2.5 text-sm font-medium"
          >
            <Sparkles className="w-4 h-4" />
            {t('openEditor')}
          </Link>
        </div>

        {/* Features */}
        <section>
          <h2 className="app-page-section-label mb-4">{t('features')}</h2>
          <div className="space-y-3">
            <FeatureCard
              icon={<ImageIcon className="w-5 h-5 text-[var(--app-accent-600)]" />}
              title={t('featureAiImageGen')}
              description={t('featureAiImageGenDesc')}
            />
            <FeatureCard
              icon={<Layers className="w-5 h-5 text-[var(--app-accent-600)]" />}
              title={t('featureCustomization')}
              description={t('featureCustomizationDesc')}
            />
            <FeatureCard
              icon={<Globe className="w-5 h-5 text-[var(--app-accent-600)]" />}
              title={t('featureMultilingual')}
              description={t('featureMultilingualDesc')}
            />
            <FeatureCard
              icon={<Zap className="w-5 h-5 text-[var(--app-accent-600)]" />}
              title={t('featureExport')}
              description={t('featureExportDesc')}
            />
            <FeatureCard
              icon={<Cpu className="w-5 h-5 text-[var(--app-accent-600)]" />}
              title={t('featureEdgeNative')}
              description={t('featureEdgeNativeDesc')}
            />
          </div>
        </section>

        {/* Powered by */}
        <section>
          <h2 className="app-page-section-label mb-4">{t('poweredBy')}</h2>
          <div className="grid sm:grid-cols-2 gap-3">
            <PoweredByBadge name="Google Gemini" description={t('poweredByGeminiDesc')} />
            <PoweredByBadge name="OpenAI" description={t('poweredByOpenAIDesc')} />
            <PoweredByBadge name="Cloudflare Workers" description={t('poweredByCloudflareDesc')} />
            <PoweredByBadge name="Clerk" description={t('poweredByClerkDesc')} />
            <PoweredByBadge name="Stripe" description={t('poweredByStripeDesc')} />
            <PoweredByBadge name="React + Vite" description={t('poweredByReactDesc')} />
          </div>
        </section>

        {/* Links */}
        <section className="flex flex-wrap gap-3 text-sm">
          <Link to="/pricing" className="app-accent-link hover:underline">{t('pricing')}</Link>
          <Link to="/privacy" className="app-accent-link hover:underline">{t('privacyPolicy')}</Link>
          <Link to="/terms" className="app-accent-link hover:underline">{t('termsOfService')}</Link>
          <Link to="/account" className="app-accent-link hover:underline">{t('account')}</Link>
          <a href={SUPPORT_MAILTO} className="app-accent-link hover:underline">{t('contact')}</a>
        </section>

      </main>

      <footer className="app-page-container app-page-footer">
        <p className="text-xs text-(--app-muted) text-center">© {new Date().getFullYear()} InkPoem. {t('allRightsReserved')}</p>
      </footer>
    </div>
  );
}
