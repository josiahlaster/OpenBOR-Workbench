export type Box = [number, number, number, number];
export interface Frame {
  id: string;
  x: number;
  y: number;
  ticks: number;
  flip: string;
  body: Box[];
  attack: Box[];
}
export interface Action {
  id: number;
  frames: Frame[];
  loop?: number;
  warnings: string[];
}
export const suggested: Record<number, string> = {
  0: 'idle',
  11: 'duck',
  20: 'walk',
  21: 'backwalk',
  41: 'jump',
  100: 'run',
  120: 'block',
  200: 'attack1',
  210: 'attack2',
  220: 'attack3',
  230: 'attack4',
  600: 'jumpattack',
  5000: 'pain',
  5050: 'fall',
  5120: 'rise',
};
export function parseAir(text: string) {
  const actions: Action[] = [];
  let a: Action | undefined,
    defaults: Box[][] = [],
    once: Box[][] = [];
  for (const [index, source] of text.split(/\r\n?|\n/).entries()) {
    const line = source.split(';')[0].trim().toLowerCase();
    if (!line) continue;
    const head = line.match(/^\[\s*begin\s+action\s+(-?\d+)\s*\]/);
    if (head) {
      a = { id: +head[1], frames: [], warnings: [] };
      actions.push(a);
      defaults = [];
      once = [];
      continue;
    }
    if (!a) continue;
    if (line === 'loopstart') {
      a.loop = a.frames.length;
      continue;
    }
    const decl = line.match(/^clsn([12])(default)?\s*:/);
    if (decl) {
      (decl[2] ? defaults : once)[+decl[1]] = [];
      continue;
    }
    const box = line.match(/^clsn([12])\s*\[\s*\d+\s*\]\s*=\s*(.*)/);
    if (box) {
      const values = box[2].split(',').map(Number);
      if (values.length === 4 && values.every(Number.isSafeInteger)) {
        const id = +box[1],
          dest = once[id] ?? defaults[id] ?? (once[id] = []);
        dest.push(values as Box);
        continue;
      }
    }
    const parts = line.split(',').map((x) => x.trim()),
      nums = parts.slice(0, 5).map(Number);
    if (
      parts.length >= 5 &&
      parts[0] &&
      nums.every((n) => Number.isSafeInteger(n) && Math.abs(n) < 10000000)
    ) {
      const [g, i, x, y, ticks] = nums;
      const flip = parts[5] || '';
      if (parts.slice(6).some(Boolean) || !/^(h|v|hv|vh)?$/.test(flip))
        a.warnings.push('Line ' + (index + 1) + ' • unsupported effects or transforms ignored');
      a.frames.push({
        id: g + ',' + i,
        x,
        y,
        ticks,
        flip: /^[hv]+$/.test(flip) ? flip : '',
        body: once[2] ?? defaults[2] ?? [],
        attack: once[1] ?? defaults[1] ?? [],
      });
      once = [];
    } else a.warnings.push('Line ' + (index + 1) + ' • unsupported AIR instruction');
  }
  if (!actions.some((a) => a.frames.length))
    throw Error('No readable animation frames found in this AIR file.');
  return actions;
}
export function rectangle(boxes: Box[], x: number, y: number, scale: number, merge: boolean) {
  if (!boxes.length) return;
  let left = Infinity,
    top = Infinity,
    right = -Infinity,
    bottom = -Infinity;
  for (const [l, t, r, b] of merge ? boxes : boxes.slice(0, 1)) {
    left = Math.min(l, r, left);
    top = Math.min(t, b, top);
    right = Math.max(l, r, right);
    bottom = Math.max(t, b, bottom);
  }
  return [
    x + Math.round(left * scale),
    y + Math.round(top * scale),
    Math.max(1, Math.round((right - left + 1) * scale)),
    Math.max(1, Math.round((bottom - top + 1) * scale)),
  ];
}

// Keep manually assigned names. Unknown actions remain identifiable without
// inventing a freespecial slot that the target game may not support.
export function selectAll(actions: Action[], current: string[]) {
  const used = new Set(current.map((m) => m.trim().toLowerCase()));
  return actions.map((a, i) => {
    if (!a.frames.length) return '';
    if (current[i]?.trim()) return current[i];
    const base = 'mugen_' + String(a.id).replace('-', 'neg');
    let name = suggested[a.id] || base;
    if (used.has(name)) name = base;
    for (let n = 2; used.has(name); n++) name = base + '_' + n;
    used.add(name);
    return name;
  });
}
