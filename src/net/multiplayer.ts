import { InputState, Team } from '../types/game';

/**
 * Optional Multiplayer Scaffolding (WebSocket + WebRTC DataChannel)
 *
 * NOTE: Because GitHub Pages hosts static client-side assets with no backend relay,
 * online multiplayer is clearly marked as an optional scaffold. Supply your own
 * WebSocket signaling/relay endpoint to enable live networked rooms, or run the
 * built-in Local Loopback Simulation to verify packet framing and latency handling.
 */

export type ConnectionStatus = 'offline' | 'connecting' | 'connected' | 'loopback' | 'error';

export type NetPacket =
  | { type: 'join_room'; roomCode: string; playerName: string }
  | { type: 'room_joined'; roomCode: string; assignedTeam: Team; peerId: string }
  | { type: 'input_frame'; seq: number; timestamp: number; input: InputState }
  | {
      type: 'state_snapshot';
      tick: number;
      ball: { x: number; y: number; z: number; vx: number; vy: number; vz: number };
      scores: { blue: number; red: number };
    }
  | { type: 'ping'; sentAt: number }
  | { type: 'pong'; sentAt: number };

export interface MultiplayerEvents {
  onStatusChange: (status: ConnectionStatus, detail: string) => void;
  onPacket: (packet: NetPacket) => void;
  onLatencyUpdate: (ms: number) => void;
}

export class MultiplayerScaffoldClient {
  private ws: WebSocket | null = null;
  private pc: RTCPeerConnection | null = null;
  private dataChannel: RTCDataChannel | null = null;
  private status: ConnectionStatus = 'offline';
  private events: MultiplayerEvents;
  private loopbackInterval: number | null = null;
  private seq = 0;

  constructor(events: MultiplayerEvents) {
    this.events = events;
  }

  public getStatus(): ConnectionStatus {
    return this.status;
  }

  /**
   * Attempts connection to an external WebSocket signaling/relay server.
   */
  public connectWebSocket(serverUrl: string, roomCode: string, playerName: string): void {
    this.disconnect();
    const trimmed = serverUrl.trim();
    if (!trimmed.startsWith('ws://') && !trimmed.startsWith('wss://')) {
      this.setStatus('error', 'Relay URL must start with ws:// or wss://');
      return;
    }

    this.setStatus('connecting', `Connecting to ${trimmed}...`);
    try {
      const ws = new WebSocket(trimmed);
      this.ws = ws;

      ws.addEventListener('open', () => {
        this.setStatus('connected', `Connected to room ${roomCode}`);
        this.sendPacket({
          type: 'join_room',
          roomCode,
          playerName,
        });
      });

      ws.addEventListener('message', (ev) => {
        try {
          const pkt = JSON.parse(String(ev.data)) as NetPacket;
          if (pkt.type === 'pong') {
            this.events.onLatencyUpdate(Math.max(1, Math.round(performance.now() - pkt.sentAt)));
          }
          this.events.onPacket(pkt);
        } catch {
          // Ignore malformed relay payloads
        }
      });

      ws.addEventListener('error', () => {
        this.setStatus(
          'error',
          'Could not reach relay server (expected when no backend is hosted).'
        );
      });

      ws.addEventListener('close', () => {
        if (this.status === 'connected' || this.status === 'connecting') {
          this.setStatus('offline', 'Disconnected from relay server.');
        }
      });
    } catch {
      this.setStatus('error', 'WebSocket initialization failed.');
    }
  }

  /**
   * Optional WebRTC peer offer helper (requires exchanging SDP via a signaling channel).
   */
  public async createWebRTCOfferScaffold(): Promise<string> {
    this.disconnect();
    const pc = new RTCPeerConnection({
      iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
    });
    this.pc = pc;
    this.dataChannel = pc.createDataChannel('ragdoll-soccer-inputs', {
      ordered: false,
      maxRetransmits: 0,
    });
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    return JSON.stringify(offer);
  }

  /**
   * Built-in local loopback diagnostic so users can test packet serialization
   * and input framing without hosting a server.
   */
  public startLocalLoopbackTest(roomCode: string): void {
    this.disconnect();
    this.setStatus('loopback', `Local loopback active for room ${roomCode} (0 external servers)`);

    this.events.onPacket({
      type: 'room_joined',
      roomCode,
      assignedTeam: 'blue',
      peerId: 'local-loopback-peer',
    });

    this.loopbackInterval = window.setInterval(() => {
      const simulatedRtt = Math.round(14 + Math.random() * 12);
      this.events.onLatencyUpdate(simulatedRtt);
      this.seq += 1;
      const samplePacket: NetPacket = {
        type: 'ping',
        sentAt: performance.now(),
      };
      // Round-trip JSON serialize/parse verification
      const decoded = JSON.parse(JSON.stringify(samplePacket)) as NetPacket;
      this.events.onPacket(decoded);
    }, 1000);
  }

  public sendInputFrame(input: InputState): void {
    this.seq += 1;
    this.sendPacket({
      type: 'input_frame',
      seq: this.seq,
      timestamp: performance.now(),
      input,
    });
  }

  public sendPacket(packet: NetPacket): void {
    const payload = JSON.stringify(packet);
    if (this.dataChannel && this.dataChannel.readyState === 'open') {
      this.dataChannel.send(payload);
    } else if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(payload);
    }
  }

  public disconnect(): void {
    if (this.loopbackInterval !== null) {
      clearInterval(this.loopbackInterval);
      this.loopbackInterval = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    if (this.dataChannel) {
      this.dataChannel.close();
      this.dataChannel = null;
    }
    if (this.pc) {
      this.pc.close();
      this.pc = null;
    }
    this.setStatus('offline', 'Offline (Local / Bot modes active)');
  }

  private setStatus(status: ConnectionStatus, detail: string): void {
    this.status = status;
    this.events.onStatusChange(status, detail);
  }
}

export function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = 'BLOX-';
  for (let i = 0; i < 4; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}
