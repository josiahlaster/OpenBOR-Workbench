import { unzipSync } from 'fflate';
import { loose, sff, type Bank } from './sprites';
export type Files = Map<string, Blob>;
const valid = /\.(def|air|sff|act|snd|cns|cmd|st|png|pcx|txt)$/i;
function rar(file: File) {
  return new Promise<Files>((resolve, reject) => {
    const worker = new Worker(new URL('./rar.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => {
      worker.terminate();
      if (data.error) reject(Error(data.error));
      else resolve(data.files);
    };
    worker.onerror = () => {
      worker.terminate();
      reject(Error('RAR decoder failed. Try extracting the folder first.'));
    };
    worker.postMessage(file);
  });
}
export async function collect(files: File[]) {
  const result: Files = new Map();
  for (const file of files) {
    if (/\.rar$/i.test(file.name)) {
      for (const [path, blob] of await rar(file)) result.set(path, blob);
    } else if (/\.zip$/i.test(file.name)) {
      let bytes = 0;
      const zip = unzipSync(new Uint8Array(await file.arrayBuffer()), {
        filter: (f) => {
          if (!valid.test(f.name) || f.name.includes('__MACOSX')) return false;
          bytes += f.originalSize;
          if (bytes > 512 * 1024 * 1024)
            throw Error(
              'Select the individual AIR, SFF and DEF files for archives over 512 MiB of character data.',
            );
          return true;
        },
      });
      for (const [name, data] of Object.entries(zip)) result.set(name, new Blob([new Uint8Array(data)]));
    } else if (valid.test(file.name)) result.set(file.webkitRelativePath || file.name, file);
  }
  if (![...result.keys()].some((n) => /\.air$/i.test(n)))
    throw Error('Choose an AIR file or a folder, ZIP or RAR containing one.');
  return result;
}
export async function autoChoose(files: Files) {
  const defs = [...files.keys()].filter((n) => /\.def$/i.test(n));
  for (const def of defs) {
    const text = await files.get(def)!.text();
    if (/^\s*anim\s*=.*\.air/im.test(text)) {
      const choice = await choose(files, def);
      if (choice.air) return choice;
    }
  }
  return choose(files, '');
}
export async function choose(files: Files, def: string) {
  const text = (await files.get(def)?.text()) || '';
  const field = (name: string) =>
    text
      .match(new RegExp('^\\s*' + name + '\\s*=\\s*([^;\\r\\n]+)', 'im'))?.[1]
      .trim()
      .replaceAll('"', '')
      .replaceAll('\\', '/') || '';
  const keys = [...files.keys()],
    folder = def.slice(0, def.lastIndexOf('/') + 1);
  function match(value: string, ext: string) {
    const ends = keys.filter((k) => k.toLowerCase().endsWith('.' + ext));
    return (
      ends.find((k) => k.toLowerCase() === (folder + value).toLowerCase()) ??
      ends.find((k) => k.split('/').pop()!.toLowerCase() === value.toLowerCase()) ??
      (!value ? ends[0] : '') ??
      ''
    );
  }
  const air = match(field('anim'), 'air');
  const sprite = field('sprite');
  const bank =
    match(
      sprite ||
        air
          .split('/')
          .pop()
          ?.replace(/\.air$/i, '.sff') ||
        '',
      'sff',
    ) || (!sprite ? match('', 'sff') : '');
  const order = [
    ...new Set([
      ...field('pal[.]defaults').split(',').map(Number),
      ...Array.from({ length: 12 }, (_, i) => i + 1),
    ]),
  ];
  const preferred = order.map((id) => field('pal' + id)).filter(Boolean);
  const act = preferred.map((name) => match(name, 'act')).find(Boolean) || '';
  return {
    act,
    def,
    air,
    bank,
    name: (field('name') || air.split('/').pop()?.slice(0, -4) || '').replace(/[^\w-]+/g, '_'),
    missing: !!sprite && !bank,
  };
}
export async function readBank(files: Files, path: string, act = '') {
  const colors = act ? new Uint8Array(await files.get(act)!.arrayBuffer()) : undefined;
  if (path) return sff(new Uint8Array(await files.get(path)!.arrayBuffer()), colors);
  const bank: Bank = { version: 'Loose images', sprites: new Map(), warnings: [] };
  const axes = new Map<string, [number, number]>();
  for (const [n, file] of files)
    if (/\.txt$/i.test(n) && file.size < 8e6) {
      const lines = (await file.text()).split(/\r?\n/);
      for (let i = 0; i + 4 < lines.length; i++)
        if (
          /\.pcx$/i.test(lines[i].trim()) &&
          lines.slice(i + 1, i + 5).every((x) => /^-?\d+$/.test(x.trim()))
        )
          axes.set(+lines[i + 1] + ',' + +lines[i + 2], [+lines[i + 3], +lines[i + 4]]);
    }
  let unknown = 0;
  for (const [n, file] of files) {
    const match = n
      .split('/')
      .pop()!
      .match(/^(?:(\d{5})(\d{5})|(\d+)[,_-](\d+))\.(png|pcx)$/i);
    if (!match) continue;
    const id = +(match[1] || match[3]) + ',' + +(match[2] || match[4]);
    const sprite = loose(new Uint8Array(await file.arrayBuffer()));
    const axis = axes.get(id);
    if (axis) [sprite.x, sprite.y] = axis;
    else unknown++;
    bank.sprites.set(id, sprite);
  }
  if (unknown) bank.warnings.push(unknown + ' loose images lack axis data. Check offsets in Frames.');
  return bank;
}
