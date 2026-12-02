import { LegalPage } from './LegalPage';
import { getTermsCopy } from './termsCopy';
export function TermsPage() {
  return <LegalPage kind="terms" getCopy={getTermsCopy} />;
}
