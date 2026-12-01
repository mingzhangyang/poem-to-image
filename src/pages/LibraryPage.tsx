import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { PageHeader, PageBackLink } from './PageHeader';
import { useAppAuth } from '../context/auth';
import { useLang } from '../hooks/useLang';
import { usePageMetadata } from '../hooks/usePageMetadata';
import { shareCopy } from '../sharing/copy';
import { galleryCopy } from '../sharing/galleryCopy';
import { AnonymousLibrary, SignedInLibrary } from './library/LibrarySources';
import { PrivateLibrary } from './library/PrivateLibrary';
import { privateLibraryCopy } from '../cloudProjects/libraryCopy';
import './library.css';

/** The creator's collection and independent artwork detail, on every screen size. */
export function LibraryPage() {
  const { isLoaded, isSignedIn, userId } = useAppAuth();
  const { t, language } = useLang();
  const gallery = galleryCopy[language];
  const { id } = useParams();
  const [search] = useSearchParams();
  const privateTab = !id && search.get('tab') === 'private' && !!userId && isSignedIn;
  const privateCopy = privateLibraryCopy[language];
  const title = privateTab ? privateCopy.private : shareCopy[language].manageShares;
  usePageMetadata({ title: title + ' – InkPoem', robots: 'noindex, nofollow' });

  return (
    <div className="app-page app-page-wide library-page">
      <PageHeader>
        <nav aria-label="InkPoem" className="app-page-header-actions">
          {isSignedIn ? <Link to="/account" className="app-page-back-link">{t('account')}</Link> : null}
          <PageBackLink>{t('backToEditor')}</PageBackLink>
        </nav>
      </PageHeader>
      <main className="app-page-container app-page-main">
        {isLoaded && isSignedIn && userId && !id ? (
          <nav aria-label={gallery.accountTitle} className="mb-5 flex flex-wrap gap-2 border-b border-(--app-line) pb-3">
            <Link to="/library?tab=private" aria-current={privateTab ? 'page' : undefined}
              className={(privateTab ? 'library-primary' : 'library-secondary') + ' inline-flex min-h-11 items-center rounded-lg px-4 py-2 text-sm font-medium'}>{privateCopy.private}</Link>
            <Link to="/library" aria-current={!privateTab ? 'page' : undefined}
              className={(!privateTab ? 'library-primary' : 'library-secondary') + ' inline-flex min-h-11 items-center rounded-lg px-4 py-2 text-sm font-medium'}>{privateCopy.shared}</Link>
          </nav>
        ) : null}
        {!isLoaded ? (
          <p role="status" className="flex items-center gap-2 text-sm text-(--app-accent-700)">
            <Loader2 size={15} className="animate-spin" />{gallery.loading}
          </p>
        ) : isSignedIn && userId ? (
          // Keyed by account so loads and mutations never cross accounts.
          privateTab ? <PrivateLibrary key={userId} accountId={userId} language={language} />
            : <SignedInLibrary key={userId} language={language} />
        ) : (
          <AnonymousLibrary language={language} signInLabel={t('signIn')} />
        )}
      </main>
    </div>
  );
}
