import { describe, expect, it } from 'vitest';
import { ANCHOR_X, ANCHOR_Y, hitTestFrame, layoutFrame } from './spriteGeometry';

// Kula attack1 frame 4 (line 95 of KULA.TXT): body 41,7 16×92, attack 59,19 39×16, offset 43,101, zoom 2.
const BODY = [41, 7, 16, 92] as const;
const ATTACK = [59, 19, 39, 16] as const;
const OFFSET: [number, number] = [43, 101];
const ZOOM = 2;

describe('layoutFrame for Kula attack1 frame 4', () => {
  const layout = layoutFrame([...BODY], [...ATTACK], OFFSET, ZOOM);

  it('places the sprite so its offset point sits on the anchor', () => {
    expect(layout.spriteX).toBe(ANCHOR_X - 43 * 2);
    expect(layout.spriteY).toBe(ANCHOR_Y - 101 * 2);
  });

  it('gives the body box canvas bounds at (356, 100) size 32×184', () => {
    // Sprite origin is (274, 86); body 41,7 scaled by 2.
    expect(layout.bodyRect).toEqual({ x: 356, y: 100, w: 32, h: 184 });
  });

  it('gives the attack box canvas bounds at (392, 124) size 78×32', () => {
    // Attack 59,19 scaled by 2 from the same sprite origin (274, 86).
    expect(layout.attackRect).toEqual({ x: 392, y: 124, w: 78, h: 32 });
  });
});

describe('hitTestFrame for Kula attack1 frame 4', () => {
  const layout = layoutFrame([...BODY], [...ATTACK], OFFSET, ZOOM);
  const attack = layout.attackRect!;

  it('hits the attack box when the pointer is inside it', () => {
    const hit = hitTestFrame(layout, attack.x + attack.w / 2, attack.y + attack.h / 2);
    expect(hit).toEqual({ target: 'attack', resize: false });
  });

  it('hits the attack box corner as a resize handle', () => {
    const hit = hitTestFrame(layout, attack.x + attack.w, attack.y + attack.h);
    expect(hit).toEqual({ target: 'attack', resize: true });
  });

  it('misses an empty point far from every box', () => {
    expect(hitTestFrame(layout, 5, 5)).toBeNull();
  });
});
