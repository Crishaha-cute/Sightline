import { io, type Socket } from 'socket.io-client';
import type {
  DamageEvent,
  HitConfirmEvent,
  KillFeedEntry,
  MatchEndPayload,
  PlayerInputState,
  RoomSettings,
  RoomSnapshot,
  ShotBroadcast,
  Vec3,
  WorldSnapshot,
} from '../shared/types.ts';

export interface MultiplayerHandlers {
  onConnectionChange: (connected: boolean, pingMs: number) => void;
  onRoomUpdated: (room: RoomSnapshot) => void;
  onRoomKicked: (reason: string) => void;
  onWorldSnapshot: (world: WorldSnapshot) => void;
  onShot: (shot: ShotBroadcast) => void;
  onHitConfirm: (hit: HitConfirmEvent) => void;
  onDamaged: (dmg: DamageEvent) => void;
  onKillFeed: (entry: KillFeedEntry) => void;
  onMatchEnded: (payload: MatchEndPayload) => void;
}

export class MultiplayerClient {
  private socket: Socket;
  private handlers: MultiplayerHandlers;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private lastPingMs = 0;
  private authToken: string | null = null;

  constructor(handlers: MultiplayerHandlers) {
    this.handlers = handlers;

    this.socket = io({
      path: '/socket.io',
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: 12,
      reconnectionDelay: 800,
    });

    this.socket.on('connect', () => {
      if (this.authToken) {
        this.socket.emit('auth:identify', { token: this.authToken });
      }
      this.handlers.onConnectionChange(true, this.lastPingMs);
      this.measurePing();
    });

    this.socket.on('disconnect', () => {
      this.handlers.onConnectionChange(false, this.lastPingMs);
    });

    this.socket.on('room:updated', (room: RoomSnapshot) => {
      this.handlers.onRoomUpdated(room);
    });

    this.socket.on('room:kicked', (payload: { reason?: string }) => {
      this.handlers.onRoomKicked(payload?.reason || 'You were removed from the room.');
    });

    this.socket.on('game:world', (world: WorldSnapshot) => {
      this.handlers.onWorldSnapshot(world);
    });

    this.socket.on('game:shot', (shot: ShotBroadcast) => {
      this.handlers.onShot(shot);
    });

    this.socket.on('game:hit', (hit: HitConfirmEvent) => {
      this.handlers.onHitConfirm(hit);
    });

    this.socket.on('game:damaged', (dmg: DamageEvent) => {
      this.handlers.onDamaged(dmg);
    });

    this.socket.on('game:kill', (entry: KillFeedEntry) => {
      this.handlers.onKillFeed(entry);
    });

    this.socket.on('game:ended', (payload: MatchEndPayload) => {
      this.handlers.onMatchEnded(payload);
    });

    this.pingTimer = setInterval(() => this.measurePing(), 2500);
  }

  public get id(): string {
    return this.socket.id ?? '';
  }

  public get connected(): boolean {
    return this.socket.connected;
  }

  public setAuthToken(token: string | null): void {
    this.authToken = token;
    this.socket.auth = token ? { token } : {};
    if (this.socket.connected) {
      this.socket.emit('auth:identify', { token });
    }
  }

  private measurePing(): void {
    if (!this.socket.connected) return;
    const start = Date.now();
    this.socket.emit('net:ping', start, () => {
      this.lastPingMs = Math.max(1, Date.now() - start);
      this.handlers.onConnectionChange(true, this.lastPingMs);
    });
  }

  public createRoom(
    name: string,
    settings?: Partial<RoomSettings>,
  ): Promise<{ ok: boolean; room?: RoomSnapshot; playerId?: string; error?: string }> {
    return new Promise((resolve) => {
      if (!this.socket.connected) {
        resolve({ ok: false, error: 'Connecting to game server... Please try again.' });
        return;
      }
      this.socket.timeout(6000).emit(
        'room:create',
        { name, settings },
        (err: Error | null, res: { ok: boolean; room?: RoomSnapshot; playerId?: string; error?: string }) => {
          if (err || !res) {
            resolve({ ok: false, error: 'Server timed out while creating room.' });
          } else {
            resolve(res);
          }
        },
      );
    });
  }

  public joinRoom(
    code: string,
    name: string,
  ): Promise<{ ok: boolean; room?: RoomSnapshot; playerId?: string; error?: string }> {
    return new Promise((resolve) => {
      if (!this.socket.connected) {
        resolve({ ok: false, error: 'Connecting to game server... Please try again.' });
        return;
      }
      this.socket.timeout(6000).emit(
        'room:join',
        { code, name },
        (err: Error | null, res: { ok: boolean; room?: RoomSnapshot; playerId?: string; error?: string }) => {
          if (err || !res) {
            resolve({ ok: false, error: 'Server timed out while joining room.' });
          } else {
            resolve(res);
          }
        },
      );
    });
  }

  public leaveRoom(): void {
    this.socket.emit('room:leave');
  }

  public setReady(ready: boolean): void {
    this.socket.emit('room:ready', { ready });
  }

  public updateSettings(settings: Partial<RoomSettings>): Promise<{ ok: boolean; error?: string }> {
    return new Promise((resolve) => {
      this.socket.timeout(4000).emit(
        'room:settings',
        settings,
        (err: Error | null, res: { ok: boolean; error?: string }) => {
          if (err || !res) resolve({ ok: false, error: 'Failed to update settings.' });
          else resolve(res);
        },
      );
    });
  }

  public kickPlayer(targetId: string): Promise<{ ok: boolean; error?: string }> {
    return new Promise((resolve) => {
      this.socket.timeout(4000).emit(
        'room:kick',
        { targetId },
        (err: Error | null, res: { ok: boolean; error?: string }) => {
          if (err || !res) resolve({ ok: false, error: 'Failed to remove player.' });
          else resolve(res);
        },
      );
    });
  }

  public startMatch(): Promise<{ ok: boolean; error?: string }> {
    return new Promise((resolve) => {
      this.socket.timeout(5000).emit('room:start', (err: Error | null, res: { ok: boolean; error?: string }) => {
        if (err || !res) resolve({ ok: false, error: 'Failed to start match.' });
        else resolve(res);
      });
    });
  }

  public returnToLobby(): Promise<{ ok: boolean; error?: string }> {
    return new Promise((resolve) => {
      this.socket.timeout(4000).emit(
        'room:returnLobby',
        (err: Error | null, res: { ok: boolean; error?: string }) => {
          if (err || !res) resolve({ ok: false, error: 'Failed to return to lobby.' });
          else resolve(res);
        },
      );
    });
  }

  public sendInput(input: PlayerInputState): void {
    if (this.socket.connected) {
      this.socket.emit('player:input', input);
    }
  }

  public sendShoot(dir: Vec3): void {
    if (this.socket.connected) {
      this.socket.emit('player:shoot', { dir });
    }
  }

  public sendReload(): void {
    if (this.socket.connected) {
      this.socket.emit('player:reload');
    }
  }

  public dispose(): void {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    this.socket.removeAllListeners();
    this.socket.disconnect();
  }
}
