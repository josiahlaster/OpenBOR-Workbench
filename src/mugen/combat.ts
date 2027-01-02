import type { Files } from './files';
import type { Action } from './air';
import { readSnd } from './sound';
import { actPalette, type Bank } from './sprites';
export type Cue = { frame: number; id: string };
export type Hit = { frame: number; damage?: number; fx?: string };
export type Move = {
  state: number;
  action: number;
  hits: Hit[];
  cues: Cue[];
  cost: number;
  complex: boolean;
};
export type Binding = { state: number; action: number; name: string; input: string; keys: string };
export type Analysis = {
  stats: Record<string, number>;
  moves: Move[];
  bindings: Binding[];
  sounds: Map<string, Blob>;
  colors: Map<string, number[][]>;
  notes: string[];
};
export type Edit = {
  state?: number;
  damage?: string;
  sound?: string;
  frame?: number;
  fx?: string;
  command?: string;
  cost?: number;
};
export type Rules = {
  damage: boolean;
  sound: 'off' | 'used' | 'all';
  mp: string;
  chain: string;
  palettes: string[];
  edits: Record<number, Edit>;
};
export const initialRules: Rules = {
  damage: true,
  sound: 'used',
  mp: '',
  chain: '',
  palettes: [],
  edits: {},
};
export const emptyAnalysis = (): Analysis => ({
  stats: {},
  moves: [],
  bindings: [],
  sounds: new Map(),
  colors: new Map(),
  notes: [],
});
const unquote = (s: string) => s.replace(/^"|"$/g, '');
function sections(text: string) {
  const rows: { title: string; values: Record<string, string>; lines: string[] }[] = [];
  for (const line of text.split(/\r\n?|\n/)) {
    const s = line.split(';')[0].trim();
    if (!s) continue;
    const title = s.match(/^\[([^\]]+)\]/);
    if (title) {
      rows.push({ title: title[1].trim().toLowerCase(), values: Object.create(null), lines: [] });
      continue;
    }
    const row = rows.at(-1),
      p = s.indexOf('=');
    if (row && p > 0) {
      row.values[s.slice(0, p).trim().toLowerCase()] = s.slice(p + 1).trim();
      row.lines.push(s);
    }
  }
  return rows;
}
export function translate(input: string) {
  const buttons: Record<string, string> = { a: 'A', b: 'A2', c: 'A3', x: 'A4', y: 'S', z: 'J' };
  const tokens = input.split(',').map((s) => s.trim().replace(/^~\d*/, ''));
  const end = buttons[tokens.pop() || ''];
  if (!end || typeof end !== 'string') return '';
  const out: string[] = [];
  for (const t of tokens) {
    if (!/^(?:[DU][FB]?|[FB])$/.test(t)) return '';
    if (t.length === 2) {
      if (!out.length || out.at(-1) !== t[0]) return '';
      continue;
    }
    out.push(t);
  }
  return [...out, end].join(' ');
}
const idPair = (s: string = '', required = false) => {
  const pair = s.match(/^(s)?\s*(\d+)\s*,\s*(\d+)$/i);
  return pair && (!required || pair[1]) ? +pair[2] + ',' + +pair[3] : '';
};
export function analyze(texts: string[], actions: Action[]) {
  const info = emptyAnalysis(),
    cmd = new Map<string, string[]>(),
    routes: { name: string; state: number }[] = [];
  const byId = new Map(actions.map((a) => [a.id, a]));
  for (const text of texts) {
    let move: Move | undefined;
    for (const { title, values: v, lines } of sections(text)) {
      if (['data', 'velocity', 'size'].includes(title)) {
        for (const k of ['life', 'power', 'attack', 'defence', 'walk.fwd', 'run.fwd', 'xscale', 'yscale']) {
          const n = Number(v[k]?.split(',')[0]);
          if (Number.isFinite(n) && info.stats[k] === undefined) info.stats[k] = n;
        }
      }
      if (title === 'command' && v.name && v.command) {
        const name = unquote(v.name).toLowerCase();
        cmd.set(name, [...(cmd.get(name) || []), v.command]);
        continue;
      }
      const head = title.match(/^statedef\s+(-?\d+)/);
      if (head) {
        move = undefined;
        if (!/^\d+$/.test(v.anim) || !byId.has(+v.anim)) continue;
        move = {
          state: +head[1],
          action: +v.anim,
          hits: [],
          cues: [],
          cost: /^-\d+$/.test(v.poweradd) ? -Number(v.poweradd) : 0,
          complex: false,
        };
        info.moves.push(move);
        continue;
      }
      if (!/^state\s/.test(title)) continue;
      const type = v.type?.toLowerCase();
      if (type === 'changestate' && /^\d+$/.test(v.value))
        for (const l of lines) {
          const key = l.match(/\bcommand\s*=\s*"([^"]+)"/i);
          if (key) routes.push({ state: +v.value, name: key[1].toLowerCase() });
        }
      if (!move) continue;
      if (
        ['helper', 'projectile', 'targetbind', 'changeanim', 'explod', 'velset', 'veladd', 'posadd'].includes(
          type,
        )
      )
        move.complex = true;
      if (type !== 'playsnd' && type !== 'hitdef') continue;
      const trigger = v.trigger1 || '',
        element = trigger.match(/^animelem\s*=\s*(\d+)$/i),
        time = trigger.match(/^time\s*=\s*(\d+)$/i);
      const frames = byId.get(move.action)!.frames;
      let frame = element ? +element[1] - 1 : 0;
      if (time) {
        let ticks = +time[1];
        while (frame + 1 < frames.length && frames[frame].ticks >= 0 && ticks >= frames[frame].ticks) {
          ticks -= frames[frame].ticks;
          frame++;
        }
      }
      if (
        (!element && !time && trigger !== '1') ||
        frame >= frames.length ||
        frame < 0 ||
        lines.filter((l) => /^trigger/i.test(l)).length > 1
      ) {
        move.complex = true;
        if (type === 'playsnd') continue;
        frame = 0;
      }
      if (type === 'playsnd') {
        const id = idPair(v.value);
        if (id) move.cues.push({ id, frame });
        else move.complex = true;
      } else {
        const val = v.damage?.split(',')[0].trim();
        const damage = val && /^\d+$/.test(val) ? Number(val) : undefined;
        if (damage === undefined) move.complex = true;
        move.hits.push({ frame, damage, fx: idPair(v.hitsound, true) });
      }
    }
  }
  for (const { name, state } of routes) {
    const move = info.moves.find((m) => m.state === state);
    if (!move) continue;
    for (const input of cmd.get(name) || [])
      if (!info.bindings.some((b) => b.input === input && b.state === state))
        info.bindings.push({ name, state, action: move.action, input, keys: translate(input) });
  }
  return info;
}
export function resolveMove(info: Analysis, action: number, edit: Edit = {}) {
  const list = info.moves.filter((m) => m.action === action);
  if (edit.state !== undefined) return list.find((m) => m.state === edit.state);
  return list.find((m) => m.state === action) ?? (list.length === 1 ? list[0] : undefined);
}
export async function companions(
  files: Files,
  selection: { air: string; def: string; act: string },
  actions: Action[],
  bank: Bank,
) {
  const base = selection.def || selection.air,
    dir = base.slice(0, base.lastIndexOf('/') + 1);
  const keys = [...files.keys()];
  const def = (await files.get(selection.def)?.text()) || '';
  const refs = sections(def).find((s) => s.title === 'files')?.values || {};
  const notes: string[] = [];
  function locate(name: string) {
    const rel = unquote(name).replaceAll('\\', '/').replace(/^\.\//, '');
    const full = (dir + rel).toLowerCase();
    return (
      keys.find((k) => k.toLowerCase() === full) ?? keys.find((k) => k.toLowerCase() === rel.toLowerCase())
    );
  }
  const find = (ext: string) =>
    refs[ext]
      ? locate(refs[ext])
      : (locate(
          selection.air
            .split('/')
            .pop()!
            .replace(/\.air$/i, '.' + ext),
        ) ??
        (keys.filter((k) => k.toLowerCase().endsWith('.' + ext)).length === 1
          ? keys.find((k) => k.toLowerCase().endsWith('.' + ext))
          : undefined));
  const sources = new Set([find('cns'), find('cmd')]);
  for (const extension of ['cns', 'cmd'])
    if (refs[extension] && !find(extension)) notes.push('Missing ' + refs[extension]);
  for (const [key, name] of Object.entries(refs))
    if (/^st\d*$/.test(key)) {
      const path = locate(name as string);
      if (path) sources.add(path);
      else notes.push('Missing state file ' + name);
    }
  if (!selection.def)
    for (const k of keys)
      if (k.slice(0, k.lastIndexOf('/') + 1) === dir && /\.(cns|st)$/i.test(k)) sources.add(k);
  const texts: string[] = [];
  for (const path of sources) if (path) texts.push(await files.get(path)!.text());
  const info = analyze(texts, actions);
  info.notes.push(...notes);
  const sound = refs.sound ? locate(refs.sound) : find('snd');
  if (sound)
    try {
      info.sounds = readSnd(new Uint8Array(await files.get(sound)!.arrayBuffer()), info.notes);
    } catch {
      info.notes.push('Could not decode ' + sound);
    }
  else if (refs.sound) info.notes.push('Missing sound bank ' + refs.sound);
  if (bank.version === 'SFF v1')
    for (const path of keys.filter((k) => /\.act$/i.test(k) && k.startsWith(dir))) {
      try {
        info.colors.set(path, actPalette(new Uint8Array(await files.get(path)!.arrayBuffer())));
      } catch {
        info.notes.push('Invalid palette ' + path);
      }
    }
  for (const [label, colors] of bank.variants || []) info.colors.set(label, colors);
  return info;
}
