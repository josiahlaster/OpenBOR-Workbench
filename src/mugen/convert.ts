import { prepare } from './emit';
import { emptyAnalysis, initialRules, type Analysis, type Rules } from './combat';
import { gamePath, initial, planModel, type Method } from '../core/creator';
import type { Project } from '../core/types';
import { rectangle, type Action, type Frame } from './air';
import { render, type Bank } from './sprites';
export const settings = {
  name: '',
  type: 'player',
  folder: 'data/chars',
  scale: 100,
  health: 100,
  speed: 10,
  damage: 10,
  method: 'draft' as Method,
  merge: true,
};
export function alignment(f: Frame, x: number, y: number, scale: number, merge: boolean) {
  const ox = x - Math.round(f.x * scale),
    oy = y - Math.round(f.y * scale);
  return {
    ox,
    oy,
    body: rectangle(f.body, ox, oy, scale, merge),
    attack: rectangle(f.attack, ox, oy, scale, merge),
  };
}
export async function convert(
  project: Project,
  actions: Action[],
  bank: Bank,
  map: string[],
  opts: typeof settings,
  info: Analysis = emptyAnalysis(),
  rules: Rules = initialRules,
) {
  const { type, health, speed, method, damage, merge } = opts,
    scale = opts.scale / 100;
  const name = opts.name.trim(),
    folder = opts.folder.trim().replaceAll('\\', '/').replace(/\/+$/, '');
  if (!/^[a-z0-9_-]+$/i.test(name) || !/^data(?:\/[a-z0-9_-]+)*$/i.test(folder))
    throw Error('Use a simple model name and a data folder path without spaces.');
  if (
    !(scale >= 0.01 && scale <= 8) ||
    ![health, speed, damage].every((x) => Number.isInteger(x) && x >= 0 && x <= 99999) ||
    !health
  )
    throw Error('Use a scale of 1–800%, positive health and nonnegative integer stats up to 99999.');
  const dir = folder.replace(/\/+$/, '') + '/' + name.toLowerCase();
  let raw = 'name ' + name + '\ntype ' + type + '\nhealth ' + health + '\nspeed ' + speed + '\ngfxshadow 1\n';
  const seen = new Set<string>(),
    notes = new Set(bank.warnings),
    missing = new Set<string>(),
    assets: { path: string; blob: Blob }[] = [];
  const paths = new Set(project.assetPaths.map((p) => gamePath(p).toLowerCase()));
  const extras = prepare(info, rules, actions, map, bank, dir, notes);
  raw += extras.headers;
  const cache = new Map<string, { x: number; y: number }>();
  let boxes = 0,
    frames = 0,
    holds = 0,
    bytes = 0;
  for (const [idx, a] of actions.entries()) {
    const anim = map[idx]?.trim().toLowerCase();
    if (!anim) continue;
    if (!/^[a-z][a-z0-9_]*$/.test(anim) || seen.has(anim))
      throw Error('Use a unique animation name for action ' + a.id + ' (' + anim + ').');
    if (!a.frames.length) throw Error('Action ' + a.id + ' has no readable frames.');
    seen.add(anim);
    a.warnings.forEach((w) => notes.add(w));
    const loop =
      a.loop !== undefined && a.loop < a.frames.length
        ? '1 ' + a.loop
        : ['idle', 'walk', 'run', 'backwalk'].includes(anim)
          ? '1'
          : '0';
    raw += '\nanim ' + anim + '\n\tloop ' + loop + '\n';
    let elapsed = 0,
      spent = 0,
      body = false,
      attack = false;
    const move = extras.results[idx]!;
    raw += move.start;
    for (const [frameIndex, f] of a.frames.entries()) {
      const blank = f.id.startsWith('-1,');
      const path = dir + '/' + (blank ? 'blank' : 's' + f.id.replace(',', '_') + f.flip) + '.png';
      if (paths.has(path.toLowerCase())) throw Error('Sprite path already exists • ' + path);
      if (!cache.has(path)) {
        const sprite = bank.sprites.get(f.id);
        try {
          if (!sprite && !blank) throw Error('missing sprite');
          const image = render(
            blank
              ? {
                  x: 0,
                  y: 0,
                  read: () => ({ w: 1, h: 1, data: new Uint8Array(1), palette: [[255, 0, 255, 0]] }),
                }
              : sprite!,
            scale,
            f.flip,
          );
          assets.push({ path, blob: image.blob });
          bytes += image.blob.size;
          cache.set(path, { x: image.x, y: image.y });
        } catch (e) {
          missing.add(f.id + ' • ' + (e instanceof Error ? e.message : 'unreadable'));
          cache.set(path, { x: 0, y: 0 });
        }
        if (bytes > 512 * 1024 * 1024) throw Error('Select fewer actions or reduce the sprite scale.');
      }
      const axis = cache.get(path)!;
      const pos = alignment(f, axis.x, axis.y, scale, merge);
      boxes += Number(f.body.length > 1) + Number(f.attack.length > 1);
      elapsed += (Math.max(0, f.ticks) * 100) / 60;
      const delay = f.ticks < 0 ? -1 : Math.max(1, Math.round(elapsed) - spent);
      if (f.ticks < 0) holds++;
      else spent += delay;
      if (!f.ticks) notes.add('Zero-tick frames use the minimum one-centisecond delay.');
      raw += '\tdelay ' + delay + '\n\toffset ' + pos.ox + ' ' + pos.oy + '\n';
      if (pos.body) raw += '\tbbox ' + pos.body.join(' ') + '\n';
      else if (body) raw += '\tbbox none\n';
      raw += move.events.get(frameIndex) ?? '';
      if (pos.attack) {
        const hit = move.attack(frameIndex, damage);
        raw += hit.fx + '\tattack ' + pos.attack.join(' ') + ' ' + hit.damage + ' 0\n';
      } else if (attack) raw += '\tattack none\n';
      body = !!pos.body;
      attack = !!pos.attack;
      raw += '\tframe ' + path + '\n';
      if (++frames % 25 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }
  if (!seen.size) throw Error('Assign at least one animation.');
  // Hit sounds are resolved while emitting attack frames. Collect the assets afterward.
  for (const [path, blob] of extras.assets) {
    if (paths.has(path.toLowerCase())) throw Error('Asset already exists • ' + path);
    assets.push({ path, blob });
  }
  const plan = planModel(
    { ...project, assetPaths: [...project.assetPaths, ...assets.map((i) => i.path)] },
    raw,
    { ...initial(raw), sprite: 'original', name, folder, method },
  );
  if (plan.errors.length) throw Error(plan.errors.join(' '));
  if ([...seen].some((n) => n.startsWith('mugen_'))) {
    notes.add(
      'Temporary mugen_ names preserve unmapped actions. Replace or remove them before registration.',
    );
    if (method !== 'draft') plan.errors.push('Choose Draft for temporary animation names.');
  }
  if (missing.size && method !== 'draft')
    plan.errors.push('Choose Draft or deselect actions with unresolved sprites.');
  if (assets.length && bank.version === 'Loose images')
    notes.add('Verify sprite axes and transparency before playtesting.');
  if (holds) notes.add(holds + ' indefinite frames use delay -1. Check state transitions in playtest.');
  for (const n of ['idle', 'walk', 'pain', 'fall', 'rise', 'attack1'])
    if (!seen.has(n)) notes.add('No ' + n + ' animation assigned.');
  return {
    ...extras.summary(),
    spriteCount: assets.length - extras.assets.size,
    plan,
    assets,
    notes: [...notes],
    missing: [...missing],
    boxes,
    frames,
    count: seen.size,
  };
}
