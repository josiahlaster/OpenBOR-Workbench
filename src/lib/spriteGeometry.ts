/** Canvas size and the screen position of the frame's anchor (its offset point) on the ground line. */
export const CANVAS_W = 720;
export const CANVAS_H = 360;
export const ANCHOR_X = CANVAS_W / 2;
export const ANCHOR_Y = Math.round(CANVAS_H * 0.8);
export const GRAB_PX = 9;

/** x, y, width, height in sprite or anchor pixels. */
export type Box = [number, number, number, number];
export type Target = 'body' | 'attack' | 'offset';

/** Canvas-space rectangle. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface FrameLayout {
  spriteX: number;
  spriteY: number;
  bodyRect: Rect | null;
  attackRect: Rect | null;
}

export interface HitResult {
  target: Target;
  resize: boolean;
}

function toRect(box: Box, zoom: number, originX: number, originY: number): Rect {
  return { x: originX + box[0] * zoom, y: originY + box[1] * zoom, w: box[2] * zoom, h: box[3] * zoom };
}

function insideRect(rect: Rect, px: number, py: number): boolean {
  return px >= rect.x && px <= rect.x + rect.w && py >= rect.y && py <= rect.y + rect.h;
}

function nearCorner(rect: Rect, px: number, py: number): boolean {
  return Math.abs(px - (rect.x + rect.w)) <= GRAB_PX && Math.abs(py - (rect.y + rect.h)) <= GRAB_PX;
}

/**
 * Places the sprite so its offset point sits on the anchor, then converts the body and attack
 * boxes into canvas rectangles. Both boxes are measured from the sprite's top-left, matching the
 * engine's offset convention.
 */
export function layoutFrame(
  body: Box | null,
  attack: Box | null,
  offset: [number, number],
  zoom: number,
): FrameLayout {
  const spriteX = ANCHOR_X - offset[0] * zoom;
  const spriteY = ANCHOR_Y - offset[1] * zoom;
  return {
    spriteX,
    spriteY,
    bodyRect: body ? toRect(body, zoom, spriteX, spriteY) : null,
    attackRect: attack ? toRect(attack, zoom, spriteX, spriteY) : null,
  };
}

/** Returns what a pointer at canvas position (px, py) grabs: corners first, then box bodies, then the anchor. */
export function hitTestFrame(layout: FrameLayout, px: number, py: number): HitResult | null {
  const { attackRect, bodyRect } = layout;
  if (attackRect && nearCorner(attackRect, px, py)) return { target: 'attack', resize: true };
  if (bodyRect && nearCorner(bodyRect, px, py)) return { target: 'body', resize: true };
  if (attackRect && insideRect(attackRect, px, py)) return { target: 'attack', resize: false };
  if (bodyRect && insideRect(bodyRect, px, py)) return { target: 'body', resize: false };
  if (Math.abs(px - ANCHOR_X) <= GRAB_PX && Math.abs(py - ANCHOR_Y) <= GRAB_PX) {
    return { target: 'offset', resize: false };
  }
  return null;
}
