import { encode } from 'fast-png';
import { resolveMove, type Analysis, type Rules } from './combat';
import type { Action } from './air';
import type { Bank } from './sprites';
function paletteFile(colors: number[][]) {
  if (!colors.length) throw Error('Empty palette');
  const palette = Array.from({ length: 256 }, (_, i) => colors[i] ?? [0, 0, 0, 255]);
  const data = Uint8Array.from(palette, (_, i) => i);
  return new Blob([new Uint8Array(encode({ data, channels: 1, width: 16, height: 16, depth: 8, palette }))], {
    type: 'image/png',
  });
}
export function prepare(
  info: Analysis,
  rules: Rules,
  actions: Action[],
  map: string[],
  bank: Bank,
  dir: string,
  notes: Set<string>,
) {
  const assets = new Map<string, Blob>(),
    commands = new Set<string>();
  const names = map.map((m) => m.trim().toLowerCase());
  let headers = '',
    damageFrames = 0,
    soundEvents = 0;
  for (const n of info.notes) notes.add(n);
  if (rules.mp) {
    if (!/^\d{1,5}$/.test(rules.mp)) throw Error('MP must be a whole number up to 99999.');
    headers += 'mp ' + rules.mp + '\n';
  }
  if (rules.chain.trim()) {
    const chain = rules.chain.trim().split(/[ ,]+/);
    if (chain.length > 12 || chain.some((n) => !/^([1-9]|1\d|20)$/.test(n) || !names.includes('attack' + n)))
      throw Error('Use up to 12 selected attack numbers in the attack chain.');
    headers += 'atchain ' + chain.join(' ') + '\n';
  }
  if (rules.palettes.length) {
    if (rules.palettes.length > 12) throw Error('Choose up to 12 alternate palettes.');
    const base = bank.sprites.get('0,0') ?? bank.sprites.values().next().value;
    if (!base) throw Error('A base sprite is needed for palette variants.');
    assets.set(dir + '/palette.png', paletteFile(base.read().palette));
    headers += 'palette ' + dir + '/palette.png\n';
    for (const [i, key] of rules.palettes.entries()) {
      const colors = info.colors.get(key);
      if (!colors) throw Error('Choose an available palette.');
      const path = dir + '/alt' + (i + 1) + '.png';
      assets.set(path, paletteFile(colors));
      headers += 'alternatepal ' + path + '\n';
    }
  }
  function clip(id: string, action?: number) {
    const wav = info.sounds.get(id);
    if (!wav) {
      notes.add('Action ' + action + ' • unavailable sound ' + id);
      return '';
    }
    const path = dir + '/snd_' + id.replace(',', '_') + '.wav';
    assets.set(path, wav);
    return path;
  }
  if (rules.sound === 'all') for (const key of info.sounds.keys()) clip(key);
  const results = actions.map((a, i) => {
    const name = names[i];
    if (!name) return;
    const edit = rules.edits[i] || {},
      move = resolveMove(info, a.id, edit);
    if (!move && info.moves.some((m) => m.action === a.id))
      notes.add('Action ' + a.id + ' has multiple states. Select a state to use CNS values.');
    if (move?.complex)
      notes.add('Action ' + a.id + ' • check conditional triggers, movement or effects manually.');
    const events = new Map<number, string>();
    if (rules.sound !== 'off') {
      const cues =
        edit.sound === undefined
          ? move?.cues || []
          : edit.sound
            ? [{ frame: (edit.frame ?? 1) - 1, id: edit.sound }]
            : [];
      for (const cue of cues) {
        if (!Number.isInteger(cue.frame) || cue.frame < 0 || cue.frame >= a.frames.length)
          throw Error('Check sound frame for ' + name);
        const path = clip(cue.id, a.id);
        if (!path) continue;
        if (events.has(cue.frame)) {
          notes.add(name + ' • kept the first sound at frame ' + (cue.frame + 1));
          continue;
        }
        events.set(cue.frame, '\tsound ' + path + '\n');
        soundEvents++;
      }
    }
    const special = /^freespecial(?:[1-9]|1\d|20)?$/.test(name);
    let start = '';
    if (special && move?.complex)
      notes.add(
        name +
          ' imports the animation and configured inputs. Recreate any movement or spawning logic separately.',
      );
    if (special && !edit.command?.trim()) notes.add(name + ' has no input command.');
    if (special && edit.command?.trim() && !a.frames.some((f) => f.attack.length))
      notes.add(name + ' has no attack boxes. Add a hitbox or implement its effect before play.');
    if (special && edit.command?.trim()) {
      const seq = edit.command.trim().toUpperCase().split(/\s+/).join(' ');
      if (!/^(?:(?:U|D|F|B) ){0,6}(?:A[234]?|J|S)$/.test(seq))
        throw Error(
          'Check the command for ' + name + '. Use directions followed by an attack, jump or special.',
        );
      if (commands.has(seq)) throw Error('Two moves use ' + seq + '. Choose distinct commands.');
      commands.add(seq);
      headers += 'com ' + seq + ' ' + name + '\n';
    }
    if (special && edit.cost) {
      if (!Number.isInteger(edit.cost) || edit.cost < 0 || edit.cost > 99999)
        throw Error('Invalid energy cost for ' + name);
      start += '\tenergycost ' + edit.cost + ' 1\n';
      if (Number(rules.mp) < edit.cost) notes.add(name + ' • energy cost exceeds configured MP.');
    }
    if (edit.damage && !/^\d{1,5}$/.test(edit.damage)) throw Error('Check damage for ' + name);
    return {
      start,
      events,
      attack: (frame: number, fallback: number) => {
        const hit = move?.hits.filter((h) => h.frame <= frame).sort((a, b) => b.frame - a.frame)[0];
        const damage = edit.damage ? +edit.damage : rules.damage ? hit?.damage : undefined;
        if (damage !== undefined) damageFrames++;
        const fx = edit.fx ?? hit?.fx;
        const path = rules.sound !== 'off' && fx ? clip(fx, a.id) : '';
        if (path) soundEvents++;
        return { damage: damage ?? fallback, fx: path ? '\thitfx ' + path + '\n' : '' };
      },
    };
  });
  return {
    assets,
    headers,
    results,
    summary: () => ({
      damageFrames,
      soundEvents,
      commands: commands.size,
      wavs: [...assets.keys()].filter((k) => k.endsWith('.wav')).length,
      palettes: rules.palettes.length,
    }),
  };
}
