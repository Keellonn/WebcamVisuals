import './style.css';
import { createControls, type VisualControlState } from './controls';
import { buildHandGeometry, type FingerName, type HandGeometry } from './handGeometry';
import { HandTrackingController } from './handTracking';
import { ParticleSystem } from './particles';
import {
  WebSocketOutput,
  type WebSocketConnectionState,
} from './websocketOutput';

const COMPOSITION_WIDTH = 1920;
const COMPOSITION_HEIGHT = 1080;
const FINGERTIP_LABELS: Record<FingerName, string> = {
  thumb: 'Thumb',
  index: 'Index',
  middle: 'Middle',
  ring: 'Ring',
  pinky: 'Pinky',
};
const FINGERTIP_INDICES = {
  thumb: 4,
  index: 8,
  middle: 12,
  ring: 16,
  pinky: 20,
} as const;
const LOCALHOST_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);
const PINCH_ACTIVATION_THRESHOLD = 0.04;
const CLOSED_HAND_THRESHOLD = 0.12;
const FINGER_DOWN_THRESHOLD = 0.105;
const SINGLE_HAND_HYSTERESIS_PX = COMPOSITION_WIDTH * 0.06;

type PalmLabel = 'Left palm' | 'Right palm';

interface PinchPowerupState {
  active: boolean;
  center: { x: number; y: number };
  radius: number;
  rainbowColorIndex: number;
  rainbowGestureWasActive: boolean;
  fillColor: string;
  strokeColor: string;
}

interface RainbowColorStop {
  fill: string;
  stroke: string;
}

const RAINBOW_COLORS: RainbowColorStop[] = [
  { fill: 'rgba(255, 24, 24, 0.28)', stroke: 'rgb(255, 72, 72)' }, // red
  { fill: 'rgba(255, 132, 0, 0.28)', stroke: 'rgb(255, 165, 0)' }, // orange
  { fill: 'rgba(255, 214, 0, 0.28)', stroke: 'rgb(255, 214, 64)' }, // yellow
  { fill: 'rgba(52, 199, 89, 0.28)', stroke: 'rgb(64, 224, 108)' }, // green
  { fill: 'rgba(0, 168, 255, 0.28)', stroke: 'rgb(70, 198, 255)' }, // blue
  { fill: 'rgba(80, 110, 255, 0.28)', stroke: 'rgb(120, 145, 255)' }, // indigo
  { fill: 'rgba(175, 82, 222, 0.28)', stroke: 'rgb(205, 118, 245)' }, // violet
];

interface TestModeState {
  webcamActive: boolean;
  mediapipeLoaded: boolean;
  handDetectionActive: boolean;
  handsDetected: number;
  fps: number;
  websocket: WebSocketConnectionState;
  warning: string;
  error: string;
}

const app = document.querySelector<HTMLDivElement>('#app');
if (!app) {
  throw new Error('Missing #app root element.');
}

app.innerHTML = `
  <main class="layout">
    <section class="stage-shell">
      <canvas id="main-canvas" width="${COMPOSITION_WIDTH}" height="${COMPOSITION_HEIGHT}"></canvas>
      <section id="test-mode-panel" class="test-mode-panel">
        <h3>Test Mode</h3>
        <div class="test-row"><span>Webcam</span><strong id="test-webcam">inactive</strong></div>
        <div class="test-row"><span>MediaPipe</span><strong id="test-mediapipe">not loaded</strong></div>
        <div class="test-row"><span>Hand detection</span><strong id="test-detection">inactive</strong></div>
        <div class="test-row"><span>Hands detected</span><strong id="test-hands">0</strong></div>
        <div class="test-row"><span>Canvas FPS</span><strong id="test-fps">0</strong></div>
        <div class="test-row"><span>WebSocket</span><strong id="test-websocket">disabled</strong></div>
      </section>
    </section>
  </main>
`;

const canvas = document.querySelector<HTMLCanvasElement>('#main-canvas');
const stageShellElement = document.querySelector<HTMLElement>('.stage-shell');
const testModePanelElement = document.querySelector<HTMLElement>('#test-mode-panel');
const testWebcamElement = document.querySelector<HTMLElement>('#test-webcam');
const testMediapipeElement = document.querySelector<HTMLElement>('#test-mediapipe');
const testDetectionElement = document.querySelector<HTMLElement>('#test-detection');
const testHandsElement = document.querySelector<HTMLElement>('#test-hands');
const testFpsElement = document.querySelector<HTMLElement>('#test-fps');
const testWebSocketElement = document.querySelector<HTMLElement>('#test-websocket');
if (
  !canvas ||
  !stageShellElement ||
  !testModePanelElement ||
  !testWebcamElement ||
  !testMediapipeElement ||
  !testDetectionElement ||
  !testHandsElement ||
  !testFpsElement ||
  !testWebSocketElement
) {
  throw new Error('Missing required UI elements.');
}

const ctx = canvas.getContext('2d');
if (!ctx) {
  throw new Error('Could not create 2D canvas context.');
}

const video = document.createElement('video');
video.autoplay = true;
video.muted = true;
video.playsInline = true;

const tracker = new HandTrackingController(2, 0.35);
const particles = new ParticleSystem();
const state: TestModeState = {
  webcamActive: false,
  mediapipeLoaded: false,
  handDetectionActive: false,
  handsDetected: 0,
  fps: 0,
  websocket: 'disabled',
  warning: '',
  error: '',
};
const websocket = new WebSocketOutput('ws://localhost:9980', (nextState) => {
  state.websocket = nextState;
  renderTestModePanel();
});
let controls: VisualControlState;
let trackingLoopStarted = false;
let hasWarnedAboutWebContext = false;
let lastFrameTime = performance.now();
let fpsSmoothing = 0;
let previousSinglePalmLabel: PalmLabel = 'Right palm';
const palmPowerups: Record<'left' | 'right', PinchPowerupState> = {
  left: {
    active: false,
    center: { x: COMPOSITION_WIDTH * 0.25, y: COMPOSITION_HEIGHT * 0.5 },
    radius: 0,
    rainbowColorIndex: 0,
    rainbowGestureWasActive: false,
    fillColor: RAINBOW_COLORS[0].fill,
    strokeColor: RAINBOW_COLORS[0].stroke,
  },
  right: {
    active: false,
    center: { x: COMPOSITION_WIDTH * 0.75, y: COMPOSITION_HEIGHT * 0.5 },
    radius: 0,
    rainbowColorIndex: 0,
    rainbowGestureWasActive: false,
    fillColor: RAINBOW_COLORS[0].fill,
    strokeColor: RAINBOW_COLORS[0].stroke,
  },
};

const getDistanceNormalized = (handGeometry: HandGeometry, id: string): number => {
  const value = handGeometry.distanceMeasurements.find((distance) => distance.id === id);
  return value?.normalized ?? Number.POSITIVE_INFINITY;
};

const isFingerDown = (handGeometry: HandGeometry, finger: FingerName): boolean =>
  getDistanceNormalized(handGeometry, `palm-${finger}`) <= FINGER_DOWN_THRESHOLD;

const fitStageToViewport = (): void => {
  const stage = canvas.parentElement;
  if (!stage) {
    return;
  }

  const maxHeight = window.innerHeight - 28;
  const maxWidth = window.innerWidth - 28;
  const scale = Math.min(maxWidth / COMPOSITION_WIDTH, maxHeight / COMPOSITION_HEIGHT);
  const width = Math.max(320, Math.floor(COMPOSITION_WIDTH * scale));
  const height = Math.max(180, Math.floor(COMPOSITION_HEIGHT * scale));
  stage.style.width = `${width}px`;
  stage.style.height = `${height}px`;
};

const renderTestModePanel = (): void => {
  testModePanelElement.style.display = controls.showTestMode ? 'block' : 'none';
  testWebcamElement.textContent = state.webcamActive ? 'active' : 'inactive';
  testMediapipeElement.textContent = state.mediapipeLoaded ? 'loaded' : 'not loaded';
  testDetectionElement.textContent = state.handDetectionActive ? 'active' : 'inactive';
  testHandsElement.textContent = String(state.handsDetected);
  testFpsElement.textContent = state.fps.toFixed(1);
  testWebSocketElement.textContent = state.websocket;
};

createControls(stageShellElement, (nextState) => {
  controls = nextState;
  websocket.setEnabled(nextState.websocketOutput);
  renderTestModePanel();
});

const drawPlaceholderBackground = (): void => {
  const gradient = ctx.createLinearGradient(0, 0, COMPOSITION_WIDTH, COMPOSITION_HEIGHT);
  gradient.addColorStop(0, '#050913');
  gradient.addColorStop(1, '#111e33');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, COMPOSITION_WIDTH, COMPOSITION_HEIGHT);
};

const drawMirroredVideo = (): void => {
  // Mirror the source feed so motions feel like a selfie camera.
  ctx.save();
  ctx.translate(COMPOSITION_WIDTH, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(video, 0, 0, COMPOSITION_WIDTH, COMPOSITION_HEIGHT);
  ctx.restore();
};

const drawHandVisuals = (handGeometry: HandGeometry, handLabel: string): void => {
  const palmColor = 'rgba(255, 212, 128, 0.95)';
  const lineColor = 'rgba(120, 220, 255, 0.85)';
  const pointColor = 'rgba(255, 255, 255, 0.75)';
  const textColor = '#d8f6ff';

  ctx.strokeStyle = lineColor;
  ctx.lineWidth = 2.5;
  (Object.keys(handGeometry.fingertipPoints) as FingerName[]).forEach((finger) => {
    const fingerPoint = handGeometry.fingertipPoints[finger];
    ctx.beginPath();
    ctx.moveTo(handGeometry.palmCenter.x, handGeometry.palmCenter.y);
    ctx.lineTo(fingerPoint.x, fingerPoint.y);
    ctx.stroke();
  });

  ctx.fillStyle = pointColor;
  handGeometry.allPoints.forEach((point) => {
    ctx.beginPath();
    ctx.arc(point.x, point.y, 3, 0, Math.PI * 2);
    ctx.fill();
  });

  ctx.fillStyle = palmColor;
  ctx.beginPath();
  ctx.arc(handGeometry.palmCenter.x, handGeometry.palmCenter.y, 6, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = textColor;
  ctx.font = '18px Inter, Segoe UI, sans-serif';
  ctx.textAlign = 'left';
  (Object.keys(handGeometry.fingertipPoints) as FingerName[]).forEach((finger) => {
    const point = handGeometry.fingertipPoints[finger];
    ctx.fillText(FINGERTIP_LABELS[finger], point.x + 10, point.y - 10);
  });

  const wrist = handGeometry.allPoints[0];
  ctx.fillStyle = '#fff2b6';
  ctx.font = '16px Inter, Segoe UI, sans-serif';
  ctx.fillText(handLabel, wrist.x + 8, wrist.y + 18);
};

const resolvePalmLabels = (hands: HandGeometry[]): PalmLabel[] => {
  if (hands.length === 0) {
    return [];
  }

  if (hands.length === 1) {
    const centerX = COMPOSITION_WIDTH * 0.5;
    const palmX = hands[0].palmCenter.x;
    if (palmX < centerX - SINGLE_HAND_HYSTERESIS_PX) {
      previousSinglePalmLabel = 'Left palm';
    } else if (palmX > centerX + SINGLE_HAND_HYSTERESIS_PX) {
      previousSinglePalmLabel = 'Right palm';
    }
    return [previousSinglePalmLabel];
  }

  const labels = Array<PalmLabel>(hands.length).fill('Right palm');
  const sortedByX = hands
    .map((hand, index) => ({ index, x: hand.palmCenter.x }))
    .sort((a, b) => a.x - b.x);
  const leftmost = sortedByX[0];
  const rightmost = sortedByX[sortedByX.length - 1];
  if (leftmost) {
    labels[leftmost.index] = 'Left palm';
  }
  if (rightmost) {
    labels[rightmost.index] = 'Right palm';
  }
  return labels;
};

const isHandClosed = (handGeometry: HandGeometry): boolean => {
  const thumbDown = isFingerDown(handGeometry, 'thumb');
  const indexDown = isFingerDown(handGeometry, 'index');
  const middleDown = isFingerDown(handGeometry, 'middle');
  const ringDown = isFingerDown(handGeometry, 'ring');
  const pinkyDown = isFingerDown(handGeometry, 'pinky');

  return (
    thumbDown &&
    indexDown &&
    middleDown &&
    ringDown &&
    pinkyDown &&
    getDistanceNormalized(handGeometry, 'thumb-index') <= CLOSED_HAND_THRESHOLD
  );
};

const updatePinchPowerup = (
  handGeometry: HandGeometry,
  label: PalmLabel,
): void => {
  const key = label === 'Left palm' ? 'left' : 'right';
  const powerup = palmPowerups[key];
  const thumb = handGeometry.fingertipPoints.thumb;
  const index = handGeometry.fingertipPoints.index;
  const pinchDistancePixels = Math.hypot(thumb.x - index.x, thumb.y - index.y);
  const pinchDistanceNormalized =
    handGeometry.distanceMeasurements.find((distance) => distance.id === 'thumb-index')
      ?.normalized ?? pinchDistancePixels / Math.max(COMPOSITION_WIDTH, COMPOSITION_HEIGHT);

  if (isHandClosed(handGeometry)) {
    powerup.active = false;
    powerup.rainbowGestureWasActive = false;
    return;
  }

  if (!powerup.active && pinchDistanceNormalized <= PINCH_ACTIVATION_THRESHOLD) {
    powerup.active = true;
  }

  if (!powerup.active) {
    return;
  }

  powerup.center = {
    x: (thumb.x + index.x) * 0.5,
    y: (thumb.y + index.y) * 0.5,
  };
  powerup.radius = Math.max(6, pinchDistancePixels * 0.5);

  const thumbDown = isFingerDown(handGeometry, 'thumb');
  const indexDown = isFingerDown(handGeometry, 'index');
  const middleDown = isFingerDown(handGeometry, 'middle');
  const ringDown = isFingerDown(handGeometry, 'ring');
  const pinkyDown = isFingerDown(handGeometry, 'pinky');
  const rainbowGestureActive =
    middleDown && ringDown && pinkyDown && !thumbDown && !indexDown;

  if (rainbowGestureActive && !powerup.rainbowGestureWasActive) {
    powerup.rainbowColorIndex =
      (powerup.rainbowColorIndex + 1) % RAINBOW_COLORS.length;
    const nextColor = RAINBOW_COLORS[powerup.rainbowColorIndex];
    powerup.fillColor = nextColor.fill;
    powerup.strokeColor = nextColor.stroke;
  }
  powerup.rainbowGestureWasActive = rainbowGestureActive;
};

const drawPinchPowerup = (powerup: PinchPowerupState): void => {
  if (!powerup.active) {
    return;
  }

  ctx.save();
  ctx.fillStyle = powerup.fillColor;
  ctx.strokeStyle = powerup.strokeColor;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(powerup.center.x, powerup.center.y, powerup.radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
};

const getFingertipParticlePoints = (hands: HandGeometry[]) =>
  hands.flatMap((hand) =>
    (Object.keys(hand.fingertipPoints) as FingerName[]).map((finger) => ({
      finger,
      point: hand.fingertipPoints[finger],
    })),
  );

const drawFrame = (now: number, deltaTime: number): void => {
  const fps = 1 / Math.max(0.0001, deltaTime);
  fpsSmoothing = fpsSmoothing === 0 ? fps : fpsSmoothing * 0.9 + fps * 0.1;
  state.fps = fpsSmoothing;

  drawPlaceholderBackground();

  if (state.webcamActive && controls.showWebcamBackground) {
    drawMirroredVideo();
  }

  const trackedHands =
    state.mediapipeLoaded && state.webcamActive ? tracker.detect(video, now) : [];
  state.handDetectionActive = trackingLoopStarted;
  state.handsDetected = trackedHands.length;
  console.debug(`[tracking] hands detected per frame: ${trackedHands.length}`);

  // Geometry stays separate from tracking so effects can reuse it.
  const handGeometries = trackedHands.map((hand) =>
    buildHandGeometry(hand.smoothedLandmarks, COMPOSITION_WIDTH, COMPOSITION_HEIGHT, true),
  );
  const palmLabels = resolvePalmLabels(handGeometries);
  let leftPalmSeen = false;
  let rightPalmSeen = false;

  handGeometries.forEach((handGeometry, index) => {
    const label = palmLabels[index] ?? 'Right palm';
    if (label === 'Left palm') {
      leftPalmSeen = true;
    } else {
      rightPalmSeen = true;
    }
    drawHandVisuals(handGeometry, label);
    updatePinchPowerup(handGeometry, label);
  });
  if (!leftPalmSeen) {
    palmPowerups.left.active = false;
  }
  if (!rightPalmSeen) {
    palmPowerups.right.active = false;
  }
  drawPinchPowerup(palmPowerups.left);
  drawPinchPowerup(palmPowerups.right);

  particles.updateAndDraw(
    ctx,
    controls.particlesEnabled ? getFingertipParticlePoints(handGeometries) : [],
    controls.particlesEnabled ? 0.35 : 0,
    deltaTime,
  );
  // Keep packet format simple so TouchDesigner mapping is straightforward.
  websocket.send({
    timestampMs: now,
    hands: trackedHands.map((hand, index) => {
      const geometry = handGeometries[index];
      return {
        handedness: hand.handedness,
        palmCenter: hand.palmCenter,
        landmarks: hand.smoothedLandmarks,
        fingertips: {
          thumb: hand.smoothedLandmarks[FINGERTIP_INDICES.thumb],
          index: hand.smoothedLandmarks[FINGERTIP_INDICES.index],
          middle: hand.smoothedLandmarks[FINGERTIP_INDICES.middle],
          ring: hand.smoothedLandmarks[FINGERTIP_INDICES.ring],
          pinky: hand.smoothedLandmarks[FINGERTIP_INDICES.pinky],
        },
        distances: geometry.distanceMeasurements.map((distance) => ({
          id: distance.id,
          label: distance.label,
          pixels: distance.pixels,
          normalized: distance.normalized,
        })),
      };
    }),
  });
  renderTestModePanel();
};

const getWebcamErrorMessage = (error: unknown): string => {
  if (error instanceof DOMException) {
    if (error.name === 'NotAllowedError') {
      return 'Webcam permission was denied. Allow camera access and refresh.';
    }
    if (error.name === 'NotFoundError') {
      return 'No webcam was found. Connect a camera and retry.';
    }
    if (error.name === 'NotReadableError') {
      return 'Webcam is in use by another app. Close other camera apps and retry.';
    }
  }
  return `Webcam startup failed: ${String(error)}`;
};

const startTrackingLoop = (): void => {
  if (trackingLoopStarted) {
    return;
  }
  trackingLoopStarted = true;
  state.handDetectionActive = true;
  console.info('[startup] hand tracking loop started');

  const animate = (now: number): void => {
    const deltaTime = Math.min(0.05, (now - lastFrameTime) / 1000);
    lastFrameTime = now;
    drawFrame(now, deltaTime);
    requestAnimationFrame(animate);
  };
  requestAnimationFrame(animate);
};

const ensureWebContextWarning = (): void => {
  if (hasWarnedAboutWebContext) {
    return;
  }

  const isLocalhost = LOCALHOST_HOSTS.has(window.location.hostname);
  const isHttps = window.location.protocol === 'https:';
  if (!isHttps && !isLocalhost) {
    hasWarnedAboutWebContext = true;
    state.warning =
      'Warning: webcam access may fail unless running on localhost or HTTPS.';
    console.warn('[startup] non-secure context detected; webcam may fail');
  }
};

const start = async (): Promise<void> => {
  ensureWebContextWarning();
  fitStageToViewport();
  window.addEventListener('resize', fitStageToViewport);
  renderTestModePanel();
  startTrackingLoop();

  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error(
      'Webcam API is unavailable. Use Chrome on localhost or HTTPS.',
    );
  }

  await tracker.initialize();
  state.mediapipeLoaded = true;
  console.info('[startup] MediaPipe Hand Landmarker loaded');

  console.info('[startup] webcam permission requested');
  const devices = await navigator.mediaDevices.enumerateDevices();
  const hasVideoInput = devices.some((device) => device.kind === 'videoinput');
  if (!hasVideoInput) {
    throw new Error('No webcam was found. Connect a camera and retry.');
  }

  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: {
      width: { ideal: COMPOSITION_WIDTH },
      height: { ideal: COMPOSITION_HEIGHT },
      frameRate: { ideal: 60, max: 60 },
    },
  });
  video.srcObject = stream;
  await video.play();
  state.webcamActive = true;
  console.info('[startup] webcam stream started');
};

start().catch((error: unknown) => {
  const message = getWebcamErrorMessage(error);
  state.error = message;
  state.webcamActive = false;
  state.handDetectionActive = false;
  renderTestModePanel();
  console.error('[startup] app initialization failed', error);
});
