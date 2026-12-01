import type {NormalizedBox} from '../../shared/types.ts';

export interface RawFrameDetection {
  className: string;
  confidence: number;
  bbox: NormalizedBox;
}

export interface TrackedDetection extends RawFrameDetection {
  trackId: string;
  frame: number;
  timestampSec: number;
}

interface ActiveTrack {
  trackId: string;
  className: string;
  bbox: NormalizedBox;
  lastFrame: number;
}

/**
 * Computes Intersection-over-Union (IoU) between two [ymin, xmin, ymax, xmax] bounding boxes.
 */
export function computeBoxIoU(a: NormalizedBox, b: NormalizedBox): number {
  const [ay1, ax1, ay2, ax2] = a;
  const [by1, bx1, by2, bx2] = b;

  const interY1 = Math.max(ay1, by1);
  const interX1 = Math.max(ax1, bx1);
  const interY2 = Math.min(ay2, by2);
  const interX2 = Math.min(ax2, bx2);

  const interW = Math.max(0, interX2 - interX1);
  const interH = Math.max(0, interY2 - interY1);
  const interArea = interW * interH;

  if (interArea <= 0) return 0;

  const areaA = Math.max(0, ay2 - ay1) * Math.max(0, ax2 - ax1);
  const areaB = Math.max(0, by2 - by1) * Math.max(0, bx2 - bx1);
  const union = areaA + areaB - interArea;
  return union > 0 ? interArea / union : 0;
}

/**
 * Stateful multi-frame IoU tracker to maintain consistent track IDs across video frames
 * so the same person or vehicle is not counted multiple times.
 */
export class IoUTracker {
  private tracks: ActiveTrack[] = [];
  private nextId = 1;
  private readonly iouThreshold: number;
  private readonly maxMissedFrames: number;

  constructor(iouThreshold = 0.3, maxMissedFrames = 15) {
    this.iouThreshold = iouThreshold;
    this.maxMissedFrames = maxMissedFrames;
  }

  /**
   * Resets all active tracks and track ID counters.
   */
  reset(): void {
    this.tracks = [];
    this.nextId = 1;
  }

  /**
   * Associates current-frame detections against active tracks and returns tracked records.
   */
  update(
    detections: RawFrameDetection[],
    frame: number,
    timestampSec: number,
  ): TrackedDetection[] {
    this.tracks = this.tracks.filter((t) => frame - t.lastFrame <= this.maxMissedFrames);

    const usedTrackIndices = new Set<number>();
    const results: TrackedDetection[] = [];

    for (const det of detections) {
      let bestTrackIdx = -1;
      let bestIoU = this.iouThreshold;

      for (let i = 0; i < this.tracks.length; i++) {
        if (usedTrackIndices.has(i)) continue;
        const track = this.tracks[i];
        if (track.className !== det.className) continue;
        const iou = computeBoxIoU(track.bbox, det.bbox);
        if (iou >= bestIoU) {
          bestIoU = iou;
          bestTrackIdx = i;
        }
      }

      if (bestTrackIdx !== -1) {
        usedTrackIndices.add(bestTrackIdx);
        const matched = this.tracks[bestTrackIdx];
        matched.bbox = det.bbox;
        matched.lastFrame = frame;
        results.push({
          ...det,
          trackId: matched.trackId,
          frame,
          timestampSec,
        });
      } else {
        const trackId = `TRK-${String(this.nextId++).padStart(3, '0')}`;
        this.tracks.push({
          trackId,
          className: det.className,
          bbox: det.bbox,
          lastFrame: frame,
        });
        results.push({
          ...det,
          trackId,
          frame,
          timestampSec,
        });
      }
    }

    return results;
  }
}
