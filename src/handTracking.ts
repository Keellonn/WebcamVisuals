import {
  FilesetResolver,
  HandLandmarker,
  type NormalizedLandmark,
} from '@mediapipe/tasks-vision';
import { computePalmCenterNormalized, type Point2D } from './handGeometry';

const HAND_LANDMARKER_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const WASM_BASE_PATH =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.34/wasm';

export interface TrackedHand {
  handIndex: number;
  handedness: string;
  rawLandmarks: NormalizedLandmark[];
  smoothedLandmarks: NormalizedLandmark[];
  palmCenter: Point2D;
}

export class HandTrackingController {
  private handLandmarker: HandLandmarker | null = null;
  private readonly maxHands: number;
  private readonly smoothingAlpha: number;
  private previousLandmarks: NormalizedLandmark[][] = [];

  constructor(maxHands = 2, smoothingAlpha = 0.35) {
    this.maxHands = maxHands;
    this.smoothingAlpha = smoothingAlpha;
  }

  async initialize(): Promise<void> {
    if (this.handLandmarker) {
      return;
    }

    const wasmFileset = await FilesetResolver.forVisionTasks(WASM_BASE_PATH);
    this.handLandmarker = await HandLandmarker.createFromOptions(wasmFileset, {
      baseOptions: {
        modelAssetPath: HAND_LANDMARKER_MODEL_URL,
      },
      runningMode: 'VIDEO',
      numHands: this.maxHands,
      minHandDetectionConfidence: 0.6,
      minHandPresenceConfidence: 0.6,
      minTrackingConfidence: 0.5,
    });
  }

  detect(video: HTMLVideoElement, timestampMs: number): TrackedHand[] {
    if (!this.handLandmarker || video.readyState < 2) {
      return [];
    }

    const result = this.handLandmarker.detectForVideo(video, timestampMs);
    const hands = result.landmarks ?? [];
    const handednessInfo = result.handedness ?? [];

    const trackedHands = hands.map((landmarks, handIndex) => {
      const smoothed = this.smoothLandmarks(landmarks, handIndex);
      const handedness = handednessInfo[handIndex]?.[0]?.categoryName ?? 'Unknown';

      return {
        handIndex,
        handedness,
        rawLandmarks: landmarks,
        smoothedLandmarks: smoothed,
        palmCenter: computePalmCenterNormalized(smoothed, true),
      };
    });

    this.previousLandmarks = trackedHands.map((hand) => hand.smoothedLandmarks);
    return trackedHands;
  }

  private smoothLandmarks(
    current: NormalizedLandmark[],
    handIndex: number,
  ): NormalizedLandmark[] {
    const previous = this.previousLandmarks[handIndex];
    if (!previous || previous.length !== current.length) {
      return current.map((landmark) => ({ ...landmark }));
    }

    return current.map((landmark, index) => {
      const last = previous[index];
      // Exponential smoothing helps remove frame-to-frame jitter.
      return {
        x: last.x + (landmark.x - last.x) * this.smoothingAlpha,
        y: last.y + (landmark.y - last.y) * this.smoothingAlpha,
        z: last.z + (landmark.z - last.z) * this.smoothingAlpha,
        visibility:
          last.visibility + (landmark.visibility - last.visibility) * this.smoothingAlpha,
      };
    });
  }
}
