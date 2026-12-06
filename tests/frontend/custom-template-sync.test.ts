import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LEGACY_TEMPLATE_KEY,
  canImportLegacyGuestTemplates,
  isWritableTemplateScope,
  hasLegacyTemplateCache,
  importLegacyGuestTemplates,
  parseCloudTemplateList,
  readTemplateCache,
  resolveTemplateScope,
  templateCacheKey,
  writeTemplateCache,
} from '../../src/customTemplateCache';
import {
  createCloudTemplate,
  TemplateLimitReachedError,
  deleteCloudTemplate,
  fetchCloudTemplates,
  renameCloudTemplate,
  type TemplateRequestOwner,
} from '../../src/customTemplateApi';
import type { StampGlyphEdit, StampStyle, UserCustomTemplate } from '../../src/types';
import { DEFAULT_POEM_STYLE, resolveAuthorPlacement } from '../../src/poemStyle';
import { executeEditorCommand } from '../../src/editorCommands';

function fixture(id: string): UserCustomTemplate {
  return {
    id, name: id, createdAt: 123,
    accentFrom: '#ffffff', accentTo: '#ffffff',
    background: {
      backgroundType: 'solid', backgroundColor: '#ffffff',
      gradientColor1: '#ffffff', gradientColor2: '#eeeeee',
      gradientDirection: 'to bottom', bgBrightness: 100, bgBlur: 0,
    },
    typography: {
      fontFamily: 'serif', fontSize: 32, textColor: '#111111',
      textAlign: 'center', writingMode: 'horizontal-tb',
      padding: 32, lineHeight: 1.8, letterSpacing: 0,
      columns: 1, columnGap: 0, textShadowEnabled: false,
      textShadowColor: '#000000', textShadowBlur: 0,
      textShadowOffsetY: 0, textShadowOffsetX: 0,
    },
    decorations: {
      showBorder: false, borderStyle: 'solid', showStamp: false,
      stamp: {
        text: 'seal', style: 'square', positionX: 50, positionY: 50,
        size: 32, rotation: 0, opacity: 1, fontFamily: 'serif',
      },
      poemPosition: { positionX: 50, positionY: 50 },
      logos: [], customTexts: [],
    },
    poemStyle: { ...DEFAULT_POEM_STYLE },
  };
}


function templateWithSealStyle(style: StampStyle, glyphEdits?: StampGlyphEdit[]): UserCustomTemplate {
  const base = fixture('seal-' + style);
  return {
    ...base,
    decorations: {
      ...base.decorations,
      showStamp: true,
      stamp: {
        ...base.decorations.stamp,
        text: '詩印',
        style,
        compositionMode: 'whole',
        ...(glyphEdits === undefined ? {} : { glyphEdits }),
      },
    },
  };
}

function storage() {
  const values = new Map<string, string>();
  return {
    values,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
  };
}

function owner(getToken: () => Promise<string | null> = async () => 'signed-token'): TemplateRequestOwner {
  return {
    getToken, signal: new AbortController().signal, isCurrent: () => true,
  };
}

test('scoped guest and account libraries never read the unscoped legacy cache', () => {
  const local = storage();
  local.setItem(LEGACY_TEMPLATE_KEY, JSON.stringify([fixture('legacy')]));
  assert.equal(resolveTemplateScope(false, false, null), null);
  assert.equal(resolveTemplateScope(true, false, null), 'guest');
  assert.equal(resolveTemplateScope(true, true, null), null);
  assert.equal(resolveTemplateScope(true, true, 'user_a'), 'account:user_a');

  assert.deepEqual(readTemplateCache('guest', local), []);
  assert.deepEqual(readTemplateCache('account:user_a', local), []);
  assert.equal(hasLegacyTemplateCache(local), true);

  const migrated = importLegacyGuestTemplates(local);
  assert.equal(migrated[0].id, 'legacy');
  assert.equal(readTemplateCache('guest', local).length, 1);
  assert.deepEqual(readTemplateCache('account:user_a', local), []);
  assert.equal(hasLegacyTemplateCache(local), false);
  assert.ok(local.getItem(LEGACY_TEMPLATE_KEY), 'legacy backup is not erased');
});

test('independent accounts keep isolated caches with stable keys', () => {
  const local = storage();
  writeTemplateCache('account:user_a', [fixture('a')], local);
  writeTemplateCache('account:user_b', [fixture('b')], local);
  writeTemplateCache('guest', [fixture('anonymous')], local);
  assert.notEqual(templateCacheKey('account:user_a'), templateCacheKey('account:user_b'));
  assert.deepEqual(readTemplateCache('account:user_a', local).map((item) => item.id), ['a']);
  assert.deepEqual(readTemplateCache('account:user_b', local).map((item) => item.id), ['b']);
  assert.deepEqual(readTemplateCache('guest', local).map((item) => item.id), ['anonymous']);
});

test('numeric section weights survive cloud save/reload and scoped guest cache', async () => {
  const base = fixture('weighted');
  const weighted: UserCustomTemplate = {
    ...base,
    typography: { ...base.typography, fontWeight: 500 },
    poemStyle: {
      ...DEFAULT_POEM_STYLE,
      titleFontWeight: 700,
      bodyFontWeight: 500,
      authorFontWeight: 400,
      sourceFontWeight: 'inherit',
    },
  };
  const local = storage();
  writeTemplateCache('guest', [weighted], local);
  assert.deepEqual(readTemplateCache('guest', local)[0].poemStyle, weighted.poemStyle);

  const cloud: UserCustomTemplate[] = [fixture('previously-saved')];
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async (_input, init) => {
      if (init?.method === 'POST') {
        const payload = JSON.parse(String(init.body)) as Omit<UserCustomTemplate, 'id' | 'createdAt'>;
        const saved = { ...payload, id: 'cloud-weighted', createdAt: 456 };
        cloud.push(saved);
        return Response.json(saved, { status: 201 });
      }
      if (init?.method === 'GET') return Response.json({ templates: cloud });
      throw new Error('Unexpected template request');
    };

    const saved = await createCloudTemplate({
      name: weighted.name,
      accentFrom: weighted.accentFrom,
      accentTo: weighted.accentTo,
      background: weighted.background,
      typography: weighted.typography,
      decorations: weighted.decorations,
      poemStyle: weighted.poemStyle,
    }, owner());
    assert.deepEqual(saved.poemStyle, weighted.poemStyle, 'POST response retains numeric weights');
    assert.equal(saved.typography.fontWeight, 500);

    const loaded = await fetchCloudTemplates(owner());
    assert.deepEqual(loaded.map((template) => template.id), ['previously-saved', 'cloud-weighted']);
    assert.deepEqual(loaded[1].poemStyle, weighted.poemStyle, 'GET keeps the whole template list readable');
    writeTemplateCache('account:user_a', loaded, local);
    assert.deepEqual(readTemplateCache('account:user_a', local)[1].poemStyle, weighted.poemStyle);
  } finally {
    globalThis.fetch = originalFetch;
  }

  // Accept omitted legacy keys, but not malformed or unsupported overrides.
  const legacyStyle = { ...weighted.poemStyle };
  delete legacyStyle.titleFontWeight;
  assert.equal(parseCloudTemplateList({ templates: [{ ...weighted, poemStyle: legacyStyle }] })[0].poemStyle.titleFontWeight, 'inherit');
  for (const key of ['titleFontWeight', 'bodyFontWeight', 'authorFontWeight', 'sourceFontWeight'] as const) {
    for (const invalid of [600, 0, '700', null, Number.NaN]) {
      assert.throws(
        () => parseCloudTemplateList({ templates: [{ ...weighted, poemStyle: { ...weighted.poemStyle, [key]: invalid } }] }),
        /INVALID_TEMPLATE_LIST/,
        `${key} must reject ${String(invalid)}`,
      );
    }
  }
});

test('malformed scoped or cloud data is rejected instead of silently treated as an empty list', () => {
  const local = storage();
  local.setItem(templateCacheKey('guest'), '{not-json');
  assert.throws(() => readTemplateCache('guest', local), /INVALID_SCOPED_TEMPLATE_CACHE/);
  assert.throws(() => parseCloudTemplateList({ error: 'not authorized' }), /INVALID_TEMPLATE_RESPONSE/);
  assert.throws(() => parseCloudTemplateList({ templates: null }), /INVALID_TEMPLATE_LIST/);
  assert.deepEqual(parseCloudTemplateList({ templates: [] }), []);
});

test('non-2xx fetch keeps previously cached data untouched', async () => {
  const local = storage();
  writeTemplateCache('account:user_a', [fixture('preserved')], local);
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async () => new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
    await assert.rejects(fetchCloudTemplates(owner()), /TEMPLATE_HTTP_401/);
    assert.equal(readTemplateCache('account:user_a', local)[0].id, 'preserved');

    globalThis.fetch = async () => new Response(JSON.stringify({ error: 'Server unavailable' }), { status: 503 });
    await assert.rejects(fetchCloudTemplates(owner()), /TEMPLATE_HTTP_503/);
    assert.equal(readTemplateCache('account:user_a', local)[0].id, 'preserved');
  } finally {
    globalThis.fetch = original;
  }
});

test('200 with a missing templates property is not a successful empty account', async () => {
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async () => Response.json({ status: 'ok' });
    await assert.rejects(fetchCloudTemplates(owner()), /INVALID_TEMPLATE_RESPONSE/);
    globalThis.fetch = async () => Response.json({ templates: [] });
    assert.deepEqual(await fetchCloudTemplates(owner()), []);
  } finally {
    globalThis.fetch = original;
  }
});

test('a pending token from a prior account may not dispatch an old request with the new token', async () => {
  let resume!: (token: string) => void;
  const pending = new Promise<string>((resolve) => { resume = resolve; });
  let current = true;
  let fetched = false;
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async () => {
      fetched = true;
      return Response.json({ templates: [] });
    };
    const pendingRead = fetchCloudTemplates({
      getToken: async () => pending,
      signal: new AbortController().signal,
      isCurrent: () => current,
    });
    current = false;
    resume('new-account-token');
    await assert.rejects(pendingRead, /STALE_TEMPLATE_SCOPE/);
    assert.equal(fetched, false, 'no request sent after account switch');
  } finally {
    globalThis.fetch = original;
  }
});

test('create, rename, and delete use the authenticated scoped API', async () => {
  const received: Array<{ path: string; method: string; auth: string | null }> = [];
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async (input, init) => {
      received.push({
        path: String(input),
        method: init?.method ?? '',
        auth: new Headers(init?.headers).get('Authorization'),
      });
      if (init?.method === 'POST') return Response.json(fixture('saved-remote'), { status: 201 });
      return new Response(null, { status: 204 });
    };
    assert.equal((await createCloudTemplate(fixture('new'), owner())).id, 'saved-remote');
    await renameCloudTemplate('id with space', 'new name', owner());
    await deleteCloudTemplate('id with space', owner());
    assert.deepEqual(received.map((item) => item.method), ['POST', 'PATCH', 'DELETE']);
    assert.ok(received[1].path.includes('id%20with%20space'));
    assert.ok(received.every((item) => item.auth === 'Bearer signed-token'));
  } finally {
    globalThis.fetch = original;
  }
});

test('nested template structures are validated before replacing a good cache', async () => {
  const valid = fixture('valid');
  const cases: unknown[] = [
    { ...valid, background: {} },
    { ...valid, typography: { ...valid.typography, textShadowEnabled: 'false' } },
    { ...valid, decorations: { ...valid.decorations, customTexts: undefined } },
    { ...valid, decorations: { ...valid.decorations, logos: {} } },
    { ...valid, decorations: { ...valid.decorations, customTexts: [{ id: 'broken' }] } },
    { ...valid, decorations: { ...valid.decorations, logos: [{ id: 'broken' }] } },
    { ...valid, decorations: { ...valid.decorations, signatures: [null] } },
    { ...valid, decorations: { ...valid.decorations, stamp: null } },
    { ...valid, decorations: { ...valid.decorations, poemPosition: {} } },
    { ...valid, poemStyle: { bodyAlign: [] } },
    { ...valid, decorations: { ...valid.decorations, borderStyle: 'invalid' } },
    { ...valid, poemStyle: { sourcePlacement: 'somewhere' } },
  ];
  for (const malformed of cases) {
    assert.throws(() => parseCloudTemplateList({ templates: [malformed] }), /INVALID_TEMPLATE_LIST/);
  }
  const local = storage();
  writeTemplateCache('account:user_a', [valid], local);
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async () => Response.json({ templates: [cases[2]] });
    await assert.rejects(fetchCloudTemplates(owner()), /INVALID_TEMPLATE_LIST/);
    assert.deepEqual(readTemplateCache('account:user_a', local), [valid]);
  } finally {
    globalThis.fetch = original;
  }
});

test('stamp texture fields preserve legacy templates and reject malformed persisted values', () => {
  const base = fixture('texture-validation');
  const withStamp = (fields: Record<string, unknown>) => ({
    ...base,
    decorations: {
      ...base.decorations,
      stamp: { ...base.decorations.stamp, ...fields },
    },
  });

  for (const valid of [
    withStamp({}),
    withStamp({ textureStyle: 'classic' }),
    withStamp({ textureStyle: 'natural', textureSeed: 0 }),
    withStamp({ textureStyle: 'natural', textureSeed: 0xffffffff }),
  ]) {
    assert.equal(parseCloudTemplateList({ templates: [valid] }).length, 1);
  }

  for (const malformed of [
    withStamp({ textureStyle: 'bogus' }),
    withStamp({ textureStyle: null }),
    withStamp({ textureStyle: 1 }),
    withStamp({ textureSeed: -1 }),
    withStamp({ textureSeed: 1.5 }),
    withStamp({ textureSeed: 0x100000000 }),
    withStamp({ textureSeed: '42' }),
    withStamp({ textureSeed: null }),
    withStamp({ textureSeed: Number.NaN }),
    withStamp({ textureSeed: Infinity }),
  ]) {
    assert.throws(() => parseCloudTemplateList({ templates: [malformed] }), /INVALID_TEMPLATE_LIST/);
  }
});


test('all six seal styles round-trip edited glyphs through cloud save, reload and guest cache', async () => {
  const styles: StampStyle[] = ['square', 'round', 'brush', 'rect-vertical', 'rect-horizontal', 'oval'];
  const edits: StampGlyphEdit[] = [{
    index: 0, character: '詩', offsetX: 8, offsetY: -4,
    widthPct: 115, heightPct: 90, locked: true,
  }];
  const server: UserCustomTemplate[] = [fixture('pre-existing')];
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async (_input, init) => {
      if (init?.method === 'POST') {
        const payload = JSON.parse(String(init.body)) as Omit<UserCustomTemplate, 'id' | 'createdAt'>;
        const saved: UserCustomTemplate = {
          ...payload,
          id: 'cloud-' + payload.decorations.stamp.style,
          createdAt: 456,
        };
        server.push(saved);
        return Response.json(saved, { status: 201 });
      }
      if (init?.method === 'GET') return Response.json({ templates: server });
      throw new Error('Unexpected template request');
    };

    for (const style of styles) {
      const draft = templateWithSealStyle(style, edits);
      const payload: Omit<UserCustomTemplate, 'id' | 'createdAt'> = {
        name: draft.name,
        accentFrom: draft.accentFrom,
        accentTo: draft.accentTo,
        background: draft.background,
        typography: draft.typography,
        decorations: draft.decorations,
        poemStyle: draft.poemStyle,
      };
      const saved = await createCloudTemplate(payload, owner());
      assert.equal(saved.id, 'cloud-' + style, 'POST response must parse successfully');
      assert.equal(saved.decorations.stamp.style, style);
      assert.deepEqual(saved.decorations.stamp.glyphEdits, edits);
    }

    const loaded = await fetchCloudTemplates(owner());
    assert.deepEqual(loaded.map((item) => item.id), server.map((item) => item.id),
      'one edited seal must not invalidate the full cloud template list');
    assert.deepEqual(loaded.slice(1).map((item) => item.decorations.stamp.glyphEdits),
      styles.map(() => edits));

    const local = storage();
    writeTemplateCache('guest', loaded, local);
    assert.deepEqual(readTemplateCache('guest', local), loaded);
  } finally {
    globalThis.fetch = original;
  }
});

test('custom seal templates preserve legacy fields and reject malformed glyph edits', () => {
  const styles: StampStyle[] = ['square', 'round', 'brush', 'rect-vertical', 'rect-horizontal', 'oval'];
  for (const style of styles) {
    const old = templateWithSealStyle(style);
    assert.equal(parseCloudTemplateList({ templates: [old] })[0].decorations.stamp.style, style);
    assert.deepEqual(parseCloudTemplateList({ templates: [templateWithSealStyle(style, [])] })[0]
      .decorations.stamp.glyphEdits, []);
  }

  const valid: StampGlyphEdit = {
    index: 0, character: '詩', offsetX: 0, offsetY: 0,
    widthPct: 100, heightPct: 100, locked: false,
  };
  const invalid: unknown[] = [
    null,
    {},
    'broken',
    [{ ...valid, index: 8 }],
    [{ ...valid, offsetX: 21 }],
    [{ ...valid, widthPct: Number.POSITIVE_INFINITY }],
    [{ ...valid, locked: 'true' }],
    [valid, { ...valid }],
    Array.from({ length: 9 }, (_, index) => ({ ...valid, index })),
  ];
  for (const glyphEdits of invalid) {
    const base = templateWithSealStyle('oval');
    const malformed = {
      ...base,
      decorations: {
        ...base.decorations,
        stamp: { ...base.decorations.stamp, glyphEdits },
      },
    };
    assert.throws(() => parseCloudTemplateList({ templates: [fixture('good'), malformed] }),
      /INVALID_TEMPLATE_LIST/);
  }
});

test('genuinely optional fields in old templates are normalized safely', () => {
  const valid = fixture('legacy');
  const legacy = {
    ...valid, poemStyle: undefined,
    decorations: { ...valid.decorations, logos: undefined },
  };
  const parsed = parseCloudTemplateList({ templates: [legacy] });
  assert.equal(parsed[0].poemStyle.bodyAlign, 'center');
  assert.deepEqual(parsed[0].decorations.customTexts, []);
  assert.deepEqual(parsed[0].decorations.logos, []);
});

test('guest legacy import waits for durable cache after a failed local edit', () => {
  const local = storage();
  local.setItem(LEGACY_TEMPLATE_KEY, JSON.stringify([fixture('legacy')]));
  const current = fixture('unsaved');
  const quotaStorage = {
    getItem: local.getItem,
    setItem(key: string, value: string) {
      if (key === templateCacheKey('guest')) throw new Error('QuotaExceededError');
      local.setItem(key, value);
    },
  };
  assert.throws(() => writeTemplateCache('guest', [current], quotaStorage), /QuotaExceededError/);
  const dirtyView = { scope: 'guest' as const, cacheCorrupt: false, guestCacheDirty: true };
  assert.equal(canImportLegacyGuestTemplates(dirtyView), false);
  assert.equal(canImportLegacyGuestTemplates({ ...dirtyView, cacheCorrupt: true }), false);
  assert.equal(canImportLegacyGuestTemplates({ ...dirtyView, scope: 'account:a' }), false);
  assert.deepEqual(readTemplateCache('guest', local), [], 'disk is still older than the in-memory edit');

  // Retry sync writes the in-memory snapshot before older templates can merge.
  writeTemplateCache('guest', [current], local);
  assert.equal(canImportLegacyGuestTemplates({ ...dirtyView, guestCacheDirty: false }), true);
  const merged = importLegacyGuestTemplates(local);
  assert.deepEqual(merged.map((template) => template.id), ['unsaved', 'legacy']);
  assert.deepEqual(readTemplateCache('guest', local).map((template) => template.id), ['unsaved', 'legacy']);
  assert.ok(local.getItem(LEGACY_TEMPLATE_KEY), 'legacy backup is preserved');
});

test('template saves are disabled until the current auth scope has hydrated', () => {
  assert.equal(isWritableTemplateScope(null, null, false), false, 'auth not loaded');
  assert.equal(isWritableTemplateScope('account:a', null, false), false, 'identity not hydrated');
  assert.equal(isWritableTemplateScope('account:a', 'account:b', false), false, 'old account view');
  assert.equal(isWritableTemplateScope('guest', 'guest', true), false, 'corrupt guest cache');
  assert.equal(isWritableTemplateScope('guest', 'guest', false), true, 'ready guest library');
  assert.equal(isWritableTemplateScope('account:a', 'account:a', true), true, 'cloud writes can proceed despite corrupt local warm cache');
});


test('custom templates round-trip auto author placement and body scale while accepting old styles', () => {
  const modern = fixture('auto');
  modern.poemStyle = { ...DEFAULT_POEM_STYLE, bodyScale: 1.3, authorPlacement: 'auto' };
  const parsed = parseCloudTemplateList({ templates: [modern] });
  assert.equal(parsed[0].poemStyle.authorPlacement, 'auto');
  assert.equal(parsed[0].poemStyle.bodyScale, 1.3);
  const local = storage();
  writeTemplateCache('guest', parsed, local);
  const restored = readTemplateCache('guest', local);
  assert.equal(restored[0].poemStyle.authorPlacement, 'auto');
  assert.equal(restored[0].poemStyle.bodyScale, 1.3);

  const legacy = fixture('legacy-explicit');
  delete (legacy.poemStyle as Partial<typeof legacy.poemStyle>).bodyScale;
  legacy.poemStyle.authorPlacement = 'before-body';
  const loaded = parseCloudTemplateList({ templates: [legacy] });
  assert.equal(loaded[0].poemStyle.authorPlacement, 'before-body');
  assert.equal(loaded[0].poemStyle.bodyScale, 1);

  const invalidPlacement = fixture('bad-placement');
  (invalidPlacement.poemStyle as unknown as Record<string, unknown>).authorPlacement = 'top';
  assert.throws(() => parseCloudTemplateList({ templates: [invalidPlacement] }), /INVALID_TEMPLATE_LIST/);

  const invalidScale = fixture('bad-body-scale');
  (invalidScale.poemStyle as unknown as Record<string, unknown>).bodyScale = Number.POSITIVE_INFINITY;
  assert.throws(() => parseCloudTemplateList({ templates: [invalidScale] }), /INVALID_TEMPLATE_LIST/);
});


test('legacy custom templates preserve the historical author column on parse and apply', () => {
  const withoutStyle = { ...fixture('no-style'), poemStyle: undefined };
  const withoutPlacement = fixture('no-placement');
  delete (withoutPlacement.poemStyle as Partial<typeof withoutPlacement.poemStyle>).authorPlacement;
  const modern = fixture('new-auto');
  modern.poemStyle.authorPlacement = 'auto';

  const templates = parseCloudTemplateList({ templates: [
    withoutStyle, withoutPlacement, modern,
  ] });
  const applied: string[] = [];
  for (const template of templates) {
    executeEditorCommand({ type: 'template', template }, {
      setPoem: () => {},
      setPoemStyle: (style) => applied.push(resolveAuthorPlacement(style.authorPlacement, 'vertical-rl')),
      setCanvasWidth: () => {}, setCanvasHeight: () => {}, setPresetSize: () => {},
      applyBackground: () => {}, applyTypography: () => {}, applyDecorations: () => {},
    });
  }
  assert.deepEqual(applied, ['before-body', 'before-body', 'after-body']);
  assert.deepEqual(templates.map(t => t.poemStyle.authorPlacement), ['before-body', 'before-body', 'auto']);
});

test('quota rejection is definitive rather than an ambiguous template write', async () => {
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => Response.json({ error: 'Template limit reached.', code: 'TEMPLATE_LIMIT_REACHED' }, { status: 400 });
    await assert.rejects(createCloudTemplate(fixture('limit'), {
      getToken: async () => 'token', signal: new AbortController().signal, isCurrent: () => true,
    }), TemplateLimitReachedError);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('template cache keeps the vertical poem box height and rejects a malformed one', () => {
  const valid = fixture('box-height');
  const withHeight = { ...valid, decorations: { ...valid.decorations, poemPosition: { ...valid.decorations.poemPosition, boxHeight: 70 } } };
  const local = storage();
  writeTemplateCache('account:user_a', [withHeight], local);
  assert.equal(readTemplateCache('account:user_a', local)[0].decorations.poemPosition.boxHeight, 70);
  assert.equal(parseCloudTemplateList({ templates: [withHeight] })[0].decorations.poemPosition.boxHeight, 70);
  const malformed = { ...valid, decorations: { ...valid.decorations, poemPosition: { positionX: 50, positionY: 50, boxHeight: '70' } } };
  assert.throws(() => parseCloudTemplateList({ templates: [malformed] }), /INVALID_TEMPLATE_LIST/);
});
