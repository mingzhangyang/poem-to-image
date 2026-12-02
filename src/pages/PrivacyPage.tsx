import { LegalPage } from './LegalPage';
import { getPrivacyCopy } from './privacyCopy';
export function PrivacyPage() {
  return <LegalPage kind="privacy" getCopy={getPrivacyCopy} />;
}
