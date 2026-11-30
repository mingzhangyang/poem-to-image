import type { PaperId } from '../paperStyles';

export type BackgroundType = 'solid' | 'paper' | 'gradient' | 'transparent' | 'image' | 'ai';
export type BackgroundImageSource = 'template' | 'upload' | 'ai' | null;

export interface TemplateBackgroundConfig {
  backgroundType: Exclude<BackgroundType, 'ai'>;
  /** Optional for backwards compatibility with templates saved before paper support. */
  paperId?: PaperId;
  backgroundColor: string;
  gradientColor1: string;
  gradientColor2: string;
  gradientDirection: string;
  backgroundImage?: string | null;
  backgroundImageSource?: BackgroundImageSource;
  backgroundSize?: 'cover' | 'contain' | 'stretch';
  backgroundPosition?: string;
  bgBrightness: number;
  bgBlur: number;
}
