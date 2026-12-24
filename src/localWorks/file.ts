import { encodeProjectSnapshot, readProjectFile } from '../cloudProjects/codec';
import { MAX_PROJECT_BYTES } from '../cloudProjectBundle';
import { prepareStoredScene } from '../editorDraft/assetRegistry';
import type { EditorDocument } from '../editorDocument';
import { newLocalWorkId, readLocalWork, saveLocalWork } from './store';

/** Project files use the cloud bundle format, so a file and a cloud save
 * carry exactly the same artwork, images included. */
export const LOCAL_WORK_FILE_EXTENSION = '.inkpoem';
const MIME = 'application/octet-stream';

export function fileTitle(title: string, fallback: string): string {
  return (title.trim() || fallback).slice(0, 120).trim() || 'InkPoem';
}

function safeFileName(title: string): string {
  const printable = Array.from(title, (char) => (char.charCodeAt(0) < 32 ? ' ' : char)).join('');
  const cleaned = printable.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
  return (cleaned || 'InkPoem') + LOCAL_WORK_FILE_EXTENSION;
}

export async function encodeLocalWork(id: string, title: string): Promise<{ blob: Blob; fileName: string }> {
  const { record, blobs } = await readLocalWork(id);
  const bytes = await encodeProjectSnapshot(record.scene, title, blobs);
  return { blob: new Blob([bytes], { type: MIME }), fileName: safeFileName(title) };
}

/** The scene on screen, for when the browser refuses to store it. */
export async function encodeEditorDocument(document: EditorDocument, title: string): Promise<{ blob: Blob; fileName: string }> {
  const { scene, assets } = await prepareStoredScene(document);
  const bytes = await encodeProjectSnapshot(scene, title, assets);
  return { blob: new Blob([bytes], { type: MIME }), fileName: safeFileName(title) };
}

interface SavePickerWindow extends Window {
  showSaveFilePicker?: (options: {
    suggestedName?: string;
    types?: { description: string; accept: Record<string, string[]> }[];
  }) => Promise<{ createWritable: () => Promise<{ write: (data: Blob) => Promise<void>; close: () => Promise<void> }> }>;
}

/**
 * Chrome and Edge on a computer let the user pick where the file goes. Every
 * other browser downloads it. Returns false when the user cancels the picker.
 */
export async function saveFile(blob: Blob, fileName: string, description: string): Promise<boolean> {
  const picker = (window as SavePickerWindow).showSaveFilePicker;
  if (picker) {
    try {
      const handle = await picker.call(window, {
        suggestedName: fileName,
        types: [{ description, accept: { [MIME]: [LOCAL_WORK_FILE_EXTENSION] } }],
      });
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      return true;
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return false;
      // A blocked or unsupported picker falls back to an ordinary download.
    }
  }
  const url = URL.createObjectURL(blob);
  try {
    const link = window.document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.rel = 'noopener';
    window.document.body.appendChild(link);
    link.click();
    link.remove();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }
  return true;
}

/** Import a project file as a new local work and return its ID. */
export async function importLocalWorkFile(file: Blob, signal: AbortSignal): Promise<string> {
  if (file.size > MAX_PROJECT_BYTES) throw new Error('INVALID_PROJECT_BUNDLE');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const { document, assets } = await readProjectFile(bytes, signal);
  const id = newLocalWorkId();
  await saveLocalWork(id, document, assets);
  return id;
}
