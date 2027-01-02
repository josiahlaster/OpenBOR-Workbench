// Decode PCM RIFF entries locally and standardize the clips for the game mixer.
export function pcm(b: Uint8Array) {
  const v = new DataView(b.buffer, b.byteOffset, b.length);
  const tag = (n: number) => String.fromCharCode(...b.subarray(n, n + 4));
  const u = (i: number) => v.getUint16(i, true),
    d = (i: number) => v.getUint32(i, true);
  if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE') throw Error('Expected RIFF WAVE');
  let fmt = 0,
    offset = 0,
    length = 0;
  for (let i = 12; i + 8 <= b.length;) {
    const n = d(i + 4);
    if (i + n + 8 > b.length) throw Error('Truncated WAV');
    if (tag(i) === 'fmt ' && n >= 16) fmt = i + 8;
    if (tag(i) === 'data') {
      offset = i + 8;
      length = n;
      if (fmt) break;
    }
    i += 8 + n + (n % 2);
  }
  if (!fmt || !length || u(fmt) !== 1) throw Error('Expected PCM');
  const channels = u(fmt + 2),
    rate = d(fmt + 4),
    bits = u(fmt + 14);
  if (![1, 2].includes(channels) || ![8, 16].includes(bits) || rate < 4000 || rate > 192000)
    throw Error('Unsupported PCM format');
  const stride = (channels * bits) / 8,
    frames = Math.floor(length / stride),
    count = Math.round((frames * 22050) / rate);
  if (!count || count > 22050 * 120) throw Error('Expected a sound effect up to two minutes');
  const out = new Uint8Array(44 + count * 2),
    w = new DataView(out.buffer);
  out.set(new TextEncoder().encode('RIFF'));
  out.set(new TextEncoder().encode('WAVEfmt '), 8);
  out.set(new TextEncoder().encode('data'), 36);
  w.setUint32(4, out.length - 8, true);
  w.setUint32(16, 16, true);
  w.setUint16(20, 1, true);
  w.setUint16(22, 1, true);
  w.setUint32(24, 22050, true);
  w.setUint32(28, 44100, true);
  w.setUint16(32, 2, true);
  w.setUint16(34, 16, true);
  w.setUint32(40, count * 2, true);
  const sample = (n: number) => {
    const pos = offset + Math.min(frames - 1, n) * stride;
    const at = (p: number) => (bits === 8 ? (b[p] - 128) * 256 : v.getInt16(p, true));
    return channels === 1 ? at(pos) : (at(pos) + at(pos + bits / 8)) / 2;
  };
  for (let i = 0; i < count; i++) {
    const x = (i * rate) / 22050,
      lo = Math.floor(x),
      t = x - lo;
    w.setInt16(44 + i * 2, Math.round(sample(lo) * (1 - t) + sample(lo + 1) * t), true);
  }
  return new Blob([out], { type: 'audio/wav' });
}
export function readSnd(b: Uint8Array, notes: string[]) {
  const result = new Map<string, Blob>();
  const v = new DataView(b.buffer, b.byteOffset, b.length),
    d = (i: number) => v.getUint32(i, true);
  if (b.length < 24 || new TextDecoder().decode(b.subarray(0, 12)) !== 'ElecbyteSnd\0' || d(16) > 50000)
    throw Error('Invalid sound bank.');
  let pos = d(20),
    total = 0;
  const seen = new Set<number>();
  for (let i = 0; i < d(16); i++) {
    if (pos < 24 || pos + 16 > b.length || seen.has(pos)) {
      notes.push('Incomplete SND directory.');
      break;
    }
    seen.add(pos);
    const id = d(pos + 8) + ',' + d(pos + 12),
      length = d(pos + 4);
    try {
      if (pos + 16 + length > b.length) throw Error();
      const clip = pcm(b.subarray(pos + 16, pos + 16 + length));
      total += clip.size;
      if (total > 128 * 1024 * 1024) {
        notes.push('Stopped at 128 MiB of decoded audio.');
        break;
      }
      if (!result.has(id)) result.set(id, clip);
    } catch {
      notes.push('Skipped unreadable or unsupported sound ' + id);
    }
    pos = d(pos);
  }
  return result;
}
