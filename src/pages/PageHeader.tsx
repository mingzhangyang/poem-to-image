import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { Logo } from '../components/logo';

/** Auth/data-independent shared chrome. Public routes intentionally retain
 * document navigation into the editor; account routes retain router links. */
export function PageHeader({ children, documentNavigation = false, sticky = true }: {
  children: ReactNode;
  documentNavigation?: boolean;
  sticky?: boolean;
}) {
  const brand = <>
    <span aria-hidden="true" className="app-page-logo"><Logo className="h-7 w-7" /></span>
    <span>InkPoem</span>
  </>;
  return (
    <header className={'app-surface-header app-page-header' + (sticky ? ' app-page-header-sticky' : '')}>
      <div className="app-page-container app-page-header-inner">
        {documentNavigation
          ? <a href="/" className="app-page-brand">{brand}</a>
          : <Link to="/" className="app-page-brand">{brand}</Link>}
        {children}
      </div>
    </header>
  );
}

export function PageBackLink({ children }: { children: ReactNode }) {
  return (
    <Link to="/" className="app-page-back-link">
      <ArrowLeft aria-hidden="true" className="h-4 w-4 shrink-0" />
      <span>{children}</span>
    </Link>
  );
}
