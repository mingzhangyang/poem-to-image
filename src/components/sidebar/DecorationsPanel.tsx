import { useContext, useEffect, useRef } from 'react';
import { ElementSelectionContext } from '../../elementSelection';
import { Stamp } from 'lucide-react';
import type { DecorationsSectionProps, TranslateFn } from '../../types';
import { ControlSection } from '../ControlSection';
import { AddElementActions } from './AddElementActions';
import { CustomTextList } from './CustomTextList';
import { LogoList } from './LogoList';
import { OrnamentLibrary, PlacedOrnamentControls } from './OrnamentLibrary';
import { SealControls } from './SealControls';
import { SignatureList } from './SignatureList';

interface DecorationsPanelProps {
  t: TranslateFn;
  decorations: DecorationsSectionProps;
  cardFontFamily: string;
  legacySpacing: { lineHeight: number; letterSpacing: number };
}

export function DecorationsPanel({ t, decorations, cardFontFamily, legacySpacing }: DecorationsPanelProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const { selection, revision, editRequest } = useContext(ElementSelectionContext);
  useEffect(() => {
    if (!selection) return;
    const frame = window.requestAnimationFrame(() => {
      const panel = panelRef.current;
      const target = Array.from(panel?.querySelectorAll<HTMLElement>('[data-element-kind]') ?? [])
        .find(item => item.dataset.elementKind === selection.kind && item.dataset.elementId === selection.id);
      const scroller = panel?.closest<HTMLElement>('.app-sidebar-scrollbar');
      if (target && scroller) {
        const offset = target.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
        scroller.scrollTop += offset - 72;
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [selection, revision, editRequest]);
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
      <div ref={panelRef} className="space-y-4">
        <AddElementActions t={t} decorations={decorations} />
        <section aria-label={t('elementLibrary')} className="space-y-2">
          <h4 className="text-xs font-medium text-(--app-accent-500)">{t('elementLibrary')}</h4>
          <OrnamentLibrary t={t} decorations={decorations} />
        </section>
        <section aria-label={t('placedElements')} className="space-y-3 border-t border-[rgba(34,48,52,0.08)] pt-3">
          <h4 className="text-xs font-medium text-(--app-accent-500)">{t('placedElements')}</h4>
          {!(decorations.showStamp && decorations.stampSupported) && !decorations.customTexts.length && !decorations.signatures.length && !decorations.logos.length && (
            <p className="text-xs text-(--app-accent-500)">{t('noPlacedElements')}</p>
          )}
          {/* Keep the editor mounted so hiding the seal does not reset its disclosure. */}
          <div data-element-kind="stamp" data-element-id="stamp" hidden={!(decorations.showStamp && decorations.stampSupported)} className="app-soft-surface p-3 rounded-lg space-y-3">
            <SealControls t={t} decorations={decorations} />
          </div>
          <PlacedOrnamentControls t={t} decorations={decorations} />
          <CustomTextList t={t} decorations={decorations} cardFontFamily={cardFontFamily} legacySpacing={legacySpacing} />
          <SignatureList t={t} decorations={decorations} />
          <LogoList t={t} decorations={decorations} />
        </section>
      </div>
    </ControlSection>
  );
}
