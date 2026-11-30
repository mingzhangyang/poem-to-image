import { PageHeader, PageBackLink } from './PageHeader';
import { usePageMetadata } from '../hooks/usePageMetadata';

function Section({ title, children }: { title: string; children: import('react').ReactNode }) {
  return (
    <section>
      <h2 className="text-lg font-semibold text-(--app-ink) mb-3">{title}</h2>
      <div className="text-(--app-muted) space-y-2 text-sm leading-relaxed">{children}</div>
    </section>
  );
}

export function PrivacyPage() {
  usePageMetadata({
    title: 'Privacy Policy – InkPoem',
    description: 'Learn how InkPoem collects, uses, and protects your personal data.',
    canonical: 'https://inkpoem.com/privacy',
    ogTitle: 'Privacy Policy – InkPoem',
    ogUrl: 'https://inkpoem.com/privacy',
    robots: 'index, follow',
  });

  return (
    <div className="app-page app-page-narrow">
      <PageHeader>
        <PageBackLink>Back to Editor</PageBackLink>
      </PageHeader>

      <main className="app-page-container app-page-main space-y-8">
        <div>
          <h1 className="app-page-title">Privacy Policy</h1>
          <p className="text-sm text-(--app-muted) mt-1">Effective date: October 28, 2026</p>
        </div>

        <Section title="Overview">
          <p>
            InkPoem ("we", "us", or "our") is committed to protecting your privacy. This policy explains what
            information we collect, how we use it, and your rights regarding your data when you use
            inkpoem.com.
          </p>
        </Section>

        <Section title="Information We Collect">
          <p><strong className="text-(--app-ink)">Account information</strong> — When you sign in, we collect your email address and a unique user ID via Clerk, our authentication provider. We do not store passwords.</p>
          <p><strong className="text-(--app-ink)">Payment information</strong> — Purchases are processed by Stripe. We do not store your card number or payment details; Stripe handles all payment data under their own privacy policy.</p>
          <p><strong className="text-(--app-ink)">Usage data</strong> — We store records of AI generation requests and credit transactions in order to maintain your credit balance and provide transaction history.</p>
          <p><strong className="text-(--app-ink)">Editor and AI content</strong> — Poem text sent for AI image generation is shared with the chosen provider (Google Gemini or OpenAI). Your ordinary unpublished editor drafts remain in this browser; we do not intentionally persist submitted poem text for AI generation.</p>
          <p><strong className="text-(--app-ink)">Artwork you choose to publish</strong> — When you explicitly publish a shareable artwork link, we store a flattened image of your artwork, its social-preview image, the title and author you entered, and the creation time on Cloudflare R2/D1. This publication is publicly accessible to anyone with the link. Publishing does not upload your editable editor project.</p>
          <p><strong className="text-(--app-ink)">Shares saved to your account</strong> — If you are signed in when you publish, or later choose to add shares from this browser to your account, we link those shares to your account ID so you can list and remove them on any device. Shares published while signed out are not linked to any account.</p>
          <p><strong className="text-(--app-ink)">Public gallery</strong> — If you choose to submit a permanent share from your account to the public gallery, we record that request and our review decision. Reviewers can see which account submitted it. An approved artwork, with its title and author, is listed at inkpoem.com/gallery, where anyone can browse it without the link. You can withdraw it from the gallery at any time without revoking the share.</p>
          <p><strong className="text-(--app-ink)">Reports</strong> — When a visitor reports a shared artwork, we store the reason they chose and a pseudonymous identifier computed with a secret key from the artwork and their network address (for IPv6, the network prefix), so one visitor counts once. We do not store the address itself. Reports are deleted once we have reviewed them, when the share is revoked, or after 90 days at the latest.</p>
          <p><strong className="text-(--app-ink)">Publishing abuse protection</strong> — We use a hashed, pseudonymous network address identifier for temporary per-hour and per-day publishing rate limits; expired counters are periodically deleted.</p>
        </Section>

        <Section title="How We Use Your Information">
          <ul className="list-disc list-inside space-y-1">
            <li>To authenticate you and manage your account</li>
            <li>To process payments and maintain your credit balance</li>
            <li>To generate AI images based on your input</li>
            <li>To display your transaction history</li>
            <li>To improve the reliability and performance of the service</li>
            <li>To serve public artwork you deliberately publish and generate its share-preview metadata</li>
            <li>To enforce temporary anonymous publication limits</li>
            <li>To review gallery submissions and reports about published artwork</li>
          </ul>
        </Section>

        <Section title="Third-Party Services">
          <p>We rely on the following third-party services, each governed by their own privacy policies:</p>
          <ul className="list-disc list-inside space-y-1 mt-2">
            <li><strong className="text-(--app-ink)">Clerk</strong> — Authentication and user management</li>
            <li><strong className="text-(--app-ink)">Stripe</strong> — Payment processing</li>
            <li><strong className="text-(--app-ink)">Cloudflare</strong> — Hosting, edge computing, D1 database and private R2 storage for public artwork snapshots</li>
            <li><strong className="text-(--app-ink)">Google Gemini</strong> — AI image generation</li>
            <li><strong className="text-(--app-ink)">OpenAI</strong> — AI image generation</li>
          </ul>
        </Section>

        <Section title="Data Retention">
          <p>We retain account and transaction records for account and billing operations. You can request access or deletion by contacting us, subject to applicable recordkeeping requirements.</p>
          <p>Published artworks remain available until you revoke their share, from your account if the share is linked to it, or otherwise using the private deletion capability saved in the publishing browser or independently backed up by you. Do not include that key in a publicly shared link. Revocation immediately removes public access and clears the stored title and author. We delete the corresponding artwork images from storage, retrying failed deletions during scheduled maintenance; a non-content revocation tombstone remains in the database. Copies already downloaded by visitors or cached by third-party social platforms cannot be recalled.</p>
        </Section>

        <Section title="Cookies">
          <p>Authentication sessions use cookies and similar technologies required by Clerk. We use browser local storage for editor drafts and language preferences. Your anonymous share history, link identifiers and private deletion capabilities are saved in this browser's IndexedDB before uploading artwork, including pending publication attempts; existing localStorage share credentials are migrated when available. This local browser database is not encrypted or synchronized across devices, and clearing site data can remove it. You can independently back up a private deletion capability to revoke an artwork from another browser. We do not use these items for advertising or third-party tracking.</p>
        </Section>

        <Section title="Your Rights">
          <p>Depending on your location, you may have the right to access, correct, or delete your personal data. To exercise these rights, please contact us at the email below.</p>
        </Section>

        <Section title="Contact">
          <p>If you have any questions about this Privacy Policy, please contact us at <a href="mailto:contact@inkpoem.com" className="app-accent-link hover:underline">contact@inkpoem.com</a>.</p>
        </Section>
      </main>

      <footer className="app-page-container app-page-footer">
        <p className="text-xs text-(--app-muted) text-center">© {new Date().getFullYear()} InkPoem. All rights reserved.</p>
      </footer>
    </div>
  );
}
