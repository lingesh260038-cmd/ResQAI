import type { NormalizedBox } from '../../shared/types.ts';

export interface Point2D {
  x: number;
  y: number;
}

/** 2D affine matrix mapping target (x, y) -> source (a*x + b*y + c, d*x + e*y + f) */
export interface AffineMatrix {
  a: number;
  b: number;
  c: number;
  d: number;
  e: number;
  f: number;
}

export const IDENTITY_AFFINE: AffineMatrix = {
  a: 1,
  b: 0,
  c: 0,
  d: 0,
  e: 1,
  f: 0,
};

/**
 * Solves a 3x3 linear system using Gaussian elimination with partial pivoting.
 */
function solve3x3(m: number[][], rhs: number[]): [number, number, number] | null {
  const A = m.map((row, idx) => [...row, rhs[idx]]);

  for (let col = 0; col < 3; col++) {
    let maxRow = col;
    for (let r = col + 1; r < 3; r++) {
      if (Math.abs(A[r][col]) > Math.abs(A[maxRow][col])) {
        maxRow = r;
      }
    }
    [A[col], A[maxRow]] = [A[maxRow], A[col]];

    if (Math.abs(A[col][col]) < 1e-9) {
      return null;
    }

    for (let r = col + 1; r < 3; r++) {
      const factor = A[r][col] / A[col][col];
      for (let k = col; k < 4; k++) {
        A[r][k] -= factor * A[col][k];
      }
    }
  }

  const x2 = A[2][3] / A[2][2];
  const x1 = (A[1][3] - A[1][2] * x2) / A[1][1];
  const x0 = (A[0][3] - A[0][1] * x1 - A[0][2] * x2) / A[0][0];
  return [x0, x1, x2];
}

/**
 * Computes an affine transform mapping `afterPoints` -> `beforePoints` from 3 matching point pairs.
 * Falls back to identity if points are collinear.
 */
export function solveAffineFromThreePoints(
  beforePoints: [Point2D, Point2D, Point2D],
  afterPoints: [Point2D, Point2D, Point2D],
): AffineMatrix {
  const mat = afterPoints.map((p) => [p.x, p.y, 1]);
  const rhsX = beforePoints.map((p) => p.x);
  const rhsY = beforePoints.map((p) => p.y);

  const solX = solve3x3(mat, rhsX);
  const solY = solve3x3(mat, rhsY);

  if (!solX || !solY) {
    return { ...IDENTITY_AFFINE };
  }

  return {
    a: solX[0],
    b: solX[1],
    c: solX[2],
    d: solY[0],
    e: solY[1],
    f: solY[2],
  };
}

export interface ChangeTileGridResult {
  cols: number;
  rows: number;
  tileSize: number;
  width: number;
  height: number;
  heatmapValues: number[]; // normalized 0..1 per tile
  regions: Array<{
    id: string;
    bbox: NormalizedBox;
    pixelCount: number;
    areaSqM: number | null;
    meanDiff: number;
    severity: 'low' | 'moderate' | 'high';
  }>;
}

/**
 * Normalizes brightness of two RGBA image buffers, compares overlapping tiles using
 * color and structural gradient difference, filters isolated noise tiles, and groups
 * connected changed tiles into bounding regions.
 */
export function detectChangeRegionsFromBuffers(
  beforeRgba: Uint8ClampedArray,
  afterRgba: Uint8ClampedArray,
  width: number,
  height: number,
  options: {
    sensitivity: number; // 0.1..1.0 (higher = lower threshold, more sensitive)
    minAreaPixels: number;
    gsdMetersPerPixel: number | null;
    tileSize?: number;
    affine?: AffineMatrix;
  },
): ChangeTileGridResult {
  const tileSize = options.tileSize ?? 16;
  const affine = options.affine ?? IDENTITY_AFFINE;
  const cols = Math.max(1, Math.floor(width / tileSize));
  const rows = Math.max(1, Math.floor(height / tileSize));

  // Compute global mean luminance for brightness normalization
  const totalPixels = width * height;
  let sumBefore = 0;
  let sumAfter = 0;
  for (let i = 0; i < totalPixels; i++) {
    const idx = i * 4;
    sumBefore +=
      0.299 * beforeRgba[idx] + 0.587 * beforeRgba[idx + 1] + 0.114 * beforeRgba[idx + 2];
    sumAfter += 0.299 * afterRgba[idx] + 0.587 * afterRgba[idx + 1] + 0.114 * afterRgba[idx + 2];
  }
  const meanBefore = totalPixels > 0 ? sumBefore / totalPixels : 1;
  const meanAfter = totalPixels > 0 ? sumAfter / totalPixels : 1;
  const gainAfter = meanAfter > 1 ? Math.min(2, Math.max(0.5, meanBefore / meanAfter)) : 1;

  const heatmapValues: number[] = new Array(cols * rows).fill(0);
  const rawActive: boolean[] = new Array(cols * rows).fill(false);

  // Threshold drops as sensitivity increases
  const threshold = Math.max(14, 78 - options.sensitivity * 58);

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      let colorDiffSum = 0;
      let structDiffSum = 0;
      let sampleCount = 0;

      for (let py = r * tileSize; py < (r + 1) * tileSize && py < height; py++) {
        for (let px = c * tileSize; px < (c + 1) * tileSize && px < width; px++) {
          const sx = Math.round(affine.a * px + affine.b * py + affine.c);
          const sy = Math.round(affine.d * px + affine.e * py + affine.f);
          if (sx < 0 || sx >= width || sy < 0 || sy >= height) continue;

          const bIdx = (sy * width + sx) * 4;
          const aIdx = (py * width + px) * 4;

          const ar = Math.min(255, afterRgba[aIdx] * gainAfter);
          const ag = Math.min(255, afterRgba[aIdx + 1] * gainAfter);
          const ab = Math.min(255, afterRgba[aIdx + 2] * gainAfter);

          const dr = Math.abs(beforeRgba[bIdx] - ar);
          const dg = Math.abs(beforeRgba[bIdx + 1] - ag);
          const db = Math.abs(beforeRgba[bIdx + 2] - ab);
          const colorDiff = (dr + dg + db) / 3;
          colorDiffSum += colorDiff;

          // Simple horizontal gradient difference for structural change
          if (px + 1 < width && sx + 1 < width) {
            const bNext = (sy * width + sx + 1) * 4;
            const aNext = (py * width + px + 1) * 4;
            const bLum =
              0.3 * beforeRgba[bIdx] + 0.59 * beforeRgba[bIdx + 1] + 0.11 * beforeRgba[bIdx + 2];
            const bLumN =
              0.3 * beforeRgba[bNext] + 0.59 * beforeRgba[bNext + 1] + 0.11 * beforeRgba[bNext + 2];
            const aLum =
              (0.3 * afterRgba[aIdx] + 0.59 * afterRgba[aIdx + 1] + 0.11 * afterRgba[aIdx + 2]) *
              gainAfter;
            const aLumN =
              (0.3 * afterRgba[aNext] + 0.59 * afterRgba[aNext + 1] + 0.11 * afterRgba[aNext + 2]) *
              gainAfter;
            structDiffSum += Math.abs(Math.abs(bLumN - bLum) - Math.abs(aLumN - aLum));
          }
          sampleCount += 1;
        }
      }

      const avgDiff =
        sampleCount > 0 ? (0.7 * colorDiffSum + 0.3 * structDiffSum) / sampleCount : 0;
      const tIdx = r * cols + c;
      heatmapValues[tIdx] = Math.min(1, avgDiff / 90);
      rawActive[tIdx] = avgDiff >= threshold;
    }
  }

  // Filter isolated single-tile noise (keep tile only if it has >=1 active 8-neighbor or very high diff)
  const filteredActive = rawActive.map((active, idx) => {
    if (!active) return false;
    const r = Math.floor(idx / cols);
    const c = idx % cols;
    let neighbors = 0;
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const nr = r + dr;
        const nc = c + dc;
        if (nr >= 0 && nr < rows && nc >= 0 && nc < cols && rawActive[nr * cols + nc]) {
          neighbors += 1;
        }
      }
    }
    return neighbors >= 1 || heatmapValues[idx] > 0.75;
  });

  // Group connected tiles via BFS
  const visited = new Array(cols * rows).fill(false);
  const regions: ChangeTileGridResult['regions'] = [];
  let regId = 1;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const startIdx = r * cols + c;
      if (!filteredActive[startIdx] || visited[startIdx]) continue;

      const queue: Array<[number, number]> = [[r, c]];
      visited[startIdx] = true;
      let minR = r;
      let maxR = r;
      let minC = c;
      let maxC = c;
      let tileCount = 0;
      let diffAccum = 0;

      while (queue.length > 0) {
        const [cr, cc] = queue.shift()!;
        const cIdx = cr * cols + cc;
        tileCount += 1;
        diffAccum += heatmapValues[cIdx] * 90;
        minR = Math.min(minR, cr);
        maxR = Math.max(maxR, cr);
        minC = Math.min(minC, cc);
        maxC = Math.max(maxC, cc);

        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            if (dr === 0 && dc === 0) continue;
            const nr = cr + dr;
            const nc = cc + dc;
            if (nr >= 0 && nr < rows && nc >= 0 && nc < cols) {
              const nIdx = nr * cols + nc;
              if (filteredActive[nIdx] && !visited[nIdx]) {
                visited[nIdx] = true;
                queue.push([nr, nc]);
              }
            }
          }
        }
      }

      const pixelCount = tileCount * tileSize * tileSize;
      if (pixelCount < options.minAreaPixels) continue;

      const meanDiff = diffAccum / tileCount;
      const ymin = Math.round(((minR * tileSize) / height) * 1000);
      const xmin = Math.round(((minC * tileSize) / width) * 1000);
      const ymax = Math.min(1000, Math.round((((maxR + 1) * tileSize) / height) * 1000));
      const xmax = Math.min(1000, Math.round((((maxC + 1) * tileSize) / width) * 1000));

      const areaSqM =
        options.gsdMetersPerPixel !== null && options.gsdMetersPerPixel > 0
          ? Number((pixelCount * options.gsdMetersPerPixel * options.gsdMetersPerPixel).toFixed(1))
          : null;

      const severity: 'low' | 'moderate' | 'high' =
        meanDiff >= 52 ? 'high' : meanDiff >= 34 ? 'moderate' : 'low';

      regions.push({
        id: `CHG-${String(regId++).padStart(3, '0')}`,
        bbox: [ymin, xmin, ymax, xmax],
        pixelCount,
        areaSqM,
        meanDiff: Number(meanDiff.toFixed(1)),
        severity,
      });
    }
  }

  return {
    cols,
    rows,
    tileSize,
    width,
    height,
    heatmapValues,
    regions: regions.sort((a, b) => b.pixelCount - a.pixelCount),
  };
}
