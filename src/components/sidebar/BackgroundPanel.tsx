import { useId, useState } from 'react';
import { ChevronDown, ChevronRight, Loader2, LogIn, Palette, Sparkles, Upload } from 'lucide-react';
import type { Language, TranslationKey } from '../../translations';
import { PAPER_STYLES, paperPreviewStyle } from '../../paperStyles';
import { GRADIENT_PRESETS, SOLID_COLOR_PRESET_GROUPS } from '../../backgroundPresets';
import { CREDIT_COST } from '../../types';
import type { AiProvider, BackgroundType, BackgroundSectionProps, TranslateFn } from '../../types';
import { ControlSection } from '../ControlSection';
import { BackgroundAdjustments } from './BackgroundAdjustments';
import { MAX_AI_POEM_LENGTH, MAX_AI_PROMPT_LENGTH } from '../../aiBackgroundPrompt';
import { useAppAuth } from '../../context/auth';
import { AuthSignInButton } from '../auth/ClerkUi';
import { EditorRouteLink } from './EditorRouteLink';

const CLERK_CONFIGURED = !!import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;

const backgroundTypeLabels: Record<BackgroundType, TranslationKey> = {
  solid: 'bgSolid',
  paper: 'bgPaper',
  gradient: 'bgGradient',
  transparent: 'bgTransparent',
  image: 'bgImage',
  ai: 'bgAI',
};

const aiProviders: AiProvider[] = ['gemini', 'openai'];

const PROVIDER_META: Record<AiProvider, { title: string; tradeoffKey: TranslationKey; detailKey: TranslationKey }> = {
  gemini: {
    title: 'Gemini',
    tradeoffKey: 'geminiTradeoff',
    detailKey: 'geminiDetail',
  },
  openai: {
    title: 'OpenAI',
    tradeoffKey: 'openaiTradeoff',
    detailKey: 'openaiDetail',
  },
};

const PROMPT_SUGGESTIONS = [
  'misty ink wash',
  'aged rice paper',
  'moonlit bamboo shadows',
  'quiet temple courtyard at dawn',
  'soft editorial paper texture',
  'gold-flecked calligraphy backdrop',
];

interface BackgroundPanelProps {
  t: TranslateFn;
  language: Language;
  background: BackgroundSectionProps;
  balance: number | null;
  canLeaveEditor: () => boolean;
}

export function BackgroundPanel({ t, language, background, balance, canLeaveEditor }: BackgroundPanelProps) {
  const { isSignedIn } = useAppAuth();
  const promptDisclosureId = useId();
  const [isPromptHelpOpen, setIsPromptHelpOpen] = useState(false);
  const requiredCredits = CREDIT_COST[background.aiProvider];
  const hasPromptSource = background.aiPrompt.trim().length > 0 || background.hasPoemText;
  const isBalanceLoading = isSignedIn && balance === null;
  const hasEnoughCredits = balance !== null && balance >= requiredCredits;
  const canGenerate = isSignedIn && hasPromptSource && hasEnoughCredits && !background.isGeneratingAI;
  const generationHint = !isSignedIn
    ? t('errSignInRequired')
    : !hasPromptSource
      ? t('errNoPrompt')
      : isBalanceLoading
        ? t('loadingBalance')
        : !hasEnoughCredits
          ? t('errInsufficientCredits')
          : null;
  const summary = (() => {
    if (background.backgroundType === 'ai') {
      return `AI · ${background.aiProvider === 'gemini' ? 'Gemini' : 'OpenAI'}`;
    }

    if (background.backgroundType === 'image') {
      if (!background.backgroundImage) return t('bgImage');
      if (background.backgroundImageSource === 'template') return t('builtInBackgrounds');
      if (background.backgroundImageSource === 'ai') return t('bgAI');
      return t('uploadImage');
    }

    return t(backgroundTypeLabels[background.backgroundType]);
  })();


  return (
    <ControlSection
      title={t('background')}
      icon={<Palette className="w-4 h-4" />}
      tint="var(--app-cat-background)"
      summary={summary}
      hideHeading
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-2">
          {(['solid', 'paper', 'gradient', 'transparent', 'image', 'ai'] as BackgroundType[]).map((type) => (
            <button
              key={type}
              type="button"
              onClick={() => background.onBackgroundTypeChange(type)}
              aria-pressed={background.backgroundType === type}
              className="app-choice min-h-10 px-3 py-2 text-xs"
            >
              {t(backgroundTypeLabels[type])}
            </button>
          ))}
        </div>

        {background.backgroundType === 'paper' ? (
          <div className="grid grid-cols-3 gap-2" role="group" aria-label={t('bgPaper')}>
            {PAPER_STYLES.map((paper) => (
              <button
                key={paper.id}
                type="button"
                aria-pressed={background.paperId === paper.id}
                onClick={() => background.onPaperIdChange(paper.id)}
                className={`min-w-0 rounded-xl border p-1.5 text-center transition-colors ${background.paperId === paper.id ? 'border-(--app-accent-500) ring-2 ring-(--app-accent-200)' : 'border-[rgba(34,48,52,0.12)] hover:border-(--app-accent-400)'}`}
              >
                <span aria-hidden="true" className="block h-12 rounded-md border border-black/5" style={paperPreviewStyle(paper.id)} />
                <span className="mt-1.5 block text-[11px] leading-4 text-(--app-accent-700)">
                  {language.startsWith('zh') ? paper.labelZh : paper.labelEn}
                </span>
              </button>
            ))}
          </div>
        ) : null}


        {background.backgroundType === 'solid' ? (
          <div className="space-y-3">
            {SOLID_COLOR_PRESET_GROUPS.map((group) => (
              <div key={group.id} className="space-y-2">
                <p className="text-xs font-semibold text-(--app-accent-600)">{t(group.labelKey)}</p>
                <div className="grid grid-cols-4 gap-2" role="group" aria-label={t(group.labelKey)}>
                  {group.colors.map((swatch) => {
                    const name = t(swatch.labelKey);
                    const isSelected = background.backgroundColor.toLowerCase() === swatch.hex.toLowerCase();
                    return (
                      <button
                        key={swatch.id}
                        type="button"
                        onClick={() => background.onBackgroundColorChange(swatch.hex)}
                        aria-label={`${name} (${swatch.hex})`}
                        aria-pressed={isSelected}
                        title={`${name} · ${swatch.hex}`}
                        className={`min-w-0 rounded-xl border p-1.5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--app-accent-500) ${
                          isSelected
                            ? 'border-(--app-accent-500) bg-(--app-accent-50) ring-2 ring-(--app-accent-200)'
                            : 'border-[rgba(34,48,52,0.12)] hover:border-(--app-accent-400)'
                        }`}
                      >
                        <span aria-hidden="true" className="mx-auto block h-9 w-9 rounded-full border border-black/10" style={{ backgroundColor: swatch.hex }} />
                        <span className="mt-1 block truncate text-center text-[10px] leading-4 text-(--app-accent-700)">{name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
            <div className="flex items-center gap-3">
              <input
                type="color"
                aria-label={t('bgSolid')}
                value={background.backgroundColor}
                onChange={(event) => background.onBackgroundColorChange(event.target.value)}
                className="w-10 h-10 rounded cursor-pointer border-0 p-0"
              />
              <span className="text-sm text-(--app-accent-700) uppercase font-mono">{background.backgroundColor}</span>
            </div>
          </div>
        ) : null}

        {background.backgroundType === 'gradient' ? (
          <div className="space-y-3">
            <div className="space-y-2">
              <p className="text-xs font-semibold text-(--app-accent-600)">{t('bgGradientPresets')}</p>
              <div className="grid grid-cols-2 gap-2" role="group" aria-label={t('bgGradientPresets')}>
                {GRADIENT_PRESETS.map((preset) => {
                  const name = t(preset.labelKey);
                  const isSelected = background.gradientColor1.toLowerCase() === preset.from.toLowerCase()
                    && background.gradientColor2.toLowerCase() === preset.to.toLowerCase()
                    && background.gradientDirection === preset.direction;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        background.onGradientColor1Change(preset.from);
                        background.onGradientColor2Change(preset.to);
                        background.onGradientDirectionChange(preset.direction);
                      }}
                      aria-label={name}
                      aria-pressed={isSelected}
                      title={name}
                      className={`min-w-0 rounded-xl border p-1.5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--app-accent-500) ${
                        isSelected
                          ? 'border-(--app-accent-500) bg-(--app-accent-50) ring-2 ring-(--app-accent-200)'
                          : 'border-[rgba(34,48,52,0.12)] hover:border-(--app-accent-400)'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className="block h-10 w-full rounded-lg border border-black/5"
                        style={{ backgroundImage: `linear-gradient(${preset.direction}, ${preset.from}, ${preset.to})` }}
                      />
                      <span className="mt-1 block truncate text-center text-[11px] leading-4 text-(--app-accent-700)">{name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="flex items-center gap-3">
              <input
                type="color"
                aria-label={`${t('bgGradient')} 1`}
                value={background.gradientColor1}
                onChange={(event) => background.onGradientColor1Change(event.target.value)}
                className="w-8 h-8 rounded cursor-pointer border-0 p-0"
              />
              <input
                type="color"
                aria-label={`${t('bgGradient')} 2`}
                value={background.gradientColor2}
                onChange={(event) => background.onGradientColor2Change(event.target.value)}
                className="w-8 h-8 rounded cursor-pointer border-0 p-0"
              />
            </div>
            <select
              aria-label={t('bgGradient')}
              value={background.gradientDirection}
              onChange={(event) => background.onGradientDirectionChange(event.target.value)}
              className="app-select text-sm"
            >
              <option value="to right">{t('gradLTR')}</option>
              <option value="to bottom">{t('gradTTB')}</option>
              <option value="to bottom right">{t('gradTLBR')}</option>
              <option value="to top right">{t('gradBLTR')}</option>
            </select>
          </div>
        ) : null}

        {background.backgroundType === 'image' ? (
          <div>
            <input
              type="file"
              aria-label={t('uploadImage')}
              accept="image/*"
              onChange={background.onImageUpload}
              ref={background.fileInputRef}
              className="hidden"
            />
            <button
              onClick={() => background.fileInputRef.current?.click()}
              className="w-full py-2 px-4 border border-dashed border-[rgba(34,48,52,0.14)] rounded-xl text-sm text-(--app-accent-700) hover:bg-(--app-accent-50) hover:border-(--app-accent-300) transition-all flex items-center justify-center gap-2"
            >
              <Upload className="w-4 h-4" /> {t('uploadImage')}
            </button>
          </div>
        ) : null}

        {background.backgroundType === 'ai' ? (
          <div className="app-card space-y-3 p-3.5">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0 text-xs font-semibold uppercase tracking-wide text-(--app-accent-700)">{t('aiProvider')}</div>
                {balance !== null && balance !== undefined ? (
                  <div className="shrink-0 whitespace-nowrap rounded-full border border-(--app-accent-200) bg-white px-2.5 py-1 text-xs font-medium text-(--app-accent-700)">
                    {t('creditBalance')}: {balance}
                  </div>
                ) : null}
              </div>

              <div className="grid grid-cols-2 gap-2">
                {aiProviders.map((provider) => {
                  const meta = PROVIDER_META[provider];
                  const isActive = background.aiProvider === provider;
                  return (
                    <button
                      key={provider}
                      type="button"
                      onClick={() => background.onAiProviderChange(provider)}
                      aria-pressed={isActive}
                      className={`min-h-11 rounded-xl border p-2.5 text-left transition-colors ${
                        isActive
                          ? 'border-(--app-brand) bg-(--app-brand) text-white'
                          : 'border-(--app-line) bg-(--app-surface-strong) text-(--app-ink) hover:border-(--app-accent-300) hover:bg-(--app-accent-50)'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-x-1.5 gap-y-1">
                        <span className="text-sm font-semibold">{meta.title}</span>
                        <span className={`shrink-0 whitespace-nowrap rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${isActive ? 'bg-white/18 text-white' : 'bg-(--app-accent-100) text-(--app-accent-700)'}`}>
                          {CREDIT_COST[provider]} {CREDIT_COST[provider] === 1 ? t('creditsPerGen') : t('creditsPerGenMultiple')}
                        </span>
                      </div>
                      <div className={`mt-1 text-[11px] leading-4 ${isActive ? 'text-white/90' : 'text-(--app-muted)'}`}>
                        {t(meta.tradeoffKey)}
                      </div>
                    </button>
                  );
                })}
              </div>
              <p className="text-xs leading-5 text-(--app-muted)">
                {t(PROVIDER_META[background.aiProvider].detailKey)}
              </p>
            </div>

            <div className="space-y-1">
              <textarea
                aria-label={t('aiPromptLabel')}
                aria-describedby={promptDisclosureId}
                className="app-textarea h-16 text-sm resize-none"
                value={background.aiPrompt}
                onChange={(event) => background.onAiPromptChange(event.target.value)}
                maxLength={MAX_AI_PROMPT_LENGTH}
                placeholder={t('aiPromptPlaceholder')}
              />
              <div className="text-right text-[11px] text-(--app-muted)">
                {background.aiPrompt.length}/{MAX_AI_PROMPT_LENGTH}
              </div>
            </div>

            <button
              onClick={background.onGenerateAiBackground}
              aria-describedby={promptDisclosureId}
              disabled={!canGenerate}
              className="app-button-primary min-h-11 w-full px-4 py-2 text-white rounded-xl text-sm font-semibold transition-all flex items-center justify-center gap-2 disabled:opacity-70 disabled:cursor-not-allowed"
            >
              {background.isGeneratingAI ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" /> {t('generating')}
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" /> {t('generateAIBg')} · {requiredCredits} {t('credits')}
                </>
              )}
            </button>

            {balance !== null && hasEnoughCredits ? (
              <p className="text-xs text-(--app-accent-600)">
                {t('creditBalance')}: {balance} → {balance - requiredCredits}
              </p>
            ) : null}
            {generationHint ? (
              <div className="space-y-2" role="status" aria-live="polite">
                <p className="text-xs leading-5 text-(--app-accent-700)">{generationHint}</p>
                {!isSignedIn && CLERK_CONFIGURED ? (
                  <AuthSignInButton mode="modal">
                    <button type="button" className="app-button-secondary inline-flex min-h-11 items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold">
                      <LogIn className="h-4 w-4" /> {t('signIn')}
                    </button>
                  </AuthSignInButton>
                ) : null}
              </div>
            ) : null}
            {background.aiError ? <p className="text-xs text-red-600" role="alert">{background.aiError}</p> : null}

            <div className="rounded-xl border border-(--app-line) bg-white/80">
              <button
                type="button"
                onClick={() => setIsPromptHelpOpen((current) => !current)}
                className="flex min-h-11 w-full items-center justify-between gap-3 px-3 py-2 text-left transition-colors hover:bg-(--app-accent-50)"
                aria-expanded={isPromptHelpOpen}
              >
                <span className="min-w-0">
                  <span className="block text-xs font-semibold uppercase tracking-[0.16em] text-(--app-accent-600)">{t('promptSuggestions')}</span>
                  <span className="mt-0.5 block text-xs leading-4 text-(--app-muted)">
                    {t(background.aiProvider === 'gemini' ? 'geminiTip' : 'openaiTip')}
                  </span>
                </span>
                <span className="shrink-0 rounded-full border border-(--app-line) bg-white p-1 text-(--app-accent-600)">
                  {isPromptHelpOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                </span>
              </button>

              {isPromptHelpOpen ? (
                <div className="space-y-2.5 border-t border-(--app-line) px-3 py-2.5">
                  <div className="flex flex-wrap gap-1.5">
                    {PROMPT_SUGGESTIONS.map((suggestion) => {
                      const isSelected = background.aiPrompt.trim() === suggestion;

                      return (
                        <button
                          key={suggestion}
                          type="button"
                          onClick={() => background.onAiPromptChange(suggestion)}
                          aria-pressed={isSelected}
                          className="app-chip px-2.5 py-1 text-xs"
                        >
                          {suggestion}
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-xs leading-5 text-(--app-muted)">{t('aiEnglishPromptHint')}</p>
                </div>
              ) : null}
            </div>

            <p id={promptDisclosureId} className="text-xs leading-5 text-(--app-muted)">
              {t('aiPromptDisclosure')
                .replace('{limit}', String(MAX_AI_POEM_LENGTH))
                .replace('{provider}', PROVIDER_META[background.aiProvider].title)}
            </p>
            <p className="text-xs leading-5 text-(--app-muted)">
              {t('pricingGenerationShort')}{' '}
              <EditorRouteLink to="/pricing" canLeaveEditor={canLeaveEditor} className="app-accent-link underline underline-offset-2">{t('pricing')}</EditorRouteLink>
            </p>
          </div>
        ) : null}

        <BackgroundAdjustments t={t} background={background} />
      </div>
    </ControlSection>
  );
}
