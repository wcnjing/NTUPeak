export function makeImageData(w: number, h: number, fill: (x: number, y: number) => [number, number, number]): ImageData {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const [r, g, b] = fill(x, y);
      const i = (y * w + x) * 4;
      data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = 255;
    }
  }
  return { width: w, height: h, data, colorSpace: 'srgb' } as ImageData;
}

/** Box-blur an image (radius r) — used to fake an out-of-focus capture. */
export function boxBlur(img: ImageData, r: number): ImageData {
  const { width: w, height: h, data } = img;
  return makeImageData(w, h, (x, y) => {
    let sr = 0, n = 0;
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const xx = Math.min(w - 1, Math.max(0, x + dx)), yy = Math.min(h - 1, Math.max(0, y + dy));
      sr += data[(yy * w + xx) * 4]; n++;
    }
    const v = sr / n;
    return [v, v, v];
  });
}
