import { decode, encode } from 'fast-png';
type Raster = { w: number; h: number; data: Uint8Array; palette: number[][] };
export type Sprite = { x: number; y: number; read: () => Raster };
export type Bank = {
  variants?: Map<string, number[][]>;
  version: string;
  sprites: Map<string, Sprite>;
  warnings: string[];
};
function check(ok: unknown, msg = 'Invalid or incomplete sprite data'): asserts ok {
  if (!ok) throw Error(msg);
}
function area(w: number, h: number) {
  check(w > 0 && h > 0 && w * h <= 16777216 && w <= 16384 && h <= 16384, 'Unsupported sprite dimensions');
  return w * h;
}
function view(b: Uint8Array) {
  return new DataView(b.buffer, b.byteOffset, b.byteLength);
}
function palette(b: Uint8Array, stride: number) {
  return Array.from({ length: Math.min(256, Math.floor(b.length / stride)) }, (_, i) => [
    ...b.slice(i * stride, i * stride + 3),
    i ? 255 : 0,
  ]);
}
function pcx(b: Uint8Array, pal: number[][]): Raster {
  const v = view(b),
    u = (i: number) => v.getUint16(i, true);
  check(b[0] === 10 && b[3] === 8 && b[65] === 1, 'Expected 8-bit PCX');
  const w = u(8) - u(4) + 1,
    h = u(10) - u(6) + 1,
    pitch = u(66);
  const data = new Uint8Array(area(w, h));
  check(pitch >= w && pitch * h <= 33554432 && pal.length, 'Missing PCX palette or invalid stride');
  let at = 128,
    n = 0;
  while (n < pitch * h) {
    check(at < b.length);
    let c = b[at++],
      k = 1;
    if (b[2] === 1 && c >= 192) {
      k = c & 63;
      check(k && at < b.length);
      c = b[at++];
    }
    while (k--) {
      const x = n % pitch;
      if (x < w) data[Math.floor(n / pitch) * w + x] = c;
      n++;
    }
  }
  return { w, h, data, palette: pal };
}
// SFF v2 packets have a four-byte uncompressed length before the stream.
export function unpack(b: Uint8Array, format: number, size: number) {
  if (format === 0) {
    check(b.length >= size);
    return b.slice(0, size);
  }
  check([2, 3, 4].includes(format), 'Unsupported SFF encoding ' + format);
  const out = new Uint8Array(size);
  let p = 4,
    n = 0,
    flags = 0,
    bits = 0,
    recycled = 0,
    used = 0;
  const next = () => {
    check(p < b.length);
    return b[p++];
  };
  const run = (c: number, k: number) => {
    check(k > 0 && n + k <= size);
    out.fill(c, n, n + k);
    n += k;
  };
  while (n < size) {
    if (format === 2) {
      const a = next();
      if ((a & 192) === 64) run(next(), a & 63);
      else run(a, 1);
    } else if (format === 3) {
      const len = next(),
        a = next();
      run(a & 128 ? next() : 0, len + 1);
      for (let i = 0; i < (a & 127); i++) {
        const v = next();
        run(v & 31, (v >> 5) + 1);
      }
    } else {
      if (!bits) {
        flags = next();
        bits = 8;
      }
      const a = next();
      if (flags & 1) {
        let distance, count;
        if (a & 63) {
          count = (a & 63) + 1;
          recycled = (recycled << 2) | (a >> 6);
          used++;
          if (used === 4) {
            distance = recycled + 1;
            used = recycled = 0;
          } else distance = next() + 1;
        } else {
          distance = ((a << 2) | next()) + 1;
          count = next() + 3;
        }
        check(distance <= n && n + count <= size);
        while (count--) {
          out[n] = out[n - distance];
          n++;
        }
      } else run(a & 31, a >> 5 || next() + 8);
      bits--;
      flags >>= 1;
    }
  }
  return out;
}
function png(b: Uint8Array, pal?: number[][]): Raster {
  const v = view(b);
  area(v.getUint32(16), v.getUint32(20));
  const img = decode(b);
  const { width: w, height: h, data, channels } = img;
  check(img.depth === 8, 'Expected 8-bit PNG channels');
  if (img.palette)
    return {
      w,
      h,
      data: new Uint8Array(data),
      palette: pal?.length ? pal : img.palette.map((c, i) => [...c.slice(0, 3), i ? 255 : 0]),
    };
  const colors = [[255, 0, 255, 0]],
    ids = new Map<number, number>(),
    pixels = new Uint8Array(w * h);
  for (let i = 0; i < pixels.length; i++) {
    const j = i * channels;
    if (channels % 2 === 0 && data[j + channels - 1] < 128) continue;
    const r = data[j],
      g = channels >= 3 ? data[j + 1] : r,
      blue = channels >= 3 ? data[j + 2] : r;
    const id = r * 65536 + g * 256 + blue;
    if (!ids.has(id)) {
      check(colors.length < 256, 'True-color sprite needs palette reduction');
      ids.set(id, colors.length);
      colors.push([r, g, blue, 255]);
    }
    pixels[i] = ids.get(id)!;
  }
  return { w, h, data: pixels, palette: colors };
}
export function loose(b: Uint8Array): Sprite {
  return { x: 0, y: 0, read: () => (b[0] === 10 ? pcx(b, palette(b.subarray(-768), 3)) : png(b)) };
}
export function actPalette(bytes: Uint8Array) {
  check(bytes.length === 768 || bytes.length === 772, 'Expected a 256-color MUGEN ACT palette.');
  return palette(bytes.subarray(0, 768), 3)
    .reverse()
    .map(([r, g, b], i) => [r, g, b, i ? 255 : 0]);
}
export function sff(b: Uint8Array, act?: Uint8Array): Bank {
  const v = view(b),
    u = (i: number) => v.getUint16(i, true),
    s = (i: number) => v.getInt16(i, true),
    d = (i: number) => v.getUint32(i, true);
  check(
    new TextDecoder().decode(b.subarray(0, 12)) === 'ElecbyteSpr\0' && [1, 2].includes(b[15]),
    'Choose an SFF v1 or v2 sprite file.',
  );
  const variants = new Map<string, number[][]>();
  const sprites = new Map<string, Sprite>(),
    warnings: string[] = [],
    list: Sprite[] = [];
  function add(p: number, x: number, y: number, read: Sprite['read']) {
    const key = u(p) + ',' + u(p + 2),
      sprite = { x, y, read };
    list.push(sprite);
    if (!sprites.has(key)) sprites.set(key, sprite);
    else if (warnings.length < 10) warnings.push('Duplicate sprite ' + key + ' • using first entry');
  }
  if (b[15] === 1) {
    const override = act ? actPalette(act) : undefined;
    const shared = b[32] === 1;
    let primary: number[][] | undefined;
    let p = d(24),
      pal: number[][] = [];
    check(d(20) <= 100000);
    for (let i = 0; i < d(20); i++) {
      const next = d(p),
        len = d(p + 4),
        link = list[u(p + 16)],
        start = p + 32;
      check(start <= b.length && (!next || next >= start));
      const bytes = b.subarray(start, next || b.length);
      if (len && bytes.length >= 897 && bytes[bytes.length - 769] === 12 && (!b[p + 18] || !pal.length))
        pal = palette(bytes.subarray(-768), 3);
      // A standalone large portrait must not displace the shared character palette.
      const portrait = u(p + 12) === 9000 && u(p + 14) === 1;
      if (!portrait && pal.length && !primary) primary = pal;
      const colors = portrait
        ? pal
        : shared
          ? (override ?? primary ?? pal)
          : pal === primary
            ? (override ?? pal)
            : pal;
      add(
        p + 12,
        s(p + 8),
        s(p + 10),
        len
          ? () => pcx(bytes, colors)
          : (link?.read ??
              (() => {
                throw Error('Invalid linked PCX');
              })),
      );
      if (!next || next === b.length) break;
      p = next;
    }
  } else {
    if (act) warnings.push('SFF v2 uses its embedded palettes. External ACT applies to SFF v1.');
    const palettes: number[][][] = [];
    check(d(40) <= 100000 && d(48) <= 65536);
    for (let i = 0; i < d(48); i++) {
      const p = d(44) + 16 * i,
        start = d(52) + d(p + 8),
        len = d(p + 12);
      palettes.push(
        len ? palette(b.subarray(start, start + Math.min(len, 1024)), 4) : (palettes[u(p + 6)] ?? []),
      );
    }
    const defaultIndex = Array.from({ length: d(40) }, (_, i) => d(36) + 28 * i).find(
      (p) => u(p) === 0 && u(p + 2) === 0,
    );
    const defaultPal = defaultIndex === undefined ? 0 : u(defaultIndex + 24);
    if (defaultPal < palettes.length)
      for (const [i, colors] of palettes.entries()) {
        const p = d(44) + i * 16;
        if (
          i !== defaultPal &&
          u(p) === u(d(44) + defaultPal * 16) &&
          colors.length === palettes[defaultPal].length &&
          colors.length
        )
          variants.set('SFF ' + u(p) + ',' + u(p + 2), colors);
      }
    for (let i = 0; i < d(40); i++) {
      const p = d(36) + 28 * i,
        w = u(p + 4),
        h = u(p + 6),
        len = d(p + 20),
        format = b[p + 14],
        start = d(u(p + 26) & 1 ? 60 : 52) + d(p + 16);
      const pal = palettes[u(p + 24)],
        link = list[u(p + 12)];
      add(
        p,
        s(p + 8),
        s(p + 10),
        !len
          ? (link?.read ??
              (() => {
                throw Error('Invalid sprite link');
              }))
          : () => {
              check(start + len <= b.length);
              const bytes = b.subarray(start, start + len);
              if (format >= 10 && format <= 12)
                return png(bytes.subarray(4), format === 10 ? pal : undefined);
              check(pal?.length && [5, 8].includes(b[p + 15]), 'Missing palette or unsupported color depth');
              return { w, h, data: unpack(bytes, format, area(w, h)), palette: pal };
            },
      );
    }
  }
  return { variants, version: 'SFF v' + b[15], sprites, warnings };
}
export function render(sprite: Sprite, scale: number, flip: string) {
  const r = sprite.read(),
    w = Math.max(1, Math.round(r.w * scale)),
    h = Math.max(1, Math.round(r.h * scale));
  const data = new Uint8Array(area(w, h)),
    hor = flip.includes('h'),
    vert = flip.includes('v');
  for (let i = 0; i < data.length; i++) {
    const x = Math.floor(((i % w) * r.w) / w),
      y = Math.floor((Math.floor(i / w) * r.h) / h);
    data[i] = r.data[(vert ? r.h - y - 1 : y) * r.w + (hor ? r.w - x - 1 : x)];
    check(data[i] < r.palette.length, 'Color index outside palette');
  }
  const bytes = encode(
    { width: w, height: h, depth: 8, channels: 1, data, palette: r.palette },
    { zlib: { level: 2 } },
  );
  return {
    blob: new Blob([new Uint8Array(bytes)], { type: 'image/png' }),
    w,
    h,
    x: Math.round((hor ? r.w - sprite.x : sprite.x) * scale),
    y: Math.round((vert ? r.h - sprite.y : sprite.y) * scale),
  };
}
