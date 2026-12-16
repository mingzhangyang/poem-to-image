import { Suspense, StrictMode, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { AppAuthContext, NoAuthProvider, type AppAuthContextValue } from './context/auth';
import { ToastProvider } from './components/ToastProvider';
import { installStaleBundleRecovery } from './staleBundleRecovery';
import './index.css';

installStaleBundleRecovery();

const loadApp = async () => ({ default: (await import('./App.tsx')).default });
const loadClerkProvider = async () => ({ default: (await import('@clerk/react')).ClerkProvider });
const loadClerkBridge = async () => ({ default: (await import('./components/auth/ClerkAuthBridge')).ClerkAuthBridge });
const NotFoundPage = lazy(() => import('./pages/NotFoundPage'));
const App = lazy(loadApp);
const ClerkProvider = lazy(loadClerkProvider);
const ClerkAuthBridge = lazy(loadClerkBridge);
const AccountPage = lazy(async () => ({ default: (await import('./pages/AccountPage.tsx')).AccountPage }));
const PrivacyPage = lazy(async () => ({ default: (await import('./pages/PrivacyPage.tsx')).PrivacyPage }));
const TermsPage = lazy(async () => ({ default: (await import('./pages/TermsPage.tsx')).TermsPage }));
const loadLibraryPage = async () => ({ default: (await import('./pages/LibraryPage.tsx')).LibraryPage });
const LibraryPage = lazy(loadLibraryPage);
// On a cold direct navigation, fetch the route chunk while Clerk's SDK is
// loading rather than waiting for its provider to render the route first.
if (typeof window !== 'undefined' && /^\/library(?:\/|$)/.test(window.location.pathname)) {
  void loadLibraryPage().catch(() => { /* The lazy route still handles failures. */ });
}
const AboutPage = lazy(async () => ({ default: (await import('./pages/AboutPage.tsx')).AboutPage }));
const PricingPage = lazy(async () => ({ default: (await import('./pages/PricingPage.tsx')).PricingPage }));

const ShareViewerPage = lazy(async () => ({ default: (await import('./pages/ShareViewerPage.tsx')).default }));
const GalleryPage = lazy(async () => ({ default: (await import('./pages/GalleryPage.tsx')).default }));

const runtimeClerkKey = typeof window !== 'undefined'
  ? (window as { __INKPOEM_CLERK_PUBLISHABLE_KEY?: string }).__INKPOEM_CLERK_PUBLISHABLE_KEY
  : undefined;
const clerkPublishableKey = runtimeClerkKey ?? (import.meta.env.VITE_CLERK_PUBLISHABLE_KEY as string | undefined);

// Development server only (stripped from production builds): Playwright specs
// set this to sign in a fixed test account, so cloud-backed flows can run
// against route-intercepted APIs without a Clerk instance.
const devTestAccount = import.meta.env.DEV && typeof window !== 'undefined'
  ? (window as { __INKPOEM_DEV_TEST_ACCOUNT?: { userId: string; token: string } }).__INKPOEM_DEV_TEST_ACCOUNT
  : undefined;
const devTestAuth: AppAuthContextValue | null = devTestAccount
  ? {
    isLoaded: true,
    isSignedIn: true,
    userId: devTestAccount.userId,
    user: null,
    getToken: async () => devTestAccount.token,
  }
  : null;

// Only warm the editor on a direct editor entry. Public routes must not
// download editor/auth chunks or touch the local draft database.
if (window.location.pathname === '/') {
  void loadApp().catch(() => { /* The lazy route owns error handling. */ });
  void import('./editorDraftStore').then(({ warmEditorDraftStorage }) => warmEditorDraftStorage()).catch(() => {});
  if (clerkPublishableKey && !devTestAuth) {
    void loadClerkProvider().catch(() => {});
    void loadClerkBridge().catch(() => {});
  }
}

function RouteFallback() {
  return (
    <div className="min-h-dvh flex items-center justify-center text-sm text-[var(--app-accent-700)]">
      Loading...
    </div>
  );
}

function AppRoutes() {
  return (
    <Suspense fallback={<RouteFallback />}>
      <Routes>
        <Route path="/" element={<App />} />
        <Route path="/account" element={<AccountPage />} />
        {/* One route keeps loaded pages and collection scroll state across detail navigation. */}
        <Route path="/library/:id?" element={<LibraryPage />} />
        <Route path="/about" element={<AboutPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Suspense>
  );
}

function EditorWithAuth() {
  if (devTestAuth) {
    return <AppAuthContext.Provider value={devTestAuth}><AppRoutes /></AppAuthContext.Provider>;
  }
  return clerkPublishableKey ? (
    <Suspense fallback={<RouteFallback />}>
      <ClerkProvider publishableKey={clerkPublishableKey} afterSignOutUrl="/">
        <ClerkAuthBridge><AppRoutes /></ClerkAuthBridge>
      </ClerkProvider>
    </Suspense>
  ) : (
    <NoAuthProvider><AppRoutes /></NoAuthProvider>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <ToastProvider>
        <Routes>
          <Route path="/s/:id" element={<Suspense fallback={<RouteFallback />}><ShareViewerPage /></Suspense>} />
          <Route path="/gallery" element={<Suspense fallback={<RouteFallback />}><GalleryPage /></Suspense>} />
          <Route path="/pricing" element={<Suspense fallback={<RouteFallback />}><PricingPage /></Suspense>} />
          <Route path="/privacy" element={<Suspense fallback={<RouteFallback />}><PrivacyPage /></Suspense>} />
          <Route path="/terms" element={<Suspense fallback={<RouteFallback />}><TermsPage /></Suspense>} />
          <Route path="/*" element={<EditorWithAuth />} />
        </Routes>
      </ToastProvider>
    </BrowserRouter>
  </StrictMode>
);
