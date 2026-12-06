import assert from 'node:assert/strict';
import test, { afterEach, before, after } from 'node:test';

// renderCanvasExport orchestrates the whole export: background -> border -> poem ->
// decorations, all onto a 2D canvas it creates itself. There is no jsdom/canvas here,
// so we install a recording 2D context that logs every draw op. The tests then assert
// structural invariants of that op stream (draw order, scale, balanced save/restore,
// feature gating) rather than pixels — robust to tweaks, but catches real regressions.

interface Op {
  op: string;
  args: unknown[];
}

class RecordingContext {
  trace: Op[] = [];
  font = '10px sans-serif';

  private record(op: string, ...args: unknown[]) {
    this.trace.push({ op, args });
  }

  // Transform / state
  save() { this.record('save'); }
  restore() { this.record('restore'); }
  scale(x: number, y: number) { this.record('scale', x, y); }
  translate(x: number, y: number) { this.record('translate', x, y); }
  rotate(a: number) { this.record('rotate', a); }
  transform(...m: number[]) { this.record('transform', ...m); }

  // Paths
  beginPath() { this.record('beginPath'); }
  closePath() { this.record('closePath'); }
  moveTo(x: number, y: number) { this.record('moveTo', x, y); }
  lineTo(x: number, y: number) { this.record('lineTo', x, y); }
  quadraticCurveTo(...a: number[]) { this.record('quadraticCurveTo', ...a); }
  arc(...a: number[]) { this.record('arc', ...a); }
  roundRect(...a: unknown[]) { this.record('roundRect', ...a); }
  rect(...a: number[]) { this.record('rect', ...a); }
  clip() { this.record('clip'); }
  fill(..._a: unknown[]) { this.record('fill'); }
  stroke(..._a: unknown[]) { this.record('stroke'); }
  setLineDash(d: number[]) { this.record('setLineDash', d); }

  // Rects / text / images
  fillRect(...a: number[]) { this.record('fillRect', ...a); }
  strokeRect(...a: number[]) { this.record('strokeRect', ...a); }
  clearRect(...a: number[]) { this.record('clearRect', ...a); }
  fillText(text: string, x: number, y: number) { this.record('fillText', text, x, y, this.font); }
  drawImage(...a: unknown[]) { this.record('drawImage', ...a); }

  createPattern(image: unknown, repetition: string) {
    this.record('createPattern', repetition);
    return { image, repetition };
  }

  createLinearGradient(...a: number[]) {
    this.record('createLinearGradient', ...a);
    return { addColorStop: () => {} };
  }

  measureText(text: string) {
    const match = /(\d+(?:\.\d+)?)px/.exec(this.font);
    const size = match ? Number(match[1]) : 10;
    const width = size * 0.6 * Array.from(text || ' ').length;
    return {
      width,
      actualBoundingBoxLeft: 0,
      actualBoundingBoxRight: width,
      actualBoundingBoxAscent: size * 0.8,
      actualBoundingBoxDescent: size * 0.2,
    };
  }
}

const createdContexts: RecordingContext[] = [];
const requestedImages: string[] = [];
const loadedFontTexts: string[] = [];

class FakeCanvas {
  width = 0;
  height = 0;
  getContext(type: string) {
    if (type !== '2d') return null;
    const ctx = new RecordingContext();
    createdContexts.push(ctx);
    return ctx;
  }
}

// loadImage() constructs `new Image()`, wires onload/onerror, then assigns src.
// This stub resolves the load on the next microtask with a square natural size.
class FakeImage {
  decoding = '';
  naturalWidth = 400;
  naturalHeight = 400;
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  set src(value: string) {
    if (value.startsWith('/template-backgrounds/postcard-premium-')) {
      this.naturalWidth = 960;
      this.naturalHeight = 1200;
    }
    if (value === 'data:image/png;base64,wide-logo') {
      this.naturalWidth = 800;
      this.naturalHeight = 200;
    }
    requestedImages.push(value);
    queueMicrotask(() => this.onload?.());
  }
}

const originals: Record<string, unknown> = {};

before(() => {
  const g = globalThis as Record<string, unknown>;
  originals.document = g.document;
  originals.Path2D = g.Path2D;
  originals.Image = g.Image;
  g.document = {
    createElement: (tag: string) => {
      if (tag === 'canvas') return new FakeCanvas();
      throw new Error(`unexpected createElement(${tag})`);
    },
    fonts: {
      ready: Promise.resolve(),
      load(_face: string, text: string) {
        loadedFontTexts.push(text);
        return Promise.resolve([]);
      },
    },
  };
  g.Path2D = class { constructor(public path?: string) {} };
  g.Image = FakeImage;
});

after(() => {
  const g = globalThis as Record<string, unknown>;
  g.document = originals.document;
  g.Path2D = originals.Path2D;
  g.Image = originals.Image;
});

afterEach(() => {
  createdContexts.length = 0;
  requestedImages.length = 0;
  loadedFontTexts.length = 0;
});

// Imported after the DOM stubs are declared; the module itself is side-effect free,
// but keeping the import here documents the dependency on the stubbed globals at call time.
const { renderCanvasExport } = await import('../../src/export/renderCanvasExport');
const { DEFAULT_POEM_STYLE } = await import('../../src/poemStyle');
type Scene = Parameters<typeof renderCanvasExport>[0];

function makeScene(overrides: Partial<Scene> = {}): Scene {
  return {
    canvasWidth: 600,
    canvasHeight: 800,
    exportScale: 2,
    background: {
      backgroundType: 'solid',
      backgroundColor: '#ffffff',
      gradientColor1: '#000000',
      gradientColor2: '#ffffff',
      gradientDirection: 'to bottom',
      backgroundImage: null,
      backgroundSize: 'cover',
      bgBrightness: 100,
      bgBlur: 0,
    },
    typography: {
      poem: { title: '', author: '', body: 'GOLDEN', sourceNote: '' },
      // Zero letter-spacing keeps each line a single fillText call so we can match text.
      poemStyle: { ...DEFAULT_POEM_STYLE, bodyLetterSpacing: 0, titleLetterSpacing: 0, authorLetterSpacing: 0, sourceLetterSpacing: 0 },
      fontFamily: 'sans-serif',
      fontSize: 24,
      textColor: '#000000',
      textAlign: 'left',
      writingMode: 'horizontal-tb',
      padding: 40,
      lineHeight: 1.6,
      letterSpacing: 0,
      columns: 1,
      columnGap: 0,
      textShadowEnabled: false,
      textShadowColor: '#000000',
      textShadowBlur: 0,
      textShadowOffsetY: 0,
      textShadowOffsetX: 0,
      poemPosition: { positionX: 50, positionY: 50 },
    },
    decorations: {
      showBorder: false,
      borderStyle: 'solid',
      borderColor: '#000000',
      borderWidth: 4,
      showStamp: false,
      stamp: {} as never,
      customTexts: [],
      logos: [],
      signatures: [],
    },
    ...overrides,
  } as Scene;
}

function mainTrace(): Op[] {
  assert.ok(createdContexts.length > 0, 'expected the export to create a canvas context');
  return createdContexts[0].trace;
}

function fillTextString(trace: Op[]): string {
  return trace.filter((o) => o.op === 'fillText').map((o) => String(o.args[0])).join('');
}

function assertBalancedSaveRestore(trace: Op[]) {
  let depth = 0;
  for (const { op } of trace) {
    if (op === 'save') depth += 1;
    if (op === 'restore') {
      depth -= 1;
      assert.ok(depth >= 0, 'restore without matching save');
    }
  }
  assert.equal(depth, 0, 'every save must be matched by a restore');
}

test('applies the export scale exactly once', async () => {
  await renderCanvasExport(makeScene());
  const scales = mainTrace().filter((o) => o.op === 'scale');
  assert.equal(scales.length, 1);
  assert.deepEqual(scales[0].args, [2, 2]);
});

test('draws the background before any poem text', async () => {
  await renderCanvasExport(makeScene());
  const trace = mainTrace();
  const firstFillRect = trace.findIndex((o) => o.op === 'fillRect');
  const firstFillText = trace.findIndex((o) => o.op === 'fillText');
  assert.ok(firstFillRect >= 0, 'solid background should fillRect');
  assert.ok(firstFillText >= 0, 'poem should fillText');
  assert.ok(firstFillRect < firstFillText, 'background must be painted before text');
});

test('keeps save/restore balanced across the whole render', async () => {
  await renderCanvasExport(makeScene({
    decorations: {
      showBorder: true,
      borderStyle: 'solid',
      borderColor: '#000',
      borderWidth: 6,
      showStamp: false,
      stamp: {} as never,
      customTexts: [
        { id: 'ct1', text: 'AAA', fontSize: 18, color: '#000', writingMode: 'horizontal-tb', rotation: 0, positionX: 50, positionY: 50, zIndex: 0 } as never,
      ],
      logos: [],
      signatures: [],
    },
  }));
  assertBalancedSaveRestore(mainTrace());
});

test('renders the poem body text', async () => {
  await renderCanvasExport(makeScene());
  assert.ok(fillTextString(mainTrace()).includes('GOLDEN'));
});

test('skipPoem omits poem text', async () => {
  await renderCanvasExport(makeScene(), { skipPoem: true });
  assert.ok(!fillTextString(mainTrace()).includes('GOLDEN'));
});

test('border strokeRect appears only when showBorder is true', async () => {
  await renderCanvasExport(makeScene());
  assert.equal(mainTrace().some((o) => o.op === 'strokeRect'), false);

  createdContexts.length = 0;
  await renderCanvasExport(makeScene({
    decorations: {
      showBorder: true,
      borderStyle: 'solid',
      borderColor: '#000',
      borderWidth: 6,
      showStamp: false,
      stamp: {} as never,
      customTexts: [],
      logos: [],
      signatures: [],
    },
  }));
  assert.equal(mainTrace().some((o) => o.op === 'strokeRect'), true);
});

test('empty stamp preloads and draws the same fallback glyph', async () => {
  const base = makeScene();
  await renderCanvasExport(makeScene({
    decorations: {
      ...base.decorations,
      showStamp: true,
      stamp: {
        text: '',
        style: 'square',
        colorScheme: 'outline',
        size: 80,
        positionX: 50,
        positionY: 50,
        rotation: 0,
        opacity: 1,
        fontFamily: 'serif',
        weathering: 0,
      },
    },
  }));

  assert.ok(loadedFontTexts.includes('印'), 'export preloads the fallback seal glyph');
  assert.ok(!loadedFontTexts.includes('诗'), 'export must not preload an unrelated fallback glyph');
  assert.ok(createdContexts.length >= 2, 'stamp should be rendered on an offscreen canvas');
  const renderedStampGlyphs = createdContexts.slice(1).flatMap((context) =>
    context.trace.filter((op) => op.op === 'fillText').map((op) => op.args[0]),
  );
  assert.ok(renderedStampGlyphs.includes('印'), 'the stamp actually draws the preloaded glyph');
});

test('export waits for extended Han seal glyphs before rasterizing any ink', async () => {
  const base = makeScene();
  const documentFonts = (globalThis as { document: { fonts: { load: (face: string, text: string) => Promise<unknown[]> } } }).document.fonts;
  const originalLoad = documentFonts.load;
  let releaseSealFont: (() => void) | null = null;
  documentFonts.load = (_face: string, text: string) => {
    loadedFontTexts.push(text);
    if (text === '𠮷印') {
      return new Promise<unknown[]>((resolve) => {
        releaseSealFont = () => resolve([]);
      });
    }
    return Promise.resolve([]);
  };
  try {
    const exportPromise = renderCanvasExport(makeScene({
      decorations: {
        ...base.decorations,
        showStamp: true,
        stamp: {
          text: '𠮷印', style: 'square', colorScheme: 'filled', inkColor: '#c82829',
          size: 80, positionX: 50, positionY: 50, rotation: 12,
          opacity: 0.75, fontFamily: 'serif', weathering: 0,
        },
      },
    }));
    for (let attempt = 0; attempt < 8 && !releaseSealFont; attempt += 1) {
      await Promise.resolve();
    }
    assert.ok(releaseSealFont, 'stamp glyph load must have been requested');
    assert.equal(createdContexts.length, 1, 'no stamp bitmap can be created while its font is pending');
    (releaseSealFont as () => void)();
    await exportPromise;
    assert.ok(loadedFontTexts.includes('𠮷印'));
    const glyphs = createdContexts.slice(1).flatMap((context) =>
      context.trace.filter((op) => op.op === 'fillText').map((op) => op.args[0]),
    );
    assert.deepEqual(glyphs, ['𠮷', '印']);
  } finally {
    documentFonts.load = originalLoad;
  }
});


test('full 3x Canvas export uses natural Bai Wen ink carving with bounded organic texture', async () => {
  const base = makeScene();
  await renderCanvasExport({
    ...base,
    exportScale: 3,
    decorations: {
      ...base.decorations,
      showStamp: true,
      stamp: {
        text: '山水', mode: 'baiwen', style: 'square', colorScheme: 'filled',
        inkColor: '#c82829', weathering: 65, textureStyle: 'natural',
        textureSeed: 901, size: 120, rotation: -5, opacity: 0.8,
        positionX: 80, positionY: 80, fontFamily: 'serif',
      },
    },
  });
  assert.ok(loadedFontTexts.includes('山水'), 'export waits for the actual Chinese seal glyphs');
  assert.ok(createdContexts.length >= 3, 'export must isolate ink and shadow');
  const ink = createdContexts[1].trace;
  assert.ok(ink.some((op) => op.op === 'quadraticCurveTo'), 'organic features are actually drawn');
  assert.ok(ink.some((op) => op.op === 'fillText' && op.args[0] === '山'), 'letters were carved');
  assert.ok(ink.some((op) => op.op === 'fillText' && op.args[0] === '水'));
  assert.ok(ink.some((op) => op.op === 'scale' && op.args[0] === 3), 'ink backing matches 3x');
  assert.ok(ink.length < 2000, 'ink complexity must stay bounded at export scale');
  assertBalancedSaveRestore(ink);
});

test('paper texture uses the preview tile and repeats it behind the poem', async () => {
  const { paperTextureUrl } = await import('../../src/paperStyles');
  const base = makeScene();
  await renderCanvasExport(makeScene({
    background: { ...base.background, backgroundType: 'paper', paperId: 'textured' },
  }));
  assert.ok(requestedImages.includes(paperTextureUrl('textured')), 'export must load the preview tile');
  const trace = mainTrace();
  const pattern = trace.findIndex((item) => item.op === 'createPattern');
  const poem = trace.findIndex((item) => item.op === 'fillText');
  assert.ok(pattern >= 0, 'export must paint a repeating texture');
  assert.ok(pattern < poem, 'paper must render behind text');
  assert.deepEqual(trace[pattern].args, ['repeat']);
  assert.equal(trace.filter((item) => item.op === 'fillRect').length, 2, 'paper and tile cover the canvas');
});

test('transparent background clears instead of filling', async () => {
  await renderCanvasExport(makeScene({
    background: {
      backgroundType: 'transparent',
      backgroundColor: '#ffffff',
      gradientColor1: '#000',
      gradientColor2: '#fff',
      gradientDirection: 'to bottom',
      backgroundImage: null,
      backgroundSize: 'cover',
      bgBrightness: 100,
      bgBlur: 0,
    },
  }), { skipPoem: true });
  const trace = mainTrace();
  assert.equal(trace.some((o) => o.op === 'clearRect'), true);
  assert.equal(trace.some((o) => o.op === 'fillRect'), false);
});

test('gradient background builds a linear gradient', async () => {
  await renderCanvasExport(makeScene({
    background: {
      backgroundType: 'gradient',
      backgroundColor: '#ffffff',
      gradientColor1: '#000',
      gradientColor2: '#fff',
      gradientDirection: 'to bottom',
      backgroundImage: null,
      backgroundSize: 'cover',
      bgBrightness: 100,
      bgBlur: 0,
    },
  }), { skipPoem: true });
  assert.equal(mainTrace().some((o) => o.op === 'createLinearGradient'), true);
});

test('decoration layers render in zIndex order', async () => {
  await renderCanvasExport(makeScene({
    typography: { ...makeScene().typography, poem: { title: '', author: '', body: '', sourceNote: '' } },
    decorations: {
      showBorder: false,
      borderStyle: 'solid',
      borderColor: '#000',
      borderWidth: 4,
      showStamp: false,
      stamp: {} as never,
      customTexts: [
        { id: 'front', text: 'FRONT', fontSize: 18, color: '#000', writingMode: 'horizontal-tb', rotation: 0, positionX: 50, positionY: 50, zIndex: 10 } as never,
        { id: 'back', text: 'BACK', fontSize: 18, color: '#000', writingMode: 'horizontal-tb', rotation: 0, positionX: 50, positionY: 50, zIndex: 1 } as never,
      ],
      logos: [],
      signatures: [],
    },
  }), { skipPoem: true });
  const trace = mainTrace();
  const backIndex = trace.findIndex((o) => o.op === 'fillText' && o.args[0] === 'BACK');
  const frontIndex = trace.findIndex((o) => o.op === 'fillText' && o.args[0] === 'FRONT');
  assert.ok(backIndex >= 0 && frontIndex >= 0);
  assert.ok(backIndex < frontIndex, 'lower zIndex must be drawn first');
});

test('image background honors backgroundSize in the export', async () => {
  const imageScene = (size: 'cover' | 'contain' | 'stretch') =>
    makeScene({
      background: {
        backgroundType: 'image',
        backgroundColor: '#ffffff',
        gradientColor1: '#000',
        gradientColor2: '#fff',
        gradientDirection: 'to bottom',
        backgroundImage: `data:image/png;base64,${size}`,
        backgroundSize: size,
        bgBrightness: 100,
        bgBlur: 0,
      },
    });

  // 'stretch' fills the full 600x800 canvas (drawX/drawY = 0).
  await renderCanvasExport(imageScene('stretch'), { skipPoem: true });
  const stretched = mainTrace().find((o) => o.op === 'drawImage');
  assert.ok(stretched, 'image background should drawImage');
  assert.deepEqual(stretched!.args.slice(1), [0, 0, 600, 800]);

  // 'cover' scales a square (400x400) image by the canvas height -> 800x800, i.e. NOT a
  // full-bleed stretch. This is the assertion that fails if the export silently falls
  // back to the default size by dropping backgroundSize from the scene.
  createdContexts.length = 0;
  await renderCanvasExport(imageScene('cover'), { skipPoem: true });
  const covered = mainTrace().find((o) => o.op === 'drawImage');
  assert.ok(covered);
  const [, , , coverWidth, coverHeight] = covered!.args as number[];
  assert.deepEqual([coverWidth, coverHeight], [800, 800]);
});

test('premium postcards preserve aspect ratio in 16:9 preview and export', async () => {
  const { resolveTemplateForLanguage } = await import('../../src/templates');
  const { getTemplatePreviewStyle } = await import('../../src/templates/preview-style');
  const template = resolveTemplateForLanguage('postcard-premium-europe', 'en');
  assert.ok(template);
  assert.equal(template.background.backgroundSize, 'cover');
  assert.equal(getTemplatePreviewStyle(template).backgroundSize, 'cover');

  const base = makeScene();
  await renderCanvasExport({
    ...base, canvasWidth: 1920, canvasHeight: 1080,
    background: { ...base.background, ...template.background },
  }, { skipPoem: true });

  assert.ok(requestedImages.includes('/template-backgrounds/postcard-premium-europe.webp'));
  const draw = mainTrace().find((operation) => operation.op === 'drawImage');
  assert.ok(draw, 'premium postcard image must be drawn in the export');
  const [x, y, width, height] = draw.args.slice(1) as number[];
  assert.deepEqual([x, y, width, height], [0, -660, 1920, 2400]);
  assert.equal(width / height, 960 / 1200, 'export must not stretch the artwork');
});

test('image export preserves a top- or bottom-anchored crop', async () => {
  for (const [position, expectedY] of [['center top', 0], ['center bottom', -200]] as const) {
    createdContexts.length = 0;
    const base = makeScene();
    await renderCanvasExport({
      ...base, canvasWidth: 800, canvasHeight: 600,
      background: { ...base.background, backgroundType: 'image', backgroundImage: `data:image/png;base64,${position}`, backgroundPosition: position },
    }, { skipPoem: true });
    const drawn = mainTrace().find((operation) => operation.op === 'drawImage');
    assert.ok(drawn);
    const [x, y, width, height] = drawn.args.slice(1) as number[];
    assert.ok(x === 0 && y === expectedY);
    assert.deepEqual([width, height], [800, 800]);
  }
});

test('blur scales the positioned image layer around the canvas center', async () => {
  const base = makeScene();
  await renderCanvasExport({
    ...base, canvasWidth: 800, canvasHeight: 600,
    background: { ...base.background, backgroundType: 'image', backgroundImage: 'data:image/png;base64,blur-anchor', backgroundPosition: 'center bottom', bgBlur: 2 },
  }, { skipPoem: true });
  const drawn = mainTrace().find((operation) => operation.op === 'drawImage');
  assert.ok(drawn);
  const [x, y, width, height] = drawn.args.slice(1) as number[];
  assert.ok(Math.abs(x + 40) < 0.001 && Math.abs(y + 250) < 0.001);
  assert.ok(Math.abs(width - 880) < 0.001 && Math.abs(height - 880) < 0.001);
});

test('Canvas export places text and image overlays at the shared inset-border centers', async () => {
  const base = makeScene();
  await renderCanvasExport(makeScene({
    typography: { ...base.typography, poem: { title: '', author: '', body: '', sourceNote: '' } },
    decorations: {
      ...base.decorations,
      showBorder: true,
      borderStyle: 'solid',
      borderWidth: 8,
      customTexts: [{
        id: 'label', text: 'CENTER', fontSize: 18, color: '#000',
        writingMode: 'horizontal-tb', rotation: 0,
        positionX: 25, positionY: 75, zIndex: 0,
      }],
      logos: [{
        id: 'logo', imageUrl: 'data:image/png;base64,YQ==',
        positionX: 75, positionY: 25,
        size: 50, rotation: 0, opacity: 1, zIndex: 1,
      }],
    },
  }));
  const translations = mainTrace().filter((op) => op.op === 'translate');
  // Canvas 600x800, padding 40, inset solid border 8:
  // positioning rect x=48, y=48, width=504, height=704.
  assert.ok(translations.some((op) => op.args[0] === 174 && op.args[1] === 576),
    'custom text center must use the shared positioning rectangle');
  assert.ok(translations.some((op) => op.args[0] === 426 && op.args[1] === 224),
    'logo center must use the same positioned rectangle');
});

test('uploaded logos keep their aspect ratio inside the size square, as in the preview', async () => {
  const scene = makeScene();
  scene.decorations.logos = [{
    id: 'wide', imageUrl: 'data:image/png;base64,wide-logo',
    positionX: 50, positionY: 50, size: 100, rotation: 0, opacity: 1,
  }];
  await renderCanvasExport(scene, { skipPoem: true });
  const drawn = mainTrace().find(op => op.op === 'drawImage');
  assert.ok(drawn);
  assert.deepEqual(drawn.args.slice(1), [-50, -12.5, 100, 25]);
});

test('export draws poem sections at independent selected font weights', async () => {
  const base = makeScene();
  await renderCanvasExport({
    ...base,
    typography: {
      ...base.typography,
      poem: { title: 'TITLE', body: 'BODY', author: 'AUTHOR', sourceNote: 'SOURCE' },
      fontWeight: 500,
      poemStyle: {
        ...base.typography.poemStyle,
        titleFontWeight: 700,
        bodyFontWeight: 'inherit',
        authorFontWeight: 400,
        sourceFontWeight: 'inherit',
      },
    },
  });
  const draws = mainTrace().filter((op) => op.op === 'fillText');
  const fontOf = (text: string) => String(draws.find((op) => op.args[0] === text)?.args[3]);
  assert.match(fontOf('TITLE'), /^700 /);
  assert.match(fontOf('BODY'), /^500 /);
  assert.match(fontOf('AUTHOR'), /^[0-9]+px /);
  assert.match(fontOf('SOURCE'), /^500 /);
});

test('renders full-resolution ornaments on either side of the poem at 2x', async () => {
  const scene = makeScene();
  const ornament = {
    id: 'a', ornamentId: 'chrysanthemum', imageUrl: '/ornaments/chrysanthemum.webp',
    positionX: 50, positionY: 50, size: 96, rotation: 25, opacity: 0.6, flipped: true,
  };
  scene.decorations.logos = [ornament, { ...ornament, id: 'b', aboveText: true }];
  const canvas = await renderCanvasExport(scene);
  assert.equal(canvas.width, scene.canvasWidth * 2);
  const trace = mainTrace();
  const images = trace.flatMap((op, index) => op.op === 'drawImage' ? [index] : []);
  const poem = trace.findIndex(op => op.op === 'fillText');
  assert.equal(images.length, 2);
  assert.ok(images[0] < poem && poem < images[1]);
  assert.ok(trace.some(op => op.op === 'scale' && op.args[0] === -1));
  assert.ok(requestedImages.includes(ornament.imageUrl));
});

test('vertical poem blocks export from right to left, then top to bottom', async () => {
  const base = makeScene();
  await renderCanvasExport({
    ...base,
    typography: {
      ...base.typography,
      poem: { title: '', author: '', body: '甲\n乙\n丙\n丁', sourceNote: '' },
      writingMode: 'vertical-rl',
      poemStyle: { ...base.typography.poemStyle, bodyVerticalBlocks: 2, bodyVerticalBlockGap: 40 },
    },
  });
  const trace = mainTrace();
  assert.equal(fillTextString(trace), '甲乙丙丁');
  const positions = trace.flatMap((op, i) => op.op === 'fillText'
    ? [trace.slice(0, i).reverse().find(previous => previous.op === 'translate')!.args.map(Number)]
    : []);
  assert.equal(positions.length, 4);
  assert.ok(positions[0][0] > positions[1][0]);
  assert.equal(positions[0][0], positions[2][0]);
  assert.equal(positions[0][1], positions[1][1]);
  assert.ok(positions[2][1] > positions[0][1] + 40);
  assert.equal(positions[2][1], positions[3][1]);
});

test('export waits for independent section font glyphs and uses the chosen family', async () => {
  const base = makeScene();
  const documentFonts = (globalThis as { document: { fonts: { load: (face: string, text: string) => Promise<unknown[]> } } }).document.fonts;
  const originalLoad = documentFonts.load;
  let release!: () => void;
  let requested = false;
  documentFonts.load = (face, text) => {
    if (face.includes('Section Font') && text === '山居') {
      requested = true;
      return new Promise(resolve => { release = () => resolve([]); });
    }
    return Promise.resolve([]);
  };
  try {
    const task = renderCanvasExport(makeScene({ typography: {
      ...base.typography,
      poem: { title: '山居', body: '春', author: '', sourceNote: '' },
      poemStyle: { ...base.typography.poemStyle, titleFontFamily: '"Section Font", serif' },
    } }));
    for (let i = 0; i < 20 && !requested; i++) await Promise.resolve();
    assert.ok(requested);
    assert.equal(createdContexts[0].trace.some(op => op.op === 'fillText'), false);
    release();
    await task;
    assert.ok(createdContexts[0].trace.some(op => op.op === 'fillText' && String(op.args[3]).includes('Section Font')));
  } finally {
    documentFonts.load = originalLoad;
  }
});

test('export loads only drawn section fonts and regular inherited custom text', async () => {
  const base = makeScene();
  const fonts = (globalThis as { document: { fonts: { load: (face: string, text: string) => Promise<unknown[]> } } }).document.fonts;
  const originalLoad = fonts.load;
  const requests: string[][] = [];
  fonts.load = (face, text) => {
    requests.push([face, text]);
    if (face.includes('Unused') || face.startsWith('700 ')) return Promise.reject(new Error('unused font unavailable'));
    return Promise.resolve([]);
  };
  const scene = makeScene({
    typography: {
      ...base.typography,
      fontFamily: '"Card Font", serif',
      fontWeight: 700,
      poem: { title: '  ', body: 'GOLDEN', author: '', sourceNote: '' },
      poemStyle: {
        ...base.typography.poemStyle,
        titleFontFamily: '"Unused Title", serif',
        authorFontFamily: '"Unused Author", serif',
        bodyFontFamily: '"Section Font", serif',
        bodyFontWeight: 500,
      },
    },
    decorations: {
      ...base.decorations,
      customTexts: [
        { id: 'note', text: 'NOTE', fontSize: 18, color: '#000', writingMode: 'horizontal-tb', rotation: 0, positionX: 50, positionY: 50 },
      ],
    },
  });
  try {
    await renderCanvasExport(scene);
    assert.deepEqual(requests, [
      ['500 20px "Section Font"', 'GOLDEN'],
      ['20px "Card Font"', 'NOTE'],
    ]);
    assert.ok(fillTextString(mainTrace()).includes('GOLDEN'));
    assert.ok(fillTextString(mainTrace()).includes('NOTE'));

    requests.length = 0;
    await renderCanvasExport({
      ...scene,
      typography: { ...scene.typography, fontFamily: '"Unused Global", serif' },
      decorations: { ...scene.decorations, customTexts: [] },
    });
    assert.deepEqual(requests, [['500 20px "Section Font"', 'GOLDEN']]);

    requests.length = 0;
    await renderCanvasExport(scene, { skipPoem: true });
    assert.deepEqual(requests, [['20px "Card Font"', 'NOTE']]);
  } finally {
    fonts.load = originalLoad;
  }
});

test('vertical export folds columns by the poem box height', async () => {
  const body = '崇祯五年十二月余住西湖大雪三日湖中人鸟声俱绝';
  const vertical = (poemPosition: Scene['typography']['poemPosition']) => makeScene({
    typography: { ...makeScene().typography, writingMode: 'vertical-rl', poem: { title: '', author: '', body, sourceNote: '' }, poemPosition },
  });
  // Each vertical glyph is placed by translate(x, y); count distinct column x.
  const columnXs = () => new Set(mainTrace().filter((o) => o.op === 'translate').map((o) => Number(o.args[0]))).size;
  createdContexts.length = 0;
  await renderCanvasExport(vertical({ positionX: 50, positionY: 50 }));
  assert.equal(columnXs(), 1, 'no limit keeps one column');
  createdContexts.length = 0;
  // Frame height 800 - 2 × 40 padding = 720 px; 25% = 180 px.
  await renderCanvasExport(vertical({ positionX: 50, positionY: 50, boxHeight: 25 }));
  const short = columnXs();
  assert.ok(short > 1, 'a short box folds into several columns');
  createdContexts.length = 0;
  await renderCanvasExport(vertical({ positionX: 50, positionY: 50, boxHeight: 50 }));
  assert.ok(columnXs() < short, 'a taller box needs fewer columns');
  assert.equal(fillTextString(mainTrace()), body);
});
