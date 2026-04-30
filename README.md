# Webcam Visual Effects Starter

Browser-based webcam visual-effects foundation built with Vite + TypeScript + Canvas 2D + MediaPipe Hand Landmarker.

This README is intentionally detailed so you (or a future agent) can quickly re-learn the project even after a long break.

## Project Goals

- Provide a clean, modular baseline for creative webcam visuals.
- Track up to 2 full hands in the browser.
- Measure palm/finger distances for reactive visual logic.
- Render with a 1920x1080 OBS-friendly composition.
- Support transparent overlay mode for Browser Source usage.
- Keep code easy to modify (clear module boundaries and comments).

## Current Scope (What This Version Does)

- Opens webcam and mirrors video like a selfie camera.
- Loads MediaPipe Hand Landmarker in video mode.
- Tracks all 21 landmarks per hand.
- Computes palm center from stable palm landmarks.
- Draws:
  - all landmark dots
  - palm-to-fingertip lines
  - fingertip labels
  - subtle fingertip particles
- Computes distance sets:
  - palm -> each fingertip
  - thumb -> each other fingertip
  - index-middle, middle-ring, ring-pinky
- Shows in-app startup/test status panels.
- Optionally publishes JSON over WebSocket for external tools.

## Out of Scope (For Later)

- Gesture-triggered mode switching.
- Advanced effect presets and powerups.
- Recording/export pipeline.
- Production deployment automation.

## Tech Stack

- Vite
- TypeScript
- HTML Canvas 2D
- `@mediapipe/tasks-vision` (Hand Landmarker)

## File-By-File Project Map

### Root

- `index.html`
  - Minimal app shell with `#app` mount element.
- `package.json`
  - Scripts: `dev`, `build`, `preview`.
  - Dependencies include MediaPipe tasks vision.
- `README.md`
  - This project memory and operation guide.

### Source

- `src/main.ts`
  - App entrypoint and integration layer.
  - Creates stage canvas and UI panels.
  - Handles startup sequence (MediaPipe + webcam + render loop).
  - Renders video, hand overlays, debug distances, particles.
  - Maintains startup status and test-mode state.
  - Sends optional WebSocket packets.

- `src/handTracking.ts`
  - Encapsulates MediaPipe setup and frame detection.
  - Loads model/wasm runtime.
  - Detects hands with `detectForVideo`.
  - Smooths landmarks using exponential smoothing.

- `src/handGeometry.ts`
  - Pure geometry/math module.
  - Converts normalized landmarks to canvas coordinates.
  - Computes palm center.
  - Produces all requested distance measurements.

- `src/particles.ts`
  - Lightweight particle system for fingertip trails.
  - Handles spawn/update/draw with fade, shrink, and drift.

- `src/controls.ts`
  - Builds right-side controls UI.
  - Stores state toggles (webcam background, transparent mode, debug, labels, particles, websocket).

- `src/websocketOutput.ts`
  - Manages optional websocket connection state.
  - Sends per-frame JSON when enabled.
  - Exposes `disabled/connecting/connected/disconnected` states.

- `src/style.css`
  - App layout, stage styling, control panel styling.
  - Startup Status and Test Mode panel styles.

## Runtime Flow (Important for Future Editing)

1. `main.ts` renders UI immediately so canvas is visible before webcam/model load.
2. Render loop starts right away and draws a placeholder background.
3. MediaPipe model loads.
4. Webcam permission is requested and stream is started.
5. Each frame:
   - hand detection runs
   - geometry is computed
   - visuals and particles are drawn
   - optional websocket packet is emitted
   - status/test panels are updated

## How to Run

1. Install Node.js 20+ (if needed): [nodejs.org](https://nodejs.org/)
2. Install dependencies:

```bash
npm install
```

3. Start dev server:

```bash
npm run dev
```

4. Open URL shown in terminal (usually `http://localhost:5173`).
5. Allow webcam permissions in browser.

## How to Test Locally

1. Use Chrome.
2. Run `npm install`.
3. Run `npm run dev`.
4. Open `http://localhost:5173`.
5. Click **Allow** for camera.
6. Wave one or two hands in frame.
7. Verify Startup/Test panels:
   - Webcam: `active`
   - MediaPipe: `loaded`
   - Hand detection: `active`
   - Hands detected: changes live
   - Canvas FPS: > 0
   - WebSocket: correct state for toggle

### Startup Console Logs You Should See

- webcam permission requested
- webcam stream started
- MediaPipe Hand Landmarker loaded
- hand tracking loop started
- hands detected per frame

## Troubleshooting Checklist

- Use Chrome.
- Run on `localhost` or HTTPS.
- Allow camera permissions.
- Close other apps using webcam.
- Refresh after permission changes.
- Check browser console.
- Ensure full hand is visible with good lighting.

### Common Fixes

- Black screen:
  - Enable `Webcam background`.
  - Confirm permission is granted.
  - Check if another app is locking the camera.
- Permission denied:
  - Re-allow camera in site permissions and refresh.
- MediaPipe loading failure:
  - Verify internet connection (model/wasm fetched remotely).
  - Check console network errors.
- No hands detected:
  - Improve lighting.
  - Keep entire hand visible and steady.

## OBS Browser Source Notes

1. Add Browser Source in OBS.
2. Set URL to local or hosted app.
3. Set width `1920`, height `1080`.
4. For overlay:
   - enable `Transparent mode`
   - disable `Webcam background`

## TouchDesigner Notes

- Enable `WebSocket output` in app.
- Default endpoint: `ws://localhost:9980`.
- Packet includes timestamp, handedness, landmarks, palm center, fingertips, and distances.
- A local websocket server/bridge can route this JSON into TouchDesigner operators.

## Quick Resume Notes (For Future Sessions)

If you come back later, check these first:

1. `src/main.ts` for startup/render flow and status panels.
2. `src/handGeometry.ts` for all measurement math.
3. `src/handTracking.ts` for model settings and smoothing.
4. `README.md` goals/scope sections before adding new features.

When extending, prefer:

- geometry/math changes in `handGeometry.ts`
- visual style changes in `main.ts` and `style.css`
- control toggles in `controls.ts`
- transport/output changes in `websocketOutput.ts`
