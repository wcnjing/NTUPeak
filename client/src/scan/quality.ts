import type { QualityMetrics } from '@ntupeak/shared';
import { DEFAULT_THRESHOLDS, type Thresholds } from './thresholds';

export type Rect = { x: number; y: number; w: number; h: number };

/**
 * Measure a camera frame. The frame is sampled down to `analysisWidth` (nearest neighbour, cheap),
 * then luminance, glare, blur and card-in-frame are all measured inside the guide box only.
 */
export function measureQuality(img: ImageData, guide: Rect, th: Thresholds = DEFAULT_THRESHOLDS): QualityMetrics {
  const scale = Math.min(1, th.analysisWidth / img.width);
  const sw = Math.max(1, Math.round(img.width * scale));
  const sh = Math.max(1, Math.round(img.height * scale));
  const gx0 = clamp(Math.round(guide.x * scale), 0, sw - 1);
  const gy0 = clamp(Math.round(guide.y * scale), 0, sh - 1);
  const gx1 = clamp(Math.round((guide.x + guide.w) * scale), gx0 + 1, sw);
  const gy1 = clamp(Math.round((guide.y + guide.h) * scale), gy0 + 1, sh);

  // Margin so border bands just outside the guide are available for edge detection.
  const m = Math.max(2, Math.round(0.04 * Math.min(gx1 - gx0, gy1 - gy0)));
  const rx0 = Math.max(0, gx0 - m), ry0 = Math.max(0, gy0 - m);
  const rx1 = Math.min(sw, gx1 + m), ry1 = Math.min(sh, gy1 + m);
  const rw = rx1 - rx0, rh = ry1 - ry0;

  const gray = new Float32Array(rw * rh);
  const d = img.data, inv = 1 / scale;
  let lumSum = 0, glare = 0, n = 0;
  for (let y = ry0; y < ry1; y++) {
    const srcY = Math.min(img.height - 1, Math.floor(y * inv));
    for (let x = rx0; x < rx1; x++) {
      const srcX = Math.min(img.width - 1, Math.floor(x * inv));
      const i = (srcY * img.width + srcX) * 4;
      const r = d[i], g = d[i + 1], b = d[i + 2];
      const v = 0.299 * r + 0.587 * g + 0.114 * b;
      gray[(y - ry0) * rw + (x - rx0)] = v;
      if (x >= gx0 && x < gx1 && y >= gy0 && y < gy1) {
        lumSum += v; n++;
        if (r > th.glareChannel && g > th.glareChannel && b > th.glareChannel) glare++;
      }
    }
  }

  // Variance of the 4-neighbour Laplacian, inside the guide.
  let lSum = 0, lSq = 0, ln = 0;
  for (let y = Math.max(gy0, ry0 + 1); y < Math.min(gy1, ry1 - 1); y++) {
    for (let x = Math.max(gx0, rx0 + 1); x < Math.min(gx1, rx1 - 1); x++) {
      const c = (y - ry0) * rw + (x - rx0);
      const l = gray[c - 1] + gray[c + 1] + gray[c - rw] + gray[c + rw] - 4 * gray[c];
      lSum += l; lSq += l * l; ln++;
    }
  }
  const blurVariance = ln ? lSq / ln - (lSum / ln) ** 2 : 0;

  // Edge density along each border: share of positions along the border with an edge pixel in a thin band.
  const isEdge = (x: number, y: number): boolean => {
    const lx = x - rx0, ly = y - ry0;
    if (lx < 0 || ly < 0 || lx + 1 >= rw || ly + 1 >= rh) return false;
    const c = ly * rw + lx;
    return Math.abs(gray[c + 1] - gray[c]) + Math.abs(gray[c + rw] - gray[c]) > th.edgeGradient;
  };
  const band = (fixed: number, from: number, to: number, horizontal: boolean): number => {
    let hits = 0, total = 0;
    for (let t = from; t < to; t++) {
      let hit = false;
      for (let o = -m; o <= m && !hit; o++) hit = horizontal ? isEdge(t, fixed + o) : isEdge(fixed + o, t);
      total++; if (hit) hits++;
    }
    return total ? hits / total : 0;
  };
  const densities = [
    band(gy0, gx0, gx1, true), band(gy1 - 1, gx0, gx1, true),
    band(gx0, gy0, gy1, false), band(gx1 - 1, gy0, gy1, false),
  ];
  const cardInFrame = densities.filter((e) => e >= th.edgeDensityMin).length >= th.bordersRequired;

  return { luminance: n ? lumSum / n : 0, glareRatio: n ? glare / n : 0, blurVariance, cardInFrame };
}

function clamp(v: number, lo: number, hi: number): number { return Math.min(hi, Math.max(lo, v)); }
