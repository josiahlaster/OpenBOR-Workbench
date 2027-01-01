import { expect, it, vi } from 'vitest';
import '../../public/openbor-wasm/content/scene-video.js';

const encode = text => new TextEncoder().encode(text);

it('adapts only live WebM commands while preserving the original and scene order', () => {
  const movies = window.createSceneVideo(vi.fn());
  const source = '# video data/movie.webm\r\nanimation data/empty.gif 0 0\r\nvideo\tdata/scenes/orges-mayhem-intro.webm 1 0\r\nVIDEO "Data/next part.WebM" 0 1\r\nsilence';
  const bytes = encode(source);
  const adapted = movies.prepare('/data/scenes/intro.txt', bytes);
  const result = new TextDecoder().decode(adapted);
  expect(bytes).toEqual(encode(source));
  expect(result.split('\r\n')).toEqual(['# video data/movie.webm','animation data/empty.gif 0 0',
    'animation data/__wb_movie_0.gif 0 0 1 1','animation data/__wb_movie_1.gif 0 0 1 1','silence']);
});

it('leaves video settings, scripts and non-WebM scenes unchanged', () => {
  const movies = window.createSceneVideo(vi.fn());
  for (const [path, value] of [['video.txt','video 1'],['intro.txt','animation data/movie.gif 0 0'],['test.c','playwebm("movie.webm", 1);']]) {
    const bytes = encode(value);
    expect(movies.prepare(path, bytes)).toBe(bytes);
  }
});

it('continues the engine after a missing WebM', async () => {
  const log = vi.fn();
  const movies = window.createSceneVideo(log);
  movies.prepare('/data/scenes/intro.txt', encode('video data/missing.webm 1 0'));
  const fs = {open: vi.fn(), writeFile: vi.fn(), lookupPath() { throw new Error('missing'); }};
  const runtime = {State: {Normal:0}, state:0, handleSleep: start => start(() => {})};
  movies.attach(fs, runtime);
  fs.open('data/__wb_movie_0.gif');
  const resume = vi.fn();
  runtime.handleSleep(resume);
  await Promise.resolve();
  expect(resume).toHaveBeenCalledTimes(1);
  expect(log).toHaveBeenCalledWith('WebM', expect.stringContaining('Skipped data/missing.webm'));
});
