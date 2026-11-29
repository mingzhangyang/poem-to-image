import type { Page } from '@playwright/test';
import { resolveTemplateForLanguage } from '../../../src/templates';

/** Seed a real saved scene, not the removed active-template selection marker. */
export async function seedGracefulDraft(page: Page, language: 'en' | 'zh-CN') {
  const template = resolveTemplateForLanguage('graceful-whitespace', language);
  if (!template) throw new Error('Missing Graceful Whitespace fixture');
  const scene = {
    poem: { title: 'A poem', author: 'A poet', body: 'A line of poetry', sourceNote: '' },
    canvasWidth: 1000,
    canvasHeight: 1400,
    presetSize: 'custom',
    background: template.background,
    typography: template.typography,
    decorations: { ...template.decorations, signatures: template.decorations.signatures ?? [] },
    poemStyle: template.poemStyle,
  };
  await page.addInitScript((draft) => {
    if (sessionStorage.getItem('graceful-draft-seeded')) return;
    sessionStorage.setItem('graceful-draft-seeded', 'true');
    localStorage.setItem('inkpoem.editor-state.v1', JSON.stringify(draft));
  }, scene);
}
