import { Link } from 'react-router-dom';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { Logo } from '../components/logo';
import { useAppAuth } from '../context/auth';
import { useLang } from '../hooks/useLang';
import { usePageMetadata } from '../hooks/usePageMetadata';
import { shareCopy } from '../sharing/copy';
import { galleryCopy } from '../sharing/galleryCopy';
import { AnonymousLibrary, SignedInLibrary } from './library/LibrarySources';
import './library.css';

/** The creator's collection and independent artwork detail, on every screen size. */
export function LibraryPage() {
  const { isLoaded, isSignedIn, userId } = useAppAuth();
  const { t, language } = useLang();
  const gallery = galleryCopy[language];
  const title = shareCopy[language].manageShares;
  usePageMetadata({ title: title + ' – InkPoem', robots: 'noindex, nofollow' });

  return (
    <div className="library-page min-h-dvh">
      <header className="library-topbar sticky top-0 z-10">
        <div className="mx-auto flex min-h-14 max-w-6xl flex-wrap items-center justify-between gap-x-4 px-4 sm:px-6">
          <Link to="/" className="flex items-center gap-2 text-lg font-bold text-(--app-accent-900)">
            <Logo className="h-7 w-7" />
            <span>InkPoem</span>
          </Link>
          <nav aria-label="InkPoem" className="flex flex-wrap items-center gap-3 py-2 text-xs text-gray-600 sm:gap-5 sm:text-sm">
            {isSignedIn ? <Link to="/account" className="hover:text-(--app-accent-800)">{t('account')}</Link> : null}
            <Link to="/" className="flex items-center gap-1.5 hover:text-(--app-accent-800)">
              <ArrowLeft className="h-4 w-4" />{t('backToEditor')}
            </Link>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 pb-14 pt-7 sm:px-6 sm:pt-9">
        {!isLoaded ? (
          <p role="status" className="flex items-center gap-2 text-sm text-(--app-accent-700)">
            <Loader2 size={15} className="animate-spin" />{gallery.loading}
          </p>
        ) : isSignedIn ? (
          // Keyed by account so loads and mutations never cross accounts.
          <SignedInLibrary key={userId} language={language} />
        ) : (
          <AnonymousLibrary language={language} signInLabel={t('signIn')} />
        )}
      </main>
    </div>
  );
}
