import { zipSync } from 'fflate';
import { generateModelsManifest } from '../core/modelsManifest';
import type { Project } from '../core/types';
import { storage } from '../storage/db';

/** Bundled OpenBOR WebAssembly loader, served from `public/openbor-wasm`. */
export const PLAYTEST_LOADER_PATH = `${import.meta.env.BASE_URL}openbor-wasm/game.html`;

/**
 * Map an imported virtual path (for example `mygame/data/chars/angel/duck1.gif`) to the path the
 * engine reads from its game root (`data/chars/angel/duck1.gif`). Paths without a `data` folder
 * are placed under `data/`.
 */
export function enginePathFor(virtualPath: string): string {
  const segments = virtualPath
    .replace(/\\/g, '/')
    .split('/')
    .filter((segment) => segment && segment !== '.');
  const dataIndex = segments.findIndex((segment) => segment.toLowerCase() === 'data');
  if (dataIndex >= 0) return segments.slice(dataIndex).join('/');
  return `data/${segments.join('/')}`;
}

const ENGINE_FILE_PATTERN = /\.(txt|gif|png|bmp|pcx|wav|ogg|mp3|mod|it|xm|s3m)$/i;

/**
 * Model and level files name other files with the casing the author used, and the engine opens
 * those names exactly. When a referenced name differs only by case from a stored file, write a copy
 * under the referenced name as well.
 */
function addReferencedNameCopies(files: Record<string, Uint8Array>, texts: string[]): void {
  for (const text of texts) {
    for (const token of text.split(/[\s"]+/)) {
      const name = token.replace(/\\/g, '/').replace(/^\.\//, '').replace(/[,;]+$/, '');
      if (!name.includes('/') && !ENGINE_FILE_PATTERN.test(name)) continue;
      const lower = name.toLowerCase();
      if (name !== lower && files[lower] && !files[name]) files[name] = files[lower];
    }
  }
}

/** Legacy ZIP helper for small projects. Browser Play bypasses this in-memory archive. */
export async function buildProjectZip(
  project: Project,
  unsavedText: Record<string, string> = {},
): Promise<Uint8Array> {
  const encoder = new TextEncoder();
  const files: Record<string, Uint8Array> = {};
  const texts: string[] = [];

  for (const entity of project.entities) {
    const raw = unsavedText[entity.id] ?? entity.raw;
    files[enginePathFor(entity.path)] = encoder.encode(raw);
    texts.push(raw);
  }

  const modelsText = project.modelsFile ?? generateModelsManifest(project.entities);
  files['data/models.txt'] = encoder.encode(modelsText);
  texts.push(modelsText);

  const assets = await storage.listAssets(project.id);
  for (const asset of assets) {
    const target = enginePathFor(asset.path);
    if (files[target]) continue;
    files[target] = new Uint8Array(await asset.blob.arrayBuffer());
  }

  // Native OpenBOR ignores case on Windows, but the browser file system does not. Add a lowercase
  // copy of each path so references written in lowercase (such as data/levels.txt) still resolve.
  for (const path of Object.keys(files)) {
    const lower = path.toLowerCase();
    if (lower !== path && !files[lower]) files[lower] = files[path];
  }
  addReferencedNameCopies(files, texts);

  // The engine's loader only creates folders from explicit directory entries (names ending in /),
  // so every parent folder of a file needs one or the file cannot be written.
  const folders = new Set<string>();
  for (const path of Object.keys(files)) {
    const parts = path.split('/');
    for (let depth = 1; depth < parts.length; depth += 1) folders.add(`${parts.slice(0, depth).join('/')}/`);
  }
  for (const folder of folders) files[folder] = new Uint8Array(0);

  // Images and sounds are already compressed, so storing entries skips a slow pass in both the
  // workbench and the engine's unzip step.
  return zipSync(files, { level: 0 });
}

/** Send live text only. Game assets stay in IndexedDB until the engine is ready. */
export async function playProjectInBrowser(
  project: Project,
  unsavedText: Record<string, string> = {},
): Promise<void> {
  const key = crypto.randomUUID();
  const channel = new BroadcastChannel('openbor-' + key);
  const timer = window.setTimeout(() => channel.close(), 60000);
  channel.onmessage = ({ data }) => {
    if (data !== 'ready') return;
    const files = project.entities.map(entity => ({
      path: enginePathFor(entity.path),
      text: unsavedText[entity.id] ?? entity.raw,
    }));
    files.push({path: 'data/models.txt', text: project.modelsFile ?? generateModelsManifest(project.entities)});
    channel.postMessage({ projectId: project.id, files });
    window.clearTimeout(timer);
    channel.close();
  };
  const params = new URLSearchParams({ playtest: key, title: project.name });
  if (!window.open(`${PLAYTEST_LOADER_PATH}?${params}`, '_blank')) {
    window.clearTimeout(timer);
    channel.close();
    throw new Error('Allow pop-ups for Workbench to open the playtest.');
  }
}
