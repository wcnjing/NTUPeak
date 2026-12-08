import type { Side } from '@ntupeak/shared';
import type { Rect } from './quality';

/** Width:height of the guide frame — ID-1 card (85.6 × 54 mm) or passport photo page (125 × 88 mm). */
export const GUIDE_RATIO: Record<Side, number> = { front: 85.6 / 54, back: 85.6 / 54, page: 125 / 88 };

export interface GuideLayout {
  /** Size of the <video> element on screen (it uses object-fit: cover). */
  view: { w: number; h: number };
  /** The on-screen guide frame, relative to the video element. */
  box: Rect;
}

/**
 * Guide box in frame pixels (frame = the analysed ImageData, same aspect as the video stream).
 * Maps the on-screen frame back through object-fit: cover; with no usable layout, a centred box
 * 80% of the frame width (or height-limited) with the side's ratio.
 */
export function guideInFrame(frameW: number, frameH: number, ratio: number, layout: GuideLayout | null): Rect {
  if (layout && layout.view.w > 0 && layout.view.h > 0 && layout.box.w > 0 && layout.box.h > 0) {
    const scale = Math.max(layout.view.w / frameW, layout.view.h / frameH);
    const offX = (layout.view.w - frameW * scale) / 2;
    const offY = (layout.view.h - frameH * scale) / 2;
    const x0 = clamp((layout.box.x - offX) / scale, 0, frameW - 1);
    const y0 = clamp((layout.box.y - offY) / scale, 0, frameH - 1);
    const x1 = clamp((layout.box.x + layout.box.w - offX) / scale, x0 + 1, frameW);
    const y1 = clamp((layout.box.y + layout.box.h - offY) / scale, y0 + 1, frameH);
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }
  let w = frameW * 0.8;
  let h = w / ratio;
  if (h > frameH * 0.8) { h = frameH * 0.8; w = h * ratio; }
  return { x: (frameW - w) / 2, y: (frameH - h) / 2, w, h };
}

function clamp(v: number, lo: number, hi: number): number { return Math.min(hi, Math.max(lo, v)); }
