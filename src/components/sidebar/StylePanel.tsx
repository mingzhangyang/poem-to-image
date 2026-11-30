import type { useTemplatePanelSession } from './useTemplatePanelSession';
import { useId, useRef, type KeyboardEvent } from 'react';
import type { SidebarProps, StyleTab } from '../../types';
import { PersonalTemplatesPanel } from './PersonalTemplatesPanel';
import { BackgroundPanel } from './BackgroundPanel';
import { TemplatesPanel } from './TemplatesPanel';

type StylePanelProps = Pick<SidebarProps, 't' | 'language' | 'templates' | 'background'> & {
  balance: SidebarProps['billing']['balance'];
  canLeaveEditor: () => boolean;
  tab: StyleTab;
  onTabChange: (tab: StyleTab) => void;
  templateSession: ReturnType<typeof useTemplatePanelSession>;
};

const TABS = ['templates', 'background'] as const;

/** Style navigation shares the same background and template state across layouts. */
export function StylePanel({ t, language, templates, background, balance, tab, onTabChange, templateSession, canLeaveEditor }: StylePanelProps) {
  const id = useId();
  const { personalOpen, setPersonalOpen } = templateSession;
  const refs = useRef<Partial<Record<StyleTab, HTMLButtonElement | null>>>({});
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, current: StyleTab) => {
    let next: StyleTab;
    if (event.key === 'Home') next = 'templates';
    else if (event.key === 'End') next = 'background';
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') next = current === 'templates' ? 'background' : 'templates';
    else return;
    event.preventDefault();
    onTabChange(next);
    refs.current[next]?.focus();
  };
  return (
    <div className="min-w-0">
      <div className="sticky top-0 z-20 space-y-2 bg-(--app-surface-strong) px-2 py-2 lg:px-6 lg:pt-4">
        <h2 className="hidden text-sm font-semibold text-(--app-ink) lg:block">{t('navStyle')}</h2>
        <div role="tablist" aria-label={t('navStyle')} className="app-segment grid grid-cols-2 gap-1 p-1">
          {TABS.map((item) => (
            <button key={item} ref={(node) => { refs.current[item] = node; }} type="button" role="tab"
              id={id + '-' + item} aria-selected={tab === item} aria-controls={id + '-panel-' + item}
              tabIndex={tab === item ? 0 : -1} onClick={() => onTabChange(item)}
              onKeyDown={(event) => onKeyDown(event, item)}
              className="app-segment-button min-h-11 min-w-0 [overflow-wrap:anywhere] px-2 py-1 text-sm font-medium">
              {t(item === 'templates' ? 'builtInBackgrounds' : 'customBackgrounds')}
            </button>
          ))}
        </div>
      </div>
      {TABS.map((item) => (
        <div key={item} role="tabpanel" id={id + '-panel-' + item} aria-labelledby={id + '-' + item} hidden={tab !== item}>
          {tab === item && (item === 'templates'
            ? <TemplatesPanel t={t} templates={templates} background={background} session={templateSession} />
            : <BackgroundPanel t={t} language={language} background={background} balance={balance} canLeaveEditor={canLeaveEditor} />)}
        </div>
      ))}
      <div className="px-3 py-2 lg:px-6">
        <button type="button" aria-expanded={personalOpen || templates.saveForm.isOpen} disabled={templates.saveForm.isOpen} onClick={() => setPersonalOpen(open => !open)} className="app-button-secondary min-h-11 w-full px-3 text-sm">{t('myTemplates')}</button>
        <button type="button" onClick={() => { setPersonalOpen(true); templates.saveForm.onOpen(); }} className="min-h-11 w-full text-sm text-(--app-accent-700)">{t('saveAsTemplate')}</button>
      </div>
      {(personalOpen || templates.saveForm.isOpen) && <PersonalTemplatesPanel t={t} language={language} templates={templates} background={background} session={templateSession} />}
    </div>
  );
}
