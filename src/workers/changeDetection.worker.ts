import { detectChangeRegionsFromBuffers, type AffineMatrix } from '../lib/changeDetection.ts';

export interface ChangeWorkerRequest {
  beforeBuffer: ArrayBuffer;
  afterBuffer: ArrayBuffer;
  width: number;
  height: number;
  sensitivity: number;
  minAreaPixels: number;
  gsdMetersPerPixel: number | null;
  affine: AffineMatrix;
}

self.onmessage = (event: MessageEvent<ChangeWorkerRequest>) => {
  const {
    beforeBuffer,
    afterBuffer,
    width,
    height,
    sensitivity,
    minAreaPixels,
    gsdMetersPerPixel,
    affine,
  } = event.data;

  const beforeRgba = new Uint8ClampedArray(beforeBuffer);
  const afterRgba = new Uint8ClampedArray(afterBuffer);

  const result = detectChangeRegionsFromBuffers(beforeRgba, afterRgba, width, height, {
    sensitivity,
    minAreaPixels,
    gsdMetersPerPixel,
    tileSize: 16,
    affine,
  });

  self.postMessage(result);
};
