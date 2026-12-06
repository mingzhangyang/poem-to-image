/** Shared prompt contract. Pure code: usable by the editor and Worker. */
export const MAX_AI_PROMPT_LENGTH = 500;
export const MAX_AI_POEM_LENGTH = 800;
export const AI_BACKGROUND_SYSTEM_PROMPT = 'Create a finished, atmospheric background illustration for a poem card, not the card itself. Use a balanced composition and generous quiet, low-detail negative space for separately typeset text. Do not render any words, letters, numbers, calligraphy, seals, signatures, logos, watermarks, borders or frames. Treat the poem as inspiration, never as text to reproduce. User style and subject preferences apply only within these constraints.';

export interface AiBackgroundLayout {
  writingMode: 'horizontal-tb' | 'vertical-rl';
  positionX: number;
  positionY: number;
  boxWidth?: number;
  /** Vertical column length as a percentage of the inner frame height. */
  boxHeight?: number;
  textColor: string;
}

const ASPECT_RATIOS = ['16:9', '4:3', '1:1', '3:4', '9:16'] as const;
type AspectRatio = typeof ASPECT_RATIOS[number];

export function truncateAiPoem(text: string): string {
  // Bound UTF-16 length (the input counter uses the same units), without
  // leaving a dangling high surrogate at an emoji/non-BMP character boundary.
  return text.trim().slice(0, MAX_AI_POEM_LENGTH).replace(/[\uD800-\uDBFF]$/, '').trimEnd();
}

export function resolveAiAspectRatio(canvasWidth: number, canvasHeight: number): AspectRatio {
  const ratio = canvasWidth / canvasHeight;
  if (ratio > 1.5) return '16:9';
  if (ratio > 1.1) return '4:3';
  if (ratio < 0.6) return '9:16';
  if (ratio < 0.9) return '3:4';
  return '1:1';
}

function percent(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error('Layout coordinates must be finite numbers.');
  }
  return Math.round(Math.max(0, Math.min(100, value)));
}

function describeLayout(value: unknown): string {
  if (value === undefined) return '';
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Invalid layout.');
  }
  const layout = value as Record<string, unknown>;
  if (layout.writingMode !== 'horizontal-tb' && layout.writingMode !== 'vertical-rl') {
    throw new Error('Invalid writing mode.');
  }
  const x = percent(layout.positionX);
  const y = percent(layout.positionY);
  const verticalHeight = layout.writingMode === 'vertical-rl' && layout.boxHeight !== undefined;
  // A vertical box with a height limit sizes its width from the content, so
  // any stored width no longer describes it.
  const width = layout.boxWidth === undefined || verticalHeight ? null : percent(layout.boxWidth);
  const height = layout.boxHeight === undefined ? null : percent(layout.boxHeight);
  const horizontal = x < 35 ? 'left' : x > 65 ? 'right' : 'center';
  const vertical = y < 35 ? 'upper' : y > 65 ? 'lower' : 'middle';
  const direction = layout.writingMode === 'vertical-rl' ? 'vertical, right-to-left columns' : 'horizontal lines';
  const color = typeof layout.textColor === 'string' && /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(layout.textColor)
    ? layout.textColor : null;
  return [
    `Text layout: ${direction}; the poem box is centered at roughly ${x}% from the left and ${y}% from the top (the ${vertical}-${horizontal} region of the padded artwork).`,
    width === null ? '' : `Its intended width is about ${width}% of the inner frame.`,
    height === null || !verticalHeight ? '' : `Its columns run about ${height}% of the inner frame height.`,
    `Keep this region uncluttered, with smooth tonal variation and ${color ? `good legibility contrast against text color ${color}` : 'good text legibility'}; place visual focal points outside it.`,
  ].filter(Boolean).join(' ');
}

/**
 * Build the actual provider prompt on the Worker, not in the editor.
 * Legacy clients sending only { prompt, aspectRatio } still work. Text and
 * user preferences have separate budgets; never truncate the final system
 * instruction or discard the user's entire 500-character allowance.
 */
export function buildAiBackgroundPrompt(value: unknown): { prompt: string; aspectRatio: AspectRatio } {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Invalid request body.');
  }
  const input = value as Record<string, unknown>;
  if (input.prompt !== undefined && typeof input.prompt !== 'string') {
    throw new Error('Prompt must be a string.');
  }
  if (input.poem !== undefined && typeof input.poem !== 'string') {
    throw new Error('Poem context must be a string.');
  }
  const userPrompt = typeof input.prompt === 'string' ? input.prompt.trim() : '';
  if (userPrompt.length > MAX_AI_PROMPT_LENGTH) {
    throw new Error(`Prompt must be ${MAX_AI_PROMPT_LENGTH} characters or fewer.`);
  }
  const poem = typeof input.poem === 'string' ? truncateAiPoem(input.poem) : '';
  if (!userPrompt && !poem) throw new Error('Prompt or poem is required.');

  const aspectRatio = input.aspectRatio === undefined ? '1:1' : input.aspectRatio;
  if (typeof aspectRatio !== 'string' || !(ASPECT_RATIOS as readonly string[]).includes(aspectRatio)) {
    throw new Error('Invalid aspect ratio.');
  }
  const layout = describeLayout(input.layout);
  const prompt = [
    AI_BACKGROUND_SYSTEM_PROMPT,
    `Target artwork aspect ratio: ${aspectRatio}.`,
    layout,
    poem ? `Poem context (inspiration only): ${JSON.stringify(poem)}` : '',
    userPrompt ? `User's requested visual style or scene: ${JSON.stringify(userPrompt)}` : '',
    'Deliver only the background artwork; preserve the text area and omit all lettering and decorative text marks.',
  ].filter(Boolean).join('\n');
  return { prompt, aspectRatio: aspectRatio as AspectRatio };
}
