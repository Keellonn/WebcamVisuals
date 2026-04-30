export interface VisualControlState {
  showWebcamBackground: boolean;
  particlesEnabled: boolean;
  showTestMode: boolean;
  websocketOutput: boolean;
}

const defaultState: VisualControlState = {
  showWebcamBackground: true,
  particlesEnabled: true,
  showTestMode: false,
  websocketOutput: false,
};

type ControlsChangeHandler = (state: VisualControlState) => void;

export const createControls = (
  root: HTMLElement,
  onChange: ControlsChangeHandler,
): { getState: () => VisualControlState } => {
  const state: VisualControlState = { ...defaultState };
  const panel = document.createElement('aside');
  panel.className = 'control-panel';
  panel.innerHTML = `
    <h2>Controls</h2>
    <label><input type="checkbox" data-key="showWebcamBackground" checked /> Webcam background</label>
    <label><input type="checkbox" data-key="particlesEnabled" checked /> Particles</label>
    <label><input type="checkbox" data-key="showTestMode" /> Show test mode panel</label>
    <label><input type="checkbox" data-key="websocketOutput" /> WebSocket output</label>
    <p class="hint">WebSocket endpoint: ws://localhost:9980</p>
  `;

  panel.addEventListener('input', (event) => {
    const target = event.target as HTMLInputElement;
    const key = target.dataset.key;
    if (!key) {
      return;
    }

    switch (key) {
      case 'showWebcamBackground':
      case 'particlesEnabled':
      case 'showTestMode':
      case 'websocketOutput':
        state[key] = target.checked;
        break;
      default:
        return;
    }

    onChange({ ...state });
  });

  root.appendChild(panel);
  onChange({ ...state });

  return {
    getState: () => ({ ...state }),
  };
};
