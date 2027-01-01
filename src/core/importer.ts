import { isLevelModel, parseModel } from './parser';
import { buildSummary } from './summary';
import type { ProjectEntity } from './types';

export const MAX_TEXT_FILE_BYTES = 2 * 1024 * 1024;
export const MAX_TOTAL_IMPORT_BYTES = 4 * 1024 * 1024 * 1024;
export const MAX_IMPORT_FILES = 100_000;
export const MAX_ASSET_PATHS = 100_000;

export interface FileInput {
  name: string;
  path?: string;
  size: number;
  text?: string;
  /** Binary asset content (images, audio). Stored in IndexedDB on import. */
  blob?: Blob;
}

export interface ImportedAsset {
  path: string;
  blob: Blob;
}

export interface ImportMessage {
  fileName: string;
  message: string;
  severity: 'error' | 'warning';
}

export interface ImportResult {
  entities: ProjectEntity[];
  modelsFile: string | null;
  modelsFileName: string;
  assetPaths: string[];
  assetBlobs: ImportedAsset[];
  errors: ImportMessage[];
  warnings: ImportMessage[];
  skipped: number;
}

const ASSET_EXTENSIONS = new Set([
  'webm', 'act', 'pal', 'pcx', 'mp4', 'dat',
  'png',
  'gif',
  'jpg',
  'jpeg',
  'bmp',
  'wav',
  'ogg',
  'mp3',
  'mod',
  'it',
  'xm',
  's3m',
  'c',
  'h',
  'js',
  'bor',
]);

export function newId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function normalizeVirtualPath(path: string): string {
  return path
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .replace(/\/+/g, '/')
    .replace(/\.\.(\/|$)/g, '');
}

export function safeFileName(fileName: string): string {
  const base = fileName.replace(/\\/g, '/').split('/').pop() ?? 'model.txt';
  return base.replace(/[<>:"|?*\u0000-\u001F]/g, '_');
}

function slugName(name: string): string {
  return name.replace(/[^\w-]+/g, '_').replace(/^_+|_+$/g, '') || 'model';
}

export function inferPath(fileName: string, name: string | null): string {
  return `data/chars/${slugName(name ?? fileName.replace(/\.txt$/i, ''))}/${safeFileName(fileName)}`;
}

export function isManifestFile(file: FileInput): boolean {
  const base = safeFileName(file.name).toLowerCase();
  return base === 'models.txt' || base === 'models.txt ';
}

export function isLevelFile(text: string): boolean {
  return isLevelModel(parseModel(text));
}

function limitError(files: { size: number }[]): string | null {
  if (files.length > MAX_IMPORT_FILES) return 'Select at most 100,000 files per import.';
  if (files.reduce((sum, file) => sum + file.size, 0) > MAX_TOTAL_IMPORT_BYTES)
    return 'Selection exceeds 4 GB. Select the game Data folder or import smaller groups.';
  return null;
}

export function importFiles(files: FileInput[], now = Date.now()): ImportResult {
  const result: ImportResult = {
    entities: [],
    modelsFile: null,
    modelsFileName: 'models.txt',
    assetPaths: [],
    assetBlobs: [],
    errors: [],
    warnings: [],
    skipped: 0,
  };
  const error = limitError(files);
  if (error) {
    result.errors.push({ fileName: '', severity: 'error', message: error });
    result.skipped = files.length;
    return result;
  }
  const seenPaths = new Set<string>();
  const assetPaths = new Set<string>();

  for (const file of files) {
    const virtualPath = normalizeVirtualPath(file.path || file.name);
    const lower = file.name.toLowerCase();
    const extension = lower.includes('.') ? lower.split('.').pop() ?? '' : '';
    const inData = /(^|\/)data\//i.test(virtualPath);
    const rootConfig = /^(video|videopc|menu|lifebar|script|controls|system|language)\.txt$/i.test(lower)
      && (!inData || /(^|\/)data\/[^/]+$/i.test(virtualPath));
    if (isManifestFile(file) && (!inData || /(^|\/)data\/models\.txt$/i.test(virtualPath))) {
      if (typeof file.text !== 'string') {
        result.errors.push({
          fileName: file.name,
          severity: 'error',
          message: 'models.txt could not be read as text.',
        });
        continue;
      }
      result.modelsFile = file.text.replace(/^\uFEFF/, '');
      result.modelsFileName = safeFileName(file.name);
      assetPaths.add(virtualPath);
      continue;
    }
    if (extension !== 'txt') {
      // Preserve custom binary formats and extensionless game resources verbatim.
      if (['thumbs.db', '.ds_store', 'desktop.ini'].includes(lower)) continue;
      if (!inData && virtualPath.includes('/') && !ASSET_EXTENSIONS.has(extension)) continue;
      assetPaths.add(virtualPath);
      if (file.blob) {
        result.assetBlobs.push({ path: virtualPath, blob: file.blob });
      }
      continue;
    }
    // Configuration, scene and helper text must survive even when it isn't editable.
    const keepText = () => {
      assetPaths.add(virtualPath);
      result.assetBlobs.push({path: virtualPath, blob: file.blob ?? new Blob([file.text ?? ''])});
    };
    if ((rootConfig || (inData && isManifestFile(file))) && (file.blob || file.text !== undefined)) {
      keepText();
      continue;
    }
    if (file.size > MAX_TEXT_FILE_BYTES && file.blob) {
      keepText();
      continue;
    }
    if (file.size > MAX_TEXT_FILE_BYTES) {
      result.errors.push({
        fileName: file.name,
        severity: 'error',
        message: `File is larger than the ${Math.round(MAX_TEXT_FILE_BYTES / 1024 / 1024)} MB text-file limit.`,
      });
      result.skipped += 1;
      continue;
    }
    if (typeof file.text !== 'string') {
      result.errors.push({
        fileName: file.name,
        severity: 'error',
        message: 'The text file could not be decoded.',
      });
      continue;
    }
    const text = file.text.replace(/^\uFEFF/, '');
    let parsed: ReturnType<typeof parseModel>;
    try {
      parsed = parseModel(text);
    } catch (error) {
      keepText();
      result.errors.push({
        fileName: file.name,
        severity: 'error',
        message: `Could not parse this file: ${error instanceof Error ? error.message : String(error)}`,
      });
      result.skipped += 1;
      continue;
    }
    const level = isLevelModel(parsed);
    if (!level && !parsed.name && parsed.animations.length === 0) {
      keepText();
      if (/(^|\/)data\//i.test(virtualPath) && !/\/chars\//i.test(virtualPath)) continue;
      result.errors.push({
        fileName: file.name,
        severity: 'error',
        message:
          'This does not look like an OpenBOR model or level. A model needs a "name" header and animation blocks.',
      });
      result.skipped += 1;
      continue;
    }
    if (!level && !parsed.name) {
      result.warnings.push({
        fileName: file.name,
        severity: 'warning',
        message: 'Imported without a name header. The validation page explains how to fix it.',
      });
    }
    const path = virtualPath || inferPath(file.name, parsed.name);
    const key = path.toLowerCase();
    if (seenPaths.has(key)) {
      result.warnings.push({
        fileName: file.name,
        severity: 'warning',
        message: `A file with the path "${path}" was already imported; this copy was skipped.`,
      });
      result.skipped += 1;
      continue;
    }
    seenPaths.add(key);
    assetPaths.add(path);
    const summary = buildSummary(text);
    result.entities.push({
      id: newId(),
      fileName: safeFileName(file.name),
      path,
      raw: text,
      savedRaw: text,
      createdAt: now,
      updatedAt: now,
      summary,
      revisions: [],
    });
  }

  result.assetPaths = [...assetPaths].slice(0, MAX_ASSET_PATHS);
  return result;
}

export async function readFilesFromList(fileList: FileList | File[]): Promise<FileInput[]> {
  const files = Array.from(fileList);
  const error = limitError(files);
  if (error) throw new Error(error);
  const result: FileInput[] = [];
  for (const file of files) {
    const extension = file.name.toLowerCase().split('.').pop() ?? '';
    const isText = extension === 'txt';
    result.push({
      name: file.name,
      path:
        (file as File & { webkitRelativePath?: string }).webkitRelativePath ||
        normalizeVirtualPath(file.name),
      size: file.size,
      text: isText && file.size <= MAX_TEXT_FILE_BYTES ? await file.text() : undefined,
      blob: file,
    });
  }
  return result;
}

