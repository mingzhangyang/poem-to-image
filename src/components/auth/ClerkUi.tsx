import { Suspense, lazy, type ReactNode } from 'react';

const runtimeClerkKey = typeof window !== 'undefined'
  ? (window as { __INKPOEM_CLERK_PUBLISHABLE_KEY?: string }).__INKPOEM_CLERK_PUBLISHABLE_KEY
  : undefined;
export const CLERK_CONFIGURED = !!(runtimeClerkKey ?? import.meta.env.VITE_CLERK_PUBLISHABLE_KEY);
// Dev-only signed-out visual fixture: render the real trigger presentation
// without a Clerk session, token, or SDK. Production never enables this path.
const devSignedOut = import.meta.env.DEV && !CLERK_CONFIGURED && typeof window !== 'undefined'
  && (window as { __INKPOEM_DEV_TEST_SIGNED_OUT?: boolean }).__INKPOEM_DEV_TEST_SIGNED_OUT === true;
export const SIGN_IN_AVAILABLE = CLERK_CONFIGURED || devSignedOut;
const ClerkSignInButton = lazy(async () => ({ default: (await import('@clerk/react')).SignInButton }));
const ClerkUserButton = lazy(async () => ({ default: (await import('@clerk/react')).UserButton }));

interface AuthSignInButtonProps {
  children: ReactNode;
  mode?: 'modal' | 'redirect';
  fallback?: ReactNode;
}

export function AuthSignInButton({ children, mode = 'modal', fallback = null }: AuthSignInButtonProps) {
  if (devSignedOut) return <>{children}</>;
  if (!CLERK_CONFIGURED) {
    return <>{fallback}</>;
  }

  return (
    <Suspense fallback={fallback}>
      <ClerkSignInButton mode={mode}>{children}</ClerkSignInButton>
    </Suspense>
  );
}

interface AuthUserButtonProps {
  fallback?: ReactNode;
}

export function AuthUserButton({ fallback = null }: AuthUserButtonProps) {
  if (!CLERK_CONFIGURED) {
    return <>{fallback}</>;
  }

  return (
    <Suspense fallback={fallback}>
      <ClerkUserButton />
    </Suspense>
  );
}
