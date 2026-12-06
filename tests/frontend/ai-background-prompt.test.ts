import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AI_BACKGROUND_SYSTEM_PROMPT,
  buildAiBackgroundPrompt,
  MAX_AI_POEM_LENGTH,
  MAX_AI_PROMPT_LENGTH,
  resolveAiAspectRatio,
  truncateAiPoem,
} from '../../src/aiBackgroundPrompt.ts';

test('default, custom and preset prompts always include the same background constraints', () => {
  for (const prompt of ['', 'misty ink wash', 'moonlight on a lake']) {
    const result = buildAiBackgroundPrompt({ prompt, poem: '明月松间照' });
    assert.ok(result.prompt.startsWith(AI_BACKGROUND_SYSTEM_PROMPT));
    assert.ok(result.prompt.includes('明月松间照'));
    assert.ok(result.prompt.includes('omit all lettering'));
    if (prompt) assert.ok(result.prompt.includes(prompt));
  }
});

test('layout describes the actual poem box rather than assuming an alignment', () => {
  const result = buildAiBackgroundPrompt({
    prompt: 'ink painting',
    poem: '月落乌啼',
    aspectRatio: '3:4',
    layout: { writingMode: 'vertical-rl', positionX: 78, positionY: 24, boxWidth: 32, textColor: '#222222' },
  });
  assert.equal(result.aspectRatio, '3:4');
  for (const part of ['vertical, right-to-left columns', '78% from the left', '24% from the top', 'upper-right', '32% of the inner frame', '#222222', 'place visual focal points outside it']) {
    assert.ok(result.prompt.includes(part), part);
  }
  const horizontal = buildAiBackgroundPrompt({
    prompt: 'paper texture',
    layout: { writingMode: 'horizontal-tb', positionX: 12, positionY: 80, textColor: '#fff' },
  });
  assert.ok(horizontal.prompt.includes('horizontal lines'));
  assert.ok(horizontal.prompt.includes('lower-left'));
  assert.ok(!horizontal.prompt.includes('intended width'));
});

test('poem and user prompt have separate budgets; no system constraint is truncated', () => {
  const poem = '诗'.repeat(MAX_AI_POEM_LENGTH - 1) + '𠮷' + '末';
  const userPrompt = 'x'.repeat(MAX_AI_PROMPT_LENGTH);
  const excerpt = truncateAiPoem(poem);
  assert.equal(excerpt.length, MAX_AI_POEM_LENGTH - 1);
  const { prompt } = buildAiBackgroundPrompt({ poem, prompt: userPrompt });
  assert.ok(prompt.includes(excerpt));
  assert.ok(prompt.includes(userPrompt));
  assert.ok(prompt.startsWith(AI_BACKGROUND_SYSTEM_PROMPT));
  assert.ok(prompt.endsWith('decorative text marks.'));
  assert.throws(() => buildAiBackgroundPrompt({ prompt: userPrompt + 'x' }), /500/);
});

test('old clients still work; invalid or empty inputs are rejected', () => {
  assert.ok(buildAiBackgroundPrompt({ prompt: 'a lake' }).prompt.includes('a lake'));
  assert.throws(() => buildAiBackgroundPrompt({ prompt: ' ', poem: ' ' }), /required/);
  assert.throws(() => buildAiBackgroundPrompt({ prompt: 12 }), /string/);
  assert.throws(() => buildAiBackgroundPrompt({ poem: [] }), /string/);
  assert.throws(() => buildAiBackgroundPrompt({ prompt: 'a', aspectRatio: 'arbitrary' }), /aspect ratio/);
  assert.throws(() => buildAiBackgroundPrompt({ prompt: 'a', layout: { writingMode: 'vertical-rl', positionX: 'bad', positionY: 0 } }), /finite/);
});

test('canvas aspect ratio mapping remains compatible with the provider adapters', () => {
  assert.deepEqual([
    resolveAiAspectRatio(1920, 1080),
    resolveAiAspectRatio(1200, 900),
    resolveAiAspectRatio(1000, 1000),
    resolveAiAspectRatio(900, 1200),
    resolveAiAspectRatio(1080, 1920),
  ], ['16:9', '4:3', '1:1', '3:4', '9:16']);
});

test('a vertical box height replaces the stored width in the layout hint', () => {
  const result = buildAiBackgroundPrompt({
    prompt: 'snow',
    layout: { writingMode: 'vertical-rl', positionX: 50, positionY: 50, boxWidth: 32, boxHeight: 70, textColor: '#222222' },
  });
  assert.ok(result.prompt.includes('70% of the inner frame height'));
  assert.ok(!result.prompt.includes('intended width'));
  const horizontal = buildAiBackgroundPrompt({
    prompt: 'snow',
    layout: { writingMode: 'horizontal-tb', positionX: 50, positionY: 50, boxWidth: 32, boxHeight: 70, textColor: '#222222' },
  });
  assert.ok(horizontal.prompt.includes('32% of the inner frame'));
  assert.ok(!horizontal.prompt.includes('frame height'));
  assert.throws(() => buildAiBackgroundPrompt({
    prompt: 'snow',
    layout: { writingMode: 'vertical-rl', positionX: 50, positionY: 50, boxHeight: 'tall', textColor: '#222222' },
  }), /finite/);
});
