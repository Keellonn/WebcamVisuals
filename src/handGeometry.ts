import type { NormalizedLandmark } from '@mediapipe/tasks-vision';

export type FingerName = 'thumb' | 'index' | 'middle' | 'ring' | 'pinky';

export interface Point2D {
  x: number;
  y: number;
}

export interface DistanceMeasurement {
  id: string;
  label: string;
  pixels: number;
  normalized: number;
  start: Point2D;
  end: Point2D;
}

export interface HandGeometry {
  palmCenter: Point2D;
  allPoints: Point2D[];
  fingertipPoints: Record<FingerName, Point2D>;
  distanceMeasurements: DistanceMeasurement[];
}

const LANDMARK_INDEX = {
  wrist: 0,
  thumbTip: 4,
  indexMcp: 5,
  indexTip: 8,
  middleMcp: 9,
  middleTip: 12,
  ringMcp: 13,
  ringTip: 16,
  pinkyMcp: 17,
  pinkyTip: 20,
} as const;

const PALM_CENTER_INDICES = [
  LANDMARK_INDEX.wrist,
  LANDMARK_INDEX.indexMcp,
  LANDMARK_INDEX.middleMcp,
  LANDMARK_INDEX.ringMcp,
  LANDMARK_INDEX.pinkyMcp,
];

const FINGERTIP_INDICES: Record<FingerName, number> = {
  thumb: LANDMARK_INDEX.thumbTip,
  index: LANDMARK_INDEX.indexTip,
  middle: LANDMARK_INDEX.middleTip,
  ring: LANDMARK_INDEX.ringTip,
  pinky: LANDMARK_INDEX.pinkyTip,
};

const distance2D = (a: Point2D, b: Point2D): number =>
  Math.hypot(a.x - b.x, a.y - b.y);

const toCanvasPoint = (
  landmark: NormalizedLandmark,
  width: number,
  height: number,
  mirrorX: boolean,
): Point2D => ({
  x: (mirrorX ? 1 - landmark.x : landmark.x) * width,
  y: landmark.y * height,
});

const toNormalizedPoint = (
  landmark: NormalizedLandmark,
  mirrorX: boolean,
): Point2D => ({
  x: mirrorX ? 1 - landmark.x : landmark.x,
  y: landmark.y,
});

export const computePalmCenterNormalized = (
  landmarks: NormalizedLandmark[],
  mirrorX = true,
): Point2D => {
  const total = PALM_CENTER_INDICES.reduce(
    (acc, index) => {
      const point = toNormalizedPoint(landmarks[index], mirrorX);
      acc.x += point.x;
      acc.y += point.y;
      return acc;
    },
    { x: 0, y: 0 },
  );

  return {
    x: total.x / PALM_CENTER_INDICES.length,
    y: total.y / PALM_CENTER_INDICES.length,
  };
};

export const buildHandGeometry = (
  landmarks: NormalizedLandmark[],
  width: number,
  height: number,
  mirrorX = true,
): HandGeometry => {
  const allPoints = landmarks.map((landmark) =>
    toCanvasPoint(landmark, width, height, mirrorX),
  );

  const normalizedPalmCenter = computePalmCenterNormalized(landmarks, mirrorX);
  const palmCenter = {
    x: normalizedPalmCenter.x * width,
    y: normalizedPalmCenter.y * height,
  };

  const fingertipPoints = Object.entries(FINGERTIP_INDICES).reduce(
    (acc, [finger, index]) => {
      acc[finger as FingerName] = allPoints[index];
      return acc;
    },
    {} as Record<FingerName, Point2D>,
  );

  const measurements: DistanceMeasurement[] = [];
  const addMeasurement = (
    id: string,
    label: string,
    start: Point2D,
    end: Point2D,
    startNormalized: Point2D,
    endNormalized: Point2D,
  ): void => {
    measurements.push({
      id,
      label,
      start,
      end,
      pixels: distance2D(start, end),
      normalized: distance2D(startNormalized, endNormalized),
    });
  };

  const normalizedFingertips = Object.entries(FINGERTIP_INDICES).reduce(
    (acc, [finger, index]) => {
      acc[finger as FingerName] = toNormalizedPoint(landmarks[index], mirrorX);
      return acc;
    },
    {} as Record<FingerName, Point2D>,
  );

  (Object.keys(fingertipPoints) as FingerName[]).forEach((finger) => {
    addMeasurement(
      `palm-${finger}`,
      `Palm to ${finger}`,
      palmCenter,
      fingertipPoints[finger],
      normalizedPalmCenter,
      normalizedFingertips[finger],
    );
  });

  const thumbPoint = fingertipPoints.thumb;
  const thumbNormalized = normalizedFingertips.thumb;
  (['index', 'middle', 'ring', 'pinky'] as FingerName[]).forEach((finger) => {
    addMeasurement(
      `thumb-${finger}`,
      `Thumb to ${finger}`,
      thumbPoint,
      fingertipPoints[finger],
      thumbNormalized,
      normalizedFingertips[finger],
    );
  });

  const neighboringPairs: [FingerName, FingerName][] = [
    ['index', 'middle'],
    ['middle', 'ring'],
    ['ring', 'pinky'],
  ];

  neighboringPairs.forEach(([left, right]) => {
    addMeasurement(
      `${left}-${right}`,
      `${left} to ${right}`,
      fingertipPoints[left],
      fingertipPoints[right],
      normalizedFingertips[left],
      normalizedFingertips[right],
    );
  });

  return {
    palmCenter,
    allPoints,
    fingertipPoints,
    distanceMeasurements: measurements,
  };
};
