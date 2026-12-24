import { useCallback, useMemo, useRef, useState } from 'react';
import { logError } from '../logger';
import { renderCanvasExport } from '../export/renderCanvasExport';
import type { PaperId } from '../paperStyles';
import type { BackgroundType } from '../types';
import { createExportFilename } from '../export/exportFilename';
import { downloadBlob, openShareSheet, savesThroughShareSheet, supportsFileShare } from '../export/saveImage';
import type { BorderStyle, CustomText, ExportFormat, ExportScale, LogoConfig, PoemContentData, PoemLayerStyle, PositionedElement, SignatureConfig, StampConfig, TextAlign, WritingMode } from '../types';

interface BatchExportPreset {
  id: string;
  sceneLabel: string;
  width: number;
  height: number;
}

interface UseImageExporterBackgroundOptions {
  backgroundType: BackgroundType;
  paperId?: PaperId;
  backgroundColor: string;
  gradientColor1: string;
  gradientColor2: string;
  gradientDirection: string;
  backgroundImage: string | null;
  backgroundSize: 'cover' | 'contain' | 'stretch';
  backgroundPosition?: string;
  bgBrightness: number;
  bgBlur: number;
}

interface UseImageExporterTypographyOptions {
  poem: PoemContentData;
  poemStyle: PoemLayerStyle;
  fontFamily: string;
  fontSize: number;
  textColor: string;
  textAlign: TextAlign;
  writingMode: WritingMode;
  padding: number;
  lineHeight: number;
  letterSpacing: number;
  columns: number;
  columnGap: number;
  textShadowEnabled: boolean;
  textShadowColor: string;
  textShadowBlur: number;
  textShadowOffsetY: number;
  textShadowOffsetX: number;
  poemPosition: PositionedElement;
}

interface UseImageExporterDecorationsOptions {
  showBorder: boolean;
  borderStyle: BorderStyle;
  showStamp: boolean;
  stamp: StampConfig;
  customTexts: CustomText[];
  logos: LogoConfig[];
  signatures: SignatureConfig[];
  borderColor: string;
  borderWidth: number;
}

interface UseImageExporterSceneOptions {
  canvasWidth: number;
  canvasHeight: number;
  background: UseImageExporterBackgroundOptions;
  typography: UseImageExporterTypographyOptions;
  decorations: UseImageExporterDecorationsOptions;
}

function getExportMimeType(format: ExportFormat) {
  if (format === 'jpg') {
    return 'image/jpeg';
  }

  if (format === 'webp') {
    return 'image/webp';
  }

  return 'image/png';
}

function getExportFilename(format: ExportFormat, title = '', suffix = '') {
  return createExportFilename(title, format, new Date(), suffix);
}

function createOpaqueCanvasCopy(sourceCanvas: HTMLCanvasElement, fillStyle: string) {
  const opaqueCanvas = document.createElement('canvas');
  opaqueCanvas.width = sourceCanvas.width;
  opaqueCanvas.height = sourceCanvas.height;

  const opaqueContext = opaqueCanvas.getContext('2d');

  if (!opaqueContext) {
    return sourceCanvas;
  }

  opaqueContext.fillStyle = fillStyle;
  opaqueContext.fillRect(0, 0, opaqueCanvas.width, opaqueCanvas.height);
  opaqueContext.drawImage(sourceCanvas, 0, 0);

  return opaqueCanvas;
}

function exportCanvasToBlob(canvas: HTMLCanvasElement, format: ExportFormat) {
  const mimeType = getExportMimeType(format);
  const sourceCanvas = format === 'jpg' ? createOpaqueCanvasCopy(canvas, '#ffffff') : canvas;
  const quality = format === 'png' ? undefined : 0.92;

  return new Promise<Blob | null>((resolve) => {
    sourceCanvas.toBlob(resolve, mimeType, quality);
  });
}

interface SaveFileHandle {
  createWritable: () => Promise<{
    write: (data: Blob) => Promise<void>;
    close: () => Promise<void>;
  }>;
}

interface WindowWithSaveFilePicker extends Window {
  showSaveFilePicker: (options: {
    suggestedName: string;
    types: Array<{ description: string; accept: Record<string, string[]> }>;
  }) => Promise<SaveFileHandle>;
}

async function saveBlob(blob: Blob, format: ExportFormat, title: string): Promise<boolean> {
  const filename = getExportFilename(format, title);
  if (typeof window !== 'undefined' && 'showSaveFilePicker' in window) {
    try {
      const handle = await (window as WindowWithSaveFilePicker).showSaveFilePicker({
        suggestedName: filename,
        types: [
          {
            description: 'Image',
            accept: {
              [getExportMimeType(format)]: [`.${format}`],
            },
          },
        ],
      });
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      return true;
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        return false;
      }
      logError('Failed to save via File System Access API, falling back to download', error);
    }
  }

  downloadBlob(blob, filename);
  return true;
}

/** A browser that cannot encode WebP, such as Safari, returns PNG instead.
 * Name the file after the bytes it really holds, so Photos can accept it. */
function createPhotoFile(blob: Blob, requestedFormat: ExportFormat, title: string) {
  const formats: ExportFormat[] = ['png', 'jpg', 'webp'];
  const format = formats.find((candidate) => getExportMimeType(candidate) === blob.type) ?? requestedFormat;
  return new File([blob], getExportFilename(format, title), { type: getExportMimeType(format) });
}

/** `ready`: the image is prepared, but saving it needs one more tap. */
export type ExportImageResult = 'saved' | 'cancelled' | 'ready';

export function useImageExporter(
  exportFormat: ExportFormat,
  exportScale: ExportScale,
  scene: UseImageExporterSceneOptions,
  waitForSceneSettled: () => Promise<void>,
) {
  const [isExporting, setIsExporting] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const canShare = useMemo(() => supportsFileShare(), []);
  // An image whose share sheet needs another tap. createOutputBlob changes
  // with the scene, format and scale, so it identifies what was rendered.
  const preparedPhoto = useRef<{ render: unknown; file: File } | null>(null);

  const renderOutputCanvas = useCallback(async (options?: { scale?: ExportScale; canvasWidth?: number; canvasHeight?: number }) => {
    await waitForSceneSettled();

    const effectiveScale = options?.scale ?? exportScale;
    const exportScene = {
      canvasWidth: options?.canvasWidth ?? scene.canvasWidth,
      canvasHeight: options?.canvasHeight ?? scene.canvasHeight,
      exportScale: effectiveScale,
      background: scene.background,
      typography: scene.typography,
      decorations: scene.decorations,
    };
    return renderCanvasExport(exportScene);
  }, [exportScale, scene, waitForSceneSettled]);

  const createOutputBlob = useCallback(async (
    overrideFormat?: ExportFormat,
    options?: { scale?: ExportScale; canvasWidth?: number; canvasHeight?: number },
  ) => {
    const canvas = await renderOutputCanvas(options);
    return exportCanvasToBlob(canvas, overrideFormat ?? exportFormat);
  }, [exportFormat, renderOutputCanvas]);

  const createShareAssets = useCallback(async (): Promise<{ artwork: Blob; card: Blob; thumbnail: Blob | null }> => {
    const canvas = await renderOutputCanvas({ scale: 1 });
    let artwork = await exportCanvasToBlob(canvas, 'png');
    if (!artwork || artwork.size > 6 * 1024 * 1024) {
      artwork = await exportCanvasToBlob(canvas, 'jpg');
    }
    if (!artwork || artwork.size > 6 * 1024 * 1024) {
      throw new Error('IMAGE_TOO_LARGE');
    }

    const cardCanvas = document.createElement('canvas');
    cardCanvas.width = 1200;
    cardCanvas.height = 630;
    const ctx = cardCanvas.getContext('2d');
    if (!ctx) throw new Error('CARD_RENDER_FAILED');
    ctx.fillStyle = '#f7f4ed';
    ctx.fillRect(0, 0, 1200, 630);
    // Keep the entire image visible, including all poem text and decorations.
    const fit = Math.min(540 / canvas.width, 560 / canvas.height);
    const dw = canvas.width * fit;
    const dh = canvas.height * fit;
    const x = 880 - dw / 2;
    const y = 315 - dh / 2;
    ctx.fillStyle = '#fff';
    ctx.fillRect(x - 6, y - 6, dw + 12, dh + 12);
    ctx.drawImage(canvas, x, y, dw, dh);
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#146f68';
    ctx.font = '700 27px system-ui, sans-serif';
    ctx.fillText('InkPoem', 58, 74);
    const shorten = (value: string, width: number, font: string): string => {
      ctx.font = font;
      if (ctx.measureText(value).width <= width) return value;
      let candidate = value;
      while (candidate.length && ctx.measureText(candidate + '…').width > width) {
        candidate = candidate.slice(0, -1);
      }
      return candidate + '…';
    };
    const title = scene.typography.poem.title.trim() || 'Untitled poem';
    ctx.fillStyle = '#183d3d';
    ctx.fillText(shorten(title, 430, '700 43px system-ui, sans-serif'), 58, 236);
    const author = scene.typography.poem.author.trim();
    if (author) {
      ctx.fillStyle = '#61736d';
      ctx.fillText(shorten(author, 430, '24px system-ui, sans-serif'), 58, 311);
    }
    const card = await exportCanvasToBlob(cardCanvas, 'jpg');
    if (!card || card.size > 1_500_000) throw new Error('CARD_RENDER_FAILED');
    // A small derivative for collection grids; never render the poem twice or
    // upload the full-size snapshot just to show a list item. JPEG reuses the
    // existing bounded server-side decoder validation and works across Safari.
    let thumbnail: Blob | null = null;
    try {
      const thumbCanvas = document.createElement('canvas');
      const ratio = Math.min(1, 640 / Math.max(canvas.width, canvas.height));
      thumbCanvas.width = Math.max(1, Math.round(canvas.width * ratio));
      thumbCanvas.height = Math.max(1, Math.round(canvas.height * ratio));
      const thumbContext = thumbCanvas.getContext('2d');
      if (thumbContext) {
        thumbContext.fillStyle = '#fff';
        thumbContext.fillRect(0, 0, thumbCanvas.width, thumbCanvas.height);
        thumbContext.drawImage(canvas, 0, 0, thumbCanvas.width, thumbCanvas.height);
        for (const quality of [0.82, 0.65, 0.48]) {
          const candidate = await new Promise<Blob | null>((resolve) => thumbCanvas.toBlob(resolve, 'image/jpeg', quality));
          if (candidate?.type === 'image/jpeg' && candidate.size <= 160_000) {
            thumbnail = candidate;
            break;
          }
        }
      }
      thumbCanvas.width = thumbCanvas.height = 1;
    } catch {
      // Publishing and recovery must still work if thumbnail encoding fails.
    }
    return { artwork, card, thumbnail };
  }, [renderOutputCanvas, scene.typography.poem.title, scene.typography.poem.author]);

  const exportImage = useCallback(async (): Promise<ExportImageResult> => {
    if (isExporting || isSharing) {
      return 'cancelled';
    }

    setIsExporting(true);

    try {
      const title = scene.typography.poem.title;

      if (savesThroughShareSheet()) {
        const prepared = preparedPhoto.current?.render === createOutputBlob ? preparedPhoto.current.file : null;
        preparedPhoto.current = null;
        let file = prepared;
        // Do not await anything for a prepared image: the share sheet has to
        // open within this tap.
        if (!file) {
          const blob = await createOutputBlob();
          if (!blob) return 'cancelled';
          file = createPhotoFile(blob, exportFormat, title);
        }

        const result = await openShareSheet(file);
        if (result === 'shared') return 'saved';
        if (result === 'cancelled') return 'cancelled';
        if (result === 'needs-tap' && !prepared) {
          preparedPhoto.current = { render: createOutputBlob, file };
          return 'ready';
        }
        downloadBlob(file, file.name);
        return 'saved';
      }

      const blob = await createOutputBlob();

      if (!blob) {
        return 'cancelled';
      }

      return await saveBlob(blob, exportFormat, title) ? 'saved' : 'cancelled';
    } catch (error) {
      logError('Failed to generate image', error);
      throw error;
    } finally {
      setIsExporting(false);
    }
  }, [createOutputBlob, exportFormat, isExporting, isSharing, scene.typography.poem.title]);

  const copyImage = useCallback(async (): Promise<'clipboard' | 'downloaded' | 'cancelled'> => {
    if (isExporting || isSharing) {
      return 'cancelled';
    }

    setIsSharing(true);
    let pendingBlob: Promise<Blob | null> | null = null;
    const getPngBlob = () => {
      pendingBlob ??= createOutputBlob('png');
      return pendingBlob;
    };

    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.write && typeof ClipboardItem !== 'undefined') {
        try {
          // Supply a pending PNG blob to ClipboardItem synchronously, while the
          // button's user activation is available (notably on Safari).
          const item = new ClipboardItem({
            'image/png': getPngBlob().then((blob) => {
              if (!blob) throw new Error('Unable to render PNG for clipboard');
              return blob;
            }),
          });
          await navigator.clipboard.write([item]);
          return 'clipboard';
        } catch (error) {
          logError('Clipboard copy unavailable, saving PNG instead', error);
        }
      }

      const blob = await getPngBlob();
      if (!blob) {
        return 'cancelled';
      }
      // A clipboard fallback must not open the File System Access picker:
      // it may lose user activation while the PNG is being rendered.
      downloadBlob(blob, getExportFilename('png', scene.typography.poem.title.trim() || 'poem-image'));
      return 'downloaded';
    } catch (error) {
      logError('Failed to copy or download image', error);
      return 'cancelled';
    } finally {
      setIsSharing(false);
    }
  }, [createOutputBlob, isExporting, isSharing, scene.typography.poem.title]);

  const shareImage = useCallback(async () => {
    if (!canShare || isExporting || isSharing) {
      return;
    }

    setIsSharing(true);

    try {
      const blob = await createOutputBlob();

      if (!blob) {
        return;
      }

      const file = new File([blob], getExportFilename(exportFormat, scene.typography.poem.title), { type: getExportMimeType(exportFormat) });
      await navigator.share({
        files: [file],
        title: document.title,
      });
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return;
      }

      logError('Failed to share image', error);
    } finally {
      setIsSharing(false);
    }
  }, [canShare, createOutputBlob, exportFormat, isExporting, isSharing, scene.typography.poem.title]);

  const exportBatchImages = useCallback(async (presets: BatchExportPreset[]): Promise<number> => {
    if (isExporting || isSharing || presets.length === 0) {
      return 0;
    }

    setIsExporting(true);

    try {
      let completed = 0;

      for (const preset of presets) {
        const blob = await createOutputBlob(exportFormat, {
          scale: exportScale,
          canvasWidth: preset.width,
          canvasHeight: preset.height,
        });

        if (!blob) {
          continue;
        }

        const safePresetId = preset.id.replace(/[^a-z0-9-]/gi, '-').toLowerCase();
        downloadBlob(blob, getExportFilename(exportFormat, scene.typography.poem.title, `${safePresetId}-${preset.width}x${preset.height}`));
        completed += 1;

        // Stagger file downloads to reduce browser drop-off on large batches.
        await new Promise((resolve) => window.setTimeout(resolve, 120));
      }

      return completed;
    } catch (error) {
      logError('Failed to batch export images', error);
      throw error;
    } finally {
      setIsExporting(false);
    }
  }, [createOutputBlob, exportFormat, exportScale, isExporting, isSharing, scene.typography.poem.title]);

  return { exportImage, exportBatchImages, shareImage, copyImage, createShareAssets, isExporting, isSharing, canShare };
}
