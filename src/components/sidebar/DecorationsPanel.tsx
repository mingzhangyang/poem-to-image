import { Stamp } from 'lucide-react';
import type { DecorationsSectionProps, TranslateFn } from '../../types';
import { ControlSection } from '../ControlSection';
import { AddElementActions } from './AddElementActions';
import { CustomTextList } from './CustomTextList';
import { LogoList } from './LogoList';
import { OrnamentLibrary } from './OrnamentLibrary';
import { SealControls } from './SealControls';
import { SignatureList } from './SignatureList';

interface DecorationsPanelProps {
  t: TranslateFn;
  decorations: DecorationsSectionProps;
}

export function DecorationsPanel({ t, decorations }: DecorationsPanelProps) {
  const ornamentCount = decorations.logos.filter(item => item.ornamentId).length;
  const summaryParts = [
    decorations.showStamp && decorations.stampSupported ? t('showStamp') : null,
    `${decorations.customTexts.length} ${t('customTexts')}`,
    `${decorations.logos.filter(item => !item.ornamentId).length} ${t('logos')}`,
    ornamentCount > 0 ? `${ornamentCount} ${t('ornaments')}` : null,
    decorations.signatures.length > 0 ? `${decorations.signatures.length} ${t('signatures')}` : null,
  ].filter(Boolean);

  return (
    <ControlSection
      title={t('decorations')}
      icon={<Stamp className="w-4 h-4" />}
      tint="var(--app-cat-decorations)"
      summary={summaryParts.join(' · ')}
    >
      <div className="space-y-4">
        <div className="app-soft-surface p-3 rounded-lg space-y-3">
          <SealControls t={t} decorations={decorations} />
        </div>

        <OrnamentLibrary t={t} decorations={decorations} />
        <AddElementActions t={t} decorations={decorations} />
        <CustomTextList t={t} decorations={decorations} />
        <SignatureList t={t} decorations={decorations} />
        <LogoList t={t} decorations={decorations} />
      </div>
    </ControlSection>
  );
}
