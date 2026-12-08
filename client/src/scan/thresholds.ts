export interface Thresholds {
  luminanceMin: number;
  luminanceMax: number;
  glareMax: number;         // max share of pixels with R,G,B > glareChannel inside the guide
  glareChannel: number;
  blurMin: number;          // min variance of Laplacian (grayscale, 640 px width)
  edgeDensityMin: number;   // min edge density along a guide border
  bordersRequired: number;  // of 4 borders
  edgeGradient: number;     // |dx|+|dy| gradient that counts as an edge pixel
  analysisWidth: number;
  autoCaptureHoldMs: number;
}

export const DEFAULT_THRESHOLDS: Thresholds = {
  luminanceMin: 70,
  luminanceMax: 210,
  glareMax: 0.03,
  glareChannel: 245,
  blurMin: 120,
  edgeDensityMin: 0.25,
  bordersRequired: 3,
  edgeGradient: 10,
  analysisWidth: 640,
  autoCaptureHoldMs: 1000,
};
