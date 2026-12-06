/**
 * Vertical-rl presentation only. These compatibility glyphs are never written
 * into user text or persisted drafts. Bracket variants follow Unicode FE3x/FE4x.
 * When a font cannot render one, layout rotates the original source character.
 */
const VERTICAL_FORMS: Readonly<Record<string, string>> = {
  '（': '︵', '）': '︶', '〔': '︹', '〕': '︺',
  '【': '︻', '】': '︼', '《': '︽', '》': '︾',
  '〈': '︿', '〉': '﹀', '「': '﹁', '」': '﹂',
  '『': '﹃', '』': '﹄', '〖': '︗', '〗': '︘',
  '［': '﹇', '］': '﹈', '…': '︙',
  // Horizontal curly quotes become traditional vertical corner quotation marks.
  '“': '﹃', '”': '﹄', '‘': '﹁', '’': '﹂',
};

const PAUSE = new Set(Array.from('，。、；：！？'));
const OPENING = new Set(Array.from('「『（〔【《〈〖［“‘'));
const CLOSING = new Set(Array.from('」』）〕】》〉〗］”’'));

// Match vertical text segmentation so mixed Latin/numeric tokens stay intact.
export function isVerticalSidewaysRunGlyph(character: string): boolean {
  return /[\p{Script=Latin}\p{Number}\s.,!?;:'"()[\]{}\-–—/&]/u.test(character);
}

export type VerticalPunctuationClass = 'pause' | 'opening' | 'closing' | 'other';

export function classifyVerticalPunctuation(character: string): VerticalPunctuationClass {
  if (PAUSE.has(character)) return 'pause';
  if (OPENING.has(character)) return 'opening';
  if (CLOSING.has(character)) return 'closing';
  return 'other';
}

export function isVerticalPausePunctuation(character: string) {
  return PAUSE.has(character);
}

export function getVerticalGlyphPresentation(character: string, supportsVerticalForm = true): {
  renderText: string;
  rotation: 0 | 90;
} {
  const verticalForm = VERTICAL_FORMS[character];
  if (!verticalForm) return { renderText: character, rotation: 0 };
  return supportsVerticalForm
    ? { renderText: verticalForm, rotation: 0 }
    : { renderText: character, rotation: 90 };
}

/**
 * Boundaries where a column may end: never inside a horizontal-in-vertical
 * Latin/number run or a six-dot ellipsis pair, never after opening
 * punctuation and never before pause or closing punctuation.
 */
function getVerticalLegalCuts(characters: string[]): number[] {
  const legalCuts: number[] = [];
  let ellipsisRunLength = 0;
  for (let index = 1; index < characters.length; index += 1) {
    // A six-dot Chinese ellipsis is two U+2026 marks. Keep each pair intact;
    // consecutive pairs may still break between pairs when columns require it.
    ellipsisRunLength = characters[index - 1] === '…' ? ellipsisRunLength + 1 : 0;
    if (characters[index] === '…' && ellipsisRunLength % 2 === 1) continue;
    if (isVerticalSidewaysRunGlyph(characters[index - 1]) && isVerticalSidewaysRunGlyph(characters[index])) continue;
    if (classifyVerticalPunctuation(characters[index - 1]) === 'opening') continue;
    const nextClass = classifyVerticalPunctuation(characters[index]);
    if (nextClass === 'pause' || nextClass === 'closing') continue;
    legalCuts.push(index);
  }
  return legalCuts;
}

/**
 * Evenly distribute one logical line across right-to-left columns without
 * splitting before closing/pause punctuation or after opening punctuation.
 * If there are too few legal boundaries, use fewer columns, never empty ones.
 * A manually supplied newline remains an explicit column boundary.
 */
export function splitVerticalColumns(line: string, requestedColumns: number): string[] {
  const characters = Array.from(line);
  if (!characters.length) return [line];
  const legalCuts = getVerticalLegalCuts(characters);
  const requested = Number.isFinite(requestedColumns) ? Math.max(1, Math.floor(requestedColumns)) : 1;
  const columnCount = Math.min(requested, characters.length, legalCuts.length + 1);
  if (columnCount === 1) return [line];

  const cuts: number[] = [];
  let nextLegalIndex = 0;
  for (let column = 1; column < columnCount; column += 1) {
    // Reserve a legal cut for every remaining column.
    const lastLegalIndex = legalCuts.length - (columnCount - column);
    const ideal = (characters.length * column) / columnCount;
    let best = nextLegalIndex;
    for (let index = nextLegalIndex + 1; index <= lastLegalIndex; index += 1) {
      if (Math.abs(legalCuts[index] - ideal) < Math.abs(legalCuts[best] - ideal)) best = index;
    }
    cuts.push(legalCuts[best]);
    nextLegalIndex = best + 1;
  }

  const boundaries = [0, ...cuts, characters.length];
  return boundaries.slice(1).map((end, index) => characters.slice(boundaries[index], end).join(''));
}

/**
 * Fold one logical line into consecutive columns no longer than `maxLength`,
 * filling each column before starting the next. `measure` returns a column's
 * length (character count by default; layout passes the painted height). It
 * must grow with the text. Breaks use the same legal boundaries as
 * `splitVerticalColumns`. When the first character that no longer fits is a
 * pause or closing mark, it hangs at the column end, so a column may exceed
 * the limit by that one mark. Otherwise the column ends at the last legal
 * boundary that fits. A column holds at least one character, and an
 * unbreakable run longer than the limit stays whole.
 */
export function splitVerticalColumnsByLength(
  line: string,
  maxLength: number,
  measure: (text: string) => number = (text) => Array.from(text).length,
): string[] {
  const characters = Array.from(line);
  if (!characters.length) return [line];
  const legalCuts = new Set(getVerticalLegalCuts(characters));
  const sortedCuts = [...legalCuts];
  const limit = Number.isFinite(maxLength) ? maxLength : Number.POSITIVE_INFINITY;
  const text = (start: number, end: number) => characters.slice(start, end).join('');
  const columns: string[] = [];
  let start = 0;
  while (start < characters.length) {
    // Longest prefix that fits, with at least one character per column.
    let fitEnd = start + 1;
    while (fitEnd < characters.length && measure(text(start, fitEnd + 1)) <= limit) fitEnd += 1;
    let end: number;
    if (fitEnd === characters.length || legalCuts.has(fitEnd)) {
      end = fitEnd;
    } else {
      const nextClass = classifyVerticalPunctuation(characters[fitEnd]);
      const hangs = (nextClass === 'pause' || nextClass === 'closing')
        && (fitEnd + 1 === characters.length || legalCuts.has(fitEnd + 1));
      if (hangs) {
        end = fitEnd + 1;
      } else {
        let lastFitting = -1;
        for (const cut of sortedCuts) {
          if (cut > start && cut <= fitEnd) lastFitting = cut;
        }
        end = lastFitting !== -1
          ? lastFitting
          : sortedCuts.find((cut) => cut > fitEnd) ?? characters.length;
      }
    }
    columns.push(text(start, end));
    start = end;
  }
  return columns;
}
