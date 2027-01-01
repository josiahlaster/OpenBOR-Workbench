import { expect, it, vi } from 'vitest';
import '../../public/openbor-wasm/content/script-compat.js';
import '../../public/openbor-wasm/content/scene-video.js';
import '../../public/openbor-wasm/content/compatibility.js';

const api = window.workbenchCompatibility;
const encode = text => new TextEncoder().encode(text);
const decode = bytes => new TextDecoder().decode(bytes);
const depth = encode('void check(){\n  return openborconstant("PLAYER_MIN_Z");\n}');
const intro = encode('video data/scenes/intro.webm 1 0');
const context = () => ({movies: window.createSceneVideo(vi.fn()), log: vi.fn()});

it('reports actual call sites, missing references and explicit version hints', () => {
  const report = api.inspect(new Map([
    ['/data/models.txt',encode('# target OpenBOR 3.0 Build 6391\nload Test data/chars/test.txt')],
    ['/data/levels.txt',encode('set Normal\nfile data/levels/first.txt')],
    ['/data/levels/First.TXT',encode('')],
    ['/data/anim.c',depth], ['/data/scenes/intro.txt',intro],
  ]));
  expect(report.versions).toEqual(['3.0 Build 6391']);
  expect(report.hits.paths).toEqual(['/data/levels/First.TXT']);
  expect(report.hits.depth[0]).toContain('anim.c:2');
  expect(report.hits.movies[0]).toContain('intro.txt:1');
  expect(report.warnings).toHaveLength(3);
  expect(report.warnings.join(' ')).toContain('data/chars/test.txt');
  expect(api.inspect(new Map()).versions).toEqual([]);
});

it('automatic mode handles both rules without changing input', () => {
  const chosen = api.enabled('automatic', {movies:false});
  expect(decode(api.apply('script.c', depth, chosen, context()))).toContain('openborvariant');
  expect(decode(api.apply('intro.txt', intro, chosen, context()))).toContain('animation data/');
  expect(decode(depth)).toContain('openborconstant');
  expect(decode(intro)).toMatch(/^video /);
});

it('strict mode disables every adapter and returns unchanged bytes', () => {
  const chosen = api.enabled('strict');
  expect(Object.values(chosen).some(Boolean)).toBe(false);
  expect(api.apply('script.c', depth, chosen, context())).toBe(depth);
  expect(api.apply('intro.txt', intro, chosen, context())).toBe(intro);
});

it('manual mode respects individual switches', () => {
  const chosen = api.enabled('manual', {movies:false,paths:false});
  expect(chosen).toEqual({depth:true,movies:false,paths:false});
  expect(api.apply('intro.txt', intro, chosen, context())).toBe(intro);
  expect(decode(api.apply('script.c', depth, chosen, context()))).toContain('openborvariant');
});

it.each([[480,272,1440,643],[480,272,1440,862],[320,240,1440,643],[640,360,520,882],[640,480,240,120]])(
  'fits %i × %i inside %i × %i at native aspect ratio', (w,h,vw,vh) => {
    const [x,y] = api.fit(w,h,vw,vh);
    expect(x/y).toBeCloseTo(w/h);
    expect(y).toBeCloseTo(Math.min(vh,vw*h/w));
    expect(x).toBeLessThanOrEqual(vw + 0.001);
  });
