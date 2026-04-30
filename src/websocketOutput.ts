export interface WebSocketPacket {
  timestampMs: number;
  hands: unknown[];
}

export type WebSocketConnectionState =
  | 'disabled'
  | 'connecting'
  | 'connected'
  | 'disconnected';

export class WebSocketOutput {
  private socket: WebSocket | null = null;
  private reconnectAt = 0;
  private enabled = false;
  private state: WebSocketConnectionState = 'disabled';
  private readonly endpoint: string;
  private readonly onStateChange?: (state: WebSocketConnectionState) => void;

  constructor(
    endpoint = 'ws://localhost:9980',
    onStateChange?: (state: WebSocketConnectionState) => void,
  ) {
    this.endpoint = endpoint;
    this.onStateChange = onStateChange;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled && this.socket) {
      this.socket.close();
      this.socket = null;
    }

    if (!enabled) {
      this.updateState('disabled');
    } else if (!this.socket) {
      this.updateState('disconnected');
    }
  }

  send(packet: WebSocketPacket): void {
    if (!this.enabled) {
      return;
    }

    this.ensureConnected();
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
      return;
    }

    this.socket.send(JSON.stringify(packet));
  }

  getState(): WebSocketConnectionState {
    return this.state;
  }

  private ensureConnected(): void {
    const now = performance.now();
    if (
      this.socket &&
      (this.socket.readyState === WebSocket.OPEN ||
        this.socket.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    if (now < this.reconnectAt) {
      return;
    }

    this.reconnectAt = now + 2000;
    this.updateState('connecting');
    this.socket = new WebSocket(this.endpoint);
    this.socket.addEventListener('open', () => {
      this.updateState('connected');
    });
    this.socket.addEventListener('close', () => {
      this.socket = null;
      this.updateState(this.enabled ? 'disconnected' : 'disabled');
    });
    this.socket.addEventListener('error', () => {
      if (this.socket) {
        this.socket.close();
      }
      this.socket = null;
      this.updateState(this.enabled ? 'disconnected' : 'disabled');
    });
  }

  private updateState(next: WebSocketConnectionState): void {
    if (this.state === next) {
      return;
    }
    this.state = next;
    this.onStateChange?.(next);
  }
}
