import type { ReactNode } from 'react';
import { LogIn } from 'lucide-react';
import { AuthSignInButton } from '../components/auth/ClerkUi';

/** Account and Library use exactly the same primary sign-in control. */
export function PageSignInAction({ children }: { children: ReactNode }) {
  return (
    <AuthSignInButton mode="modal">
      <button type="button"
        className="app-button-primary inline-flex min-h-11 shrink-0 items-center gap-2 px-5 py-2.5 text-sm font-medium">
        <LogIn aria-hidden="true" className="h-4 w-4" />{children}
      </button>
    </AuthSignInButton>
  );
}
