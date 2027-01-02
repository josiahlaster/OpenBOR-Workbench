import { setHeaderField } from './editor';
import { parseModel, isLevelModel } from './parser';
import { generateModelsManifest, parseModelsManifest } from './modelsManifest';
import { newId } from './importer';
import { buildSummary } from './summary';
import { validateModel } from './validation';
import type { Project, ProjectEntity } from './types';

export type Method = 'know' | 'load' | 'draft';
export const methodHelp = {
  know: 'Register in models.txt. OpenBOR can load this model when requested.',
  load: 'Register in models.txt and load at startup. A broken model may stop the game.',
  draft: 'Leave out of models.txt. Register before spawning or referencing this model.',
};
export interface Template {
  title: string;
  source: string;
  description: string;
}
export interface Options {
  name: string;
  folder: string;
  filename: string;
  named: boolean;
  type: string;
  health: string;
  speed: string;
  animations: string[];
  method: Method;
  sprite: 'placeholder' | 'upload' | 'existing' | 'original';
  image: string;
  damage: string;
}
export function gamePath(path: string) {
  const parts = path
    .replaceAll('\\', '/')
    .split('/')
    .filter((p) => p && p !== '.');
  const start = parts.findIndex((p) => p.toLowerCase() === 'data');
  return 'data/' + parts.slice(start + 1).join('/');
}
const key = (s: string) => gamePath(s).toLowerCase();
const valid = /^[a-z0-9_-]+$/i;
export const animationChoices = [
  'idle',
  'pain',
  'walk',
  'attack1',
  'fall',
  'rise',
  'jump',
  'jumpattack',
  'run',
  'block',
  'special',
  'freespecial',
  'death',
];
export function initial(source: string): Options {
  const model = parseModel(source);
  const get = (k: string) => model.header.find((e) => e.key === k)?.args[0] ?? '';
  return {
    name: '',
    folder: 'data/chars',
    filename: '',
    named: true,
    type: model.type || 'none',
    health: get('health'),
    speed: get('speed'),
    method: 'know',
    damage: '',
    animations: model.animations.map((a) => a.name.toLowerCase()),
    sprite:
      source.includes('%Sprite') || source.includes('%Data%Name/00.png') || !model.animations.length
        ? 'placeholder'
        : 'original',
    image: '',
  };
}
export function registration(project: Project, entity: ProjectEntity): Method {
  if (project.modelsFile === null) return entity.registration ?? 'load';
  return (
    parseModelsManifest(project.modelsFile).entries.find((e) => key(e.path) === key(entity.path))?.command ??
    'draft'
  );
}
export function setMethod(project: Project, entity: ProjectEntity, method: Method): Project {
  if(method!=='draft' && /^\s*anim\s+mugen_/im.test(entity.raw)) throw Error('Rename or remove temporary mugen_ animations before registration.');
  const path = gamePath(entity.path),
    name = entity.summary.name || '';
  if (!valid.test(name) || /\s|#/.test(path)) throw Error('Use a model name and path without spaces or #.');
  const base = project.modelsFile ?? generateModelsManifest(project.entities);
  const entries = parseModelsManifest(base).entries;
  const matches = entries.filter((e) => key(e.path) === key(path));
  if (
    matches.length > 1 ||
    entries.some((e) => key(e.path) !== key(path) && e.name.toLowerCase() === name.toLowerCase())
  )
    throw Error('Resolve conflicting entries in models.txt first.');
  let text = base;
  if (matches.length) {
    const lines = base.split(/(\r\n|\n|\r)/);
    const index = matches[0].line * 2;
    if (method === 'draft') lines.splice(index, 2);
    else lines[index] = lines[index].replace(/^(\s*)(?:load|know)\b/i, '$1' + method);
    text = lines.join('');
  } else if (method !== 'draft') {
    const eol = base.includes('\r\n') ? '\r\n' : '\n';
    text = base + (base && !/[\r\n]$/.test(base) ? eol : '') + method + ' ' + name + ' ' + path + eol;
  }
  return {
    ...project,
    modelsFile: text,
    updatedAt: Date.now(),
    entities: project.entities.map((e) => (e.id === entity.id ? { ...e, registration: method } : e)),
  };
}

export function planModel(project: Project, source: string, o: Options) {
  const base = o.filename.trim().replace(/\.txt$/i, '') || o.name.trim().toLowerCase();
  const root = o.folder.trim().replaceAll('\\', '/').replace(/\/+$/, '');
  const name = o.name.trim();
  const dir = root + (o.named ? '/' + base : '');
  const path = dir + '/' + base + '.txt';
  const errors: string[] = [],
    notes: string[] = [];
  if (!valid.test(name)) errors.push('Use letters, numbers, underscores or hyphens for the model name.');
  if (!valid.test(base) || /^(?:models|levels|video|menu)$/i.test(base))
    errors.push('Choose a simple, non-reserved file name.');
  if (!/^data(?:\/[\w-]+)*$/i.test(root))
    errors.push('Start the directory with data and use simple folder names.');
  if (!valid.test(o.type)) errors.push('Choose an entity type.');
  const entries = parseModelsManifest(project.modelsFile ?? '').entries;
  if (
    project.entities.some((e) => e.summary.name?.toLowerCase() === name.toLowerCase()) ||
    entries.some((e) => e.name.toLowerCase() === name.toLowerCase())
  )
    errors.push('This model name is already in the project or models.txt.');
  const paths = new Set([...project.assetPaths, ...project.entities.map((e) => e.path)].map(key));
  if (paths.has(key(path)) || entries.some((e) => key(e.path) === key(path)))
    errors.push('This output path is already in use.');
  const ext = o.sprite === 'upload' ? o.image.split('.').pop()?.toLowerCase() : 'png';
  const sprite = o.sprite === 'existing' ? gamePath(o.image) : dir + '/00.' + ext;
  if (o.sprite === 'upload' && !/\.(png|gif|bmp)$/i.test(o.image))
    errors.push('Choose a PNG, GIF or BMP sprite.');
  if (o.sprite === 'existing' && (!/\.(png|gif|bmp)$/i.test(o.image) || !paths.has(key(sprite)) || /\s|#/.test(sprite)))
    errors.push('Choose an existing sprite with a usable path.');
  const original = parseModel(source);
  const chosen = new Set(o.animations);
  const adding = o.animations.filter((a) => !original.animations.some((b) => b.name.toLowerCase() === a));
  if (adding.some((a) => !valid.test(a))) errors.push('Use a simple animation name.');
  const lines = original.lines.slice();
  for (const anim of original.animations.slice().reverse()) {
    if (!chosen.has(anim.name.toLowerCase())) lines.splice(anim.line, anim.endLine - anim.line);
  }
  let raw = lines.map((l) => l.text + l.eol).join('');
  const fallback =
    o.sprite === 'original'
      ? original.animations.flatMap((a) => a.frames).find((f) => f.image)?.image || 'none'
      : sprite;
  const bodyBox = ['player', 'enemy', 'npc'].includes(o.type) ? '\tbbox 42 14 24 85\n' : '';
  for (const anim of adding)
    raw +=
      '\n\nanim ' +
      anim +
      '\n\tloop ' +
      (['idle', 'walk', 'run'].includes(anim) ? 1 : 0) +
      '\n\tdelay 7\n\toffset 52 98\n' +
      bodyBox +
      '\tframe ' +
      fallback +
      '\n';
  if (o.sprite !== 'original') {
    raw = raw.replaceAll('%Data%Name/00.png', sprite).replaceAll('%Sprite', sprite);
    if (!source.includes('%Data%Name/00.png') && !source.includes('%Sprite')) {
      raw = parseModel(raw)
        .lines.map(
          (l) =>
            (l.command === 'frame' && !l.inScript
              ? l.text.replace(/^(\s*frame\s+)\S+/i, () => '\tframe ' + sprite)
              : l.text) + l.eol,
        )
        .join('');
    }
  }
  raw = raw
    .replaceAll('%FullName', name)
    .replaceAll('%Data%Name', dir)
    .replaceAll('%Name', base)
    .replaceAll('%Data', root + '/');
  if (raw.includes('%Sprite')) errors.push('Choose an image for the %Sprite placeholder.');
  for (const [field, value] of Object.entries({ name, type: o.type, health: o.health, speed: o.speed })) {
    if (field === 'health' || field === 'speed') {
      if (value && !/^\d+(?:\.\d+)?$/.test(value)) errors.push('Enter a positive number for ' + field + '.');
      if (!value && !original.header.some((h) => h.key === field)) continue;
    }
    raw = setHeaderField(raw, field, value ? [value] : null);
  }
  if (o.damage) {
    if (!/^\d+$/.test(o.damage)) errors.push('Attack damage must be a whole number.');
    const model = parseModel(raw);
    const targets = model.animations.filter(
      (a) => /^attack1?$/i.test(a.name) && a.frames.length && !a.frames.some((f) => f.attack),
    );
    if (!targets.length) notes.push('No empty attack or attack1 animation to receive the starter hitbox.');
    const at = new Set(targets.map((a) => a.frames[0].line));
    raw = model.lines
      .map((l) => (at.has(l.index) ? '\tattack 60 32 28 20 ' + o.damage + ' 0\n' : '') + l.text + l.eol)
      .join('');
  }
  const parsed = parseModel(raw);
  if (isLevelModel(parsed) || parsed.name !== name || parsed.type?.toLowerCase() !== o.type.toLowerCase())
    errors.push('Check that the template defines a model with a valid name and type.');
  const refs = [
    ...new Set(
      parsed.animations
        .flatMap((a) => a.frames.map((f) => f.image))
        .filter((v): v is string => !!v && v !== 'none'),
    ),
  ];
  let asset = '';
  if (['upload', 'placeholder'].includes(o.sprite) && refs.includes(sprite)) {
    asset = sprite;
    if (paths.has(key(asset)))
      errors.push('That sprite already exists. Choose Existing or change the output folder.');
  }
  if (
    o.sprite === 'original' &&
    refs.includes('data/chars/misc/empty.gif') &&
    !paths.has('data/chars/misc/empty.gif')
  )
    asset = 'data/chars/misc/empty.gif';
  if (asset) paths.add(key(asset));
  if (!parsed.animations.length) notes.push('No animations yet. Use Draft while building this model.');
  if (/\bhitflash\s+fbubb\b/i.test(raw) && !entries.some((e) => e.name.toLowerCase() === 'fbubb'))
    notes.push('This template uses hitflash fbubb. Register fbubb or replace it before play.');
  if (/openborconstant\s*\(\s*"PLAYER_(?:MIN|MAX)_Z"/i.test(raw))
    notes.push('Automatic compatibility will adapt player depth constants during Play.');
  for (const ref of refs) if (!paths.has(key(ref))) notes.push('Missing sprite • ' + ref);
  const findings = validateModel(parsed);
  const registrationLine = o.method === 'draft' ? '' : o.method + ' ' + name + ' ' + path;
  return { raw, path, asset, refs, errors, notes, findings, registrationLine, method: o.method, parsed };
}
export type Plan = ReturnType<typeof planModel>;
export function addModel(project: Project, plan: Plan) {
  if (plan.errors.length) throw Error(plan.errors[0]);
  const { raw, path, asset, method } = plan;
  const stamp = Date.now();
  const entity: ProjectEntity = {
    id: newId(),
    path,
    fileName: path.split('/').pop()!,
    raw,
    savedRaw: raw,
    summary: buildSummary(raw),
    registration: method,
    createdAt: stamp,
    updatedAt: stamp,
    revisions: [{ id: newId(), savedAt: stamp, label: 'Created model', raw, stats: plan.parsed.stats }],
  };
  const next = setMethod(project, entity, method);
  next.entities.push(entity);
  next.assetPaths = [...new Set([...project.assetPaths, path, ...(asset ? [asset] : [])])];
  next.lastOpenedEntityId = entity.id;
  return { next, entity };
}
