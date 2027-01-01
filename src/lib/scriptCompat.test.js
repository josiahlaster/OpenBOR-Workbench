import { expect, it, vi } from 'vitest';
import '../../public/openbor-wasm/content/script-compat.js';

const encode = s => new TextEncoder().encode(s);
const convert = (bytes, log = () => {}) => window.prepareOpenBorScript('/data/scripts/animation.c', bytes, log);

it('adapts both player depth lookups without altering original bytes or line offsets', () => {
  const src = '/*x*/\r\nopenborconstant("PLAYER_MIN_Z") + openborconstant ( "PLAYER_MAX_Z" )';
  const bytes = encode(src);
  bytes[2] = 0xff;
  const original = bytes.slice();
  const report = vi.fn();
  const result = convert(bytes, report);
  expect(bytes).toEqual(original);
  expect(result.length).toBe(bytes.length);
  expect(result[2]).toBe(0xff);
  expect(new TextDecoder().decode(result.slice(5))).toBe(src.slice(5).replaceAll('openborconstant', 'openborvariant '));
  expect(report).toHaveBeenCalledTimes(2);
  expect(convert(result)).toBe(result);
});

it('leaves comments, quoted strings, unrelated constants and binary assets intact', () => {
  const input = encode(String.raw`// openborconstant("PLAYER_MIN_Z")
  /* openborconstant("PLAYER_MAX_Z") */
  log("openborconstant(\\"PLAYER_MIN_Z\\")");
  openborconstant("ANI_IDLE");
  openborvariant("PLAYER_MAX_Z");`);
  expect(convert(input)).toBe(input);
  const binary = encode('openborconstant("PLAYER_MIN_Z")');
  expect(window.prepareOpenBorScript('/data/test.dat', binary, vi.fn())).toBe(binary);
});
