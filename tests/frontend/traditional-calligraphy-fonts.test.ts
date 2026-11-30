import assert from 'node:assert/strict';
import test from 'node:test';
import { stat } from 'node:fs/promises';
import { ensureFontReady } from '../../src/fontLoader';
import { BAKUDAI_FONT, MASA_FONT, getAllFontOptions, getRecommendedFontOptions } from '../../src/fontOptions';

test('calligraphy faces are registered, recommended for Chinese, and loaded only on demand', async () => {
  for (const font of [MASA_FONT, BAKUDAI_FONT]) {
    assert.ok(getAllFontOptions().some(option => option.value === font));
    for (const lang of ['zh-CN', 'zh-TW'] as const) assert.ok(getRecommendedFontOptions(lang).some(option => option.value === font));
  }
  for (const path of ['MasaFont-2.1.woff2', 'Bakudai-1.46.woff2']) {
    assert.ok((await stat('public/fonts/traditional-calligraphy/' + path)).size > 1000);
  }
  const globals = globalThis as Record<string, unknown>;
  const oldDocument = globals.document;
  const oldFontFace = globals.FontFace;
  let created = 0;
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  globals.FontFace = class {
    constructor() { created++; }
    async load() { await gate; return this; }
  };
  const added: unknown[] = [];
  globals.document = Object.assign(new EventTarget(), { fonts: {
    add(face: unknown) { added.push(face); },
    load: async () => [], ready: Promise.resolve(),
  } });
  try {
    await ensureFontReady('serif', '山');
    assert.equal(created, 0);
    const pending = Promise.all([ensureFontReady(MASA_FONT, '山'), ensureFontReady(MASA_FONT, '水')]);
    assert.equal(created, 1);
    assert.equal(added.length, 0);
    release();
    await pending;
    assert.equal(added.length, 1);
  } finally {
    if (oldDocument === undefined) delete globals.document; else globals.document = oldDocument;
    if (oldFontFace === undefined) delete globals.FontFace; else globals.FontFace = oldFontFace;
  }
});

test('a failed font load is reported and can be retried', async () => {
  const globals = globalThis as Record<string, unknown>;
  const oldDocument = globals.document;
  const oldFontFace = globals.FontFace;
  let attempts = 0;
  globals.FontFace = class {
    async load() { if (++attempts === 1) throw new Error('offline'); return this; }
  };
  globals.document = Object.assign(new EventTarget(), { fonts: {
    add() {}, load: async () => [], ready: Promise.resolve(),
  } });
  try {
    await assert.rejects(ensureFontReady(BAKUDAI_FONT, '齧'), /offline/);
    await ensureFontReady(BAKUDAI_FONT, '齧');
    assert.equal(attempts, 2);
  } finally {
    if (oldDocument === undefined) delete globals.document; else globals.document = oldDocument;
    if (oldFontFace === undefined) delete globals.FontFace; else globals.FontFace = oldFontFace;
  }
});
