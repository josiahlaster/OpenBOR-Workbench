import { zipSync, strToU8 } from 'fflate';
import { gamePath, registration, type Template } from '../core/creator';
import { storage } from '../storage/db';
import type { Project, ProjectEntity } from '../core/types';
import { parseModel } from '../core/parser';
import player from '../templates/playerminimum.txt?raw';
import enemy from '../templates/enemyminimum.txt?raw';
import npc from '../templates/npcfollower.txt?raw';
import obstacle from '../templates/obstacledecoration.txt?raw';
import projectile from '../templates/projectile.txt?raw';
import effect from '../templates/effect.txt?raw';

export const presets: Template[] = [
  { title: 'Player', description: 'Six starter animations for a playable character.', source: player },
  { title: 'Enemy', description: 'Six animations for an opponent.', source: enemy },
  { title: 'NPC follower', description: 'An ally with chase behavior and 11 animations.', source: npc },
  { title: 'Obstacle', description: 'A stationary decoration with an idle frame.', source: obstacle },
  {
    title: 'Projectile',
    description: 'A visual starting point. Add launch and damage logic.',
    source: projectile,
  },
  { title: 'Effect', description: 'A scripted parent scaling effect using an empty GIF.', source: effect },
  { title: 'Blank', description: 'Start with only a name and type.', source: 'name %FullName\ntype none\n' },
];
const templateKey = 'obw.templates.v1';
export function customTemplates(): Template[] {
  const list = JSON.parse(localStorage.getItem(templateKey) ?? '[]');
  return Array.isArray(list)
    ? list.filter((t) => typeof t?.title === 'string' && typeof t?.source === 'string')
    : [];
}
export function persistTemplates(list: Template[]) {
  localStorage.setItem(templateKey, JSON.stringify(list));
}
type Picker = Window & {
  showDirectoryPicker?: (options: { mode: 'readwrite' }) => Promise<FileSystemDirectoryHandle>;
};
export function folderSupported() {
  return typeof (window as Picker).showDirectoryPicker === 'function';
}
export async function modelArchive(project: Project, entity: ProjectEntity, local = false) {
  const root = local ? await (window as Picker).showDirectoryPicker!({ mode: 'readwrite' }) : null;
  const files: Record<string, Uint8Array> = Object.create(null);
  const safe = (path: string) => {
    const data = gamePath(path);
    if (data.split('/').some((part) => !part || part === '..' || part.includes(':') || part.includes('\0')))
      throw Error('Unsafe archive path.');
    return data;
  };
  const path = safe(entity.path);
  files[path] = strToU8(entity.raw);
  const method = registration(project, entity);
  const parsed = parseModel(entity.raw);
  const wanted = new Set(
    parsed.animations
      .flatMap((a) => a.frames.map((f) => f.image))
      .filter((v): v is string => !!v && v !== 'none')
      .map((v) => gamePath(v).toLowerCase()),
  );
  for (const path of entity.generatedSprites??[]) wanted.add(gamePath(path).toLowerCase());
  for (const header of parsed.header)
    if (header.key.startsWith('icon') && header.args[0]) wanted.add(gamePath(header.args[0]).toLowerCase());
  const folder = path.slice(0, path.lastIndexOf('/') + 1);
  const ownFolder =
    folder.split('/').length > 3 &&
    folder.split('/').at(-2)?.toLowerCase() === entity.fileName.replace(/\.txt$/i, '').toLowerCase();
  for (const asset of await storage.listAssets(project.id)) {
    const target = gamePath(asset.path);
    if (!wanted.has(target.toLowerCase()) && !(ownFolder && target.startsWith(folder))) continue;
    if (target.toLowerCase() === path.toLowerCase()) continue;
    files[safe(target)] = new Uint8Array(await asset.blob.arrayBuffer());
    wanted.delete(target.toLowerCase());
  }
  const instructions =
    method === 'draft'
      ? 'Draft. Leave unregistered until ready.'
      : 'Add this line to data/models.txt if absent:\n' + method + ' ' + parsed.name + ' ' + path;
  files['README-model.txt'] = strToU8(
    instructions +
      '\nCopy the data folder into your game. Check external scripts, sounds and model dependencies.\n' +
      [...wanted].map((s) => 'Missing image: ' + s).join('\n'),
  );
  if (root) {
    // Only create a new export folder. Never replace the desktop project's models.txt.
    const name = entity.fileName.replace(/\.txt$/i, '') + '-export';
    if (!/^[\w-]+$/.test(name)) throw Error('Use a simple model file name for directory export.');
    try {
      await root.getDirectoryHandle(name);
      throw Error(name + ' already exists. Choose another location.');
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'NotFoundError')) throw e;
    }
    const output = await root.getDirectoryHandle(name, { create: true });
    for (const [path, data] of Object.entries(files)) {
      const parts = path.split('/');
      const leaf = parts.pop()!;
      let current = output;
      for (const dir of parts) current = await current.getDirectoryHandle(dir, { create: true });
      const handle = await current.getFileHandle(leaf, { create: true });
      const writer = await handle.createWritable();
      await writer.write(new Uint8Array(data));
      await writer.close();
    }
    return;
  }
  const url = URL.createObjectURL(
    new Blob([new Uint8Array(zipSync(files, { level: 0 }))], { type: 'application/zip' }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = entity.fileName.replace(/\.txt$/i, '') + '.zip';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
