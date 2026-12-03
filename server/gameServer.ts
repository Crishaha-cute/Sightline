import crypto from 'crypto';
import type { Server as SocketIOServer, Socket } from 'socket.io';
import { getMapById, groundHeightAt } from '../src/shared/maps.ts';
import { getPlayerEyePosition, raycastPlayers, raycastWorld, stepPlayerPhysics } from '../src/shared/physics.ts';
import type { SightlineDb } from './db.ts';
import {
  DEFAULT_ROOM_SETTINGS,
  KNIFE_CONFIG,
  OPERATOR_ACCENT_COLORS,
  ROOM_LIMITS,
  SNIPER_CONFIG,
  type DamageEvent,
  type GameMode,
  type HitConfirmEvent,
  type KillFeedEntry,
  type LobbyPlayer,
  type MapId,
  type MatchEndPayload,
  type ModeWorldState,
  type PlayerInputState,
  type PlayerMatchSummary,
  type PlayerNetState,
  type RoomPhase,
  type RoomSettings,
  type RoomSnapshot,
  type ShotBroadcast,
  type Vec3,
  type WeaponId,
  type WorldSnapshot,
  type ZoomLevel,
} from '../src/shared/types.ts';

interface ServerPlayer {
  id: string;
  userId: number | null;
  name: string;
  color: string;
  ready: boolean;
  pingMs: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  grounded: boolean;
  sprinting: boolean;
  crouching: boolean;
  lean: number;
  aiming: boolean;
  zoomLevel: ZoomLevel;
  weapon: WeaponId;
  hp: number;
  alive: boolean;
  respawnAt: number;
  spawnProtectedUntil: number;
  ammo: number;
  lastShotAt: number;
  reloadingUntil: number;
  reloadStartedAt: number;
  kills: number;
  deaths: number;
  headshots: number;
  score: number;
  roundWins: number;
  vantageAccum: number;
  lastZoneTickAt: number;
  shotsFired: number;
  shotsHit: number;
  lastProcessedSeq: number;
  lastInputAt: number;
  inputTimeBudgetSec: number;
}

interface ServerRoom {
  code: string;
  hostId: string;
  phase: RoomPhase;
  settings: RoomSettings;
  players: Map<string, ServerPlayer>;
  createdAt: number;
  lastActivityAt: number;
  countdownEndsAt: number;
  matchStartedAt: number;
  matchEndsAt: number;
  // Mode state
  roundNumber: number;
  roundStartedAt: number;
  roundIntermissionEndsAt: number;
  lastRoundWinnerName: string | null;
  safeZoneX: number;
  safeZoneZ: number;
  safeZoneRadius: number;
  safeZoneShrinking: boolean;
  vantageIndex: number;
  vantageRotatesAt: number;
  vantageHolderId: string | null;
  vantageHolderName: string | null;
  vantageContested: boolean;
}

interface RateBucket {
  count: number;
  resetAt: number;
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ROOM_CODE_REGEX = /^[A-Z2-9]{6}$/;
const ALLOWED_MAPS: ReadonlySet<MapId> = new Set(['outpost_ridge', 'canyon_foundry']);
const ALLOWED_MODES: ReadonlySet<GameMode> = new Set(['ffa', 'elimination', 'one_in_chamber', 'king_of_vantage']);
const ONE_IN_CHAMBER_RELOAD_MS = 4500;
const VANTAGE_ROTATION_MS = 45_000;
const SAFE_ZONE_START_RADIUS = 66;
const SAFE_ZONE_MIN_RADIUS = 7;
const SAFE_ZONE_SHRINK_DELAY_MS = 8000;
const SAFE_ZONE_SHRINK_RATE_MPS = 1.25;

export function sanitizeNickname(raw: unknown): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Please enter a valid callsign.' };
  }
  // Strip any HTML/control characters and collapse whitespace
  const cleaned = raw
    .replace(/<[^>]*>/g, '')
    .replace(/[^a-zA-Z0-9 _\-.]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (cleaned.length < ROOM_LIMITS.minNameLength) {
    return { ok: false, error: `Nickname must be at least ${ROOM_LIMITS.minNameLength} characters.` };
  }
  if (cleaned.length > ROOM_LIMITS.maxNameLength) {
    return { ok: true, value: cleaned.slice(0, ROOM_LIMITS.maxNameLength).trim() };
  }
  return { ok: true, value: cleaned };
}

export function sanitizeRoomCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const code = raw.toUpperCase().replace(/[^A-Z0-9]/g, '').trim();
  return ROOM_CODE_REGEX.test(code) ? code : null;
}

function clampFinite(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, val));
}

export class GameServer {
  private io: SocketIOServer;
  private db: SightlineDb | null;
  private rooms: Map<string, ServerRoom>;
  private socketToRoom: Map<string, string>;
  private socketToUserId: Map<string, number>;
  private actionRates: Map<string, RateBucket>;
  private tickTimer: ReturnType<typeof setInterval> | null;
  private cleanupTimer: ReturnType<typeof setInterval> | null;

  constructor(io: SocketIOServer, db?: SightlineDb) {
    this.io = io;
    this.db = db ?? null;
    this.rooms = new Map();
    this.socketToRoom = new Map();
    this.socketToUserId = new Map();
    this.actionRates = new Map();
    this.tickTimer = null;
    this.cleanupTimer = null;

    this.bindSocketHandlers();
    this.startLoops();
  }

  private resolveSocketAuth(socket: Socket, rawToken: unknown): void {
    if (!this.db || typeof rawToken !== 'string' || !rawToken.trim()) {
      this.socketToUserId.delete(socket.id);
      return;
    }
    const user = this.db.getUserBySessionToken(rawToken.trim());
    if (user) {
      this.socketToUserId.set(socket.id, user.id);
    } else {
      this.socketToUserId.delete(socket.id);
    }
  }

  public getStats(): { rooms: number; players: number } {
    let players = 0;
    for (const room of this.rooms.values()) {
      players += room.players.size;
    }
    return { rooms: this.rooms.size, players };
  }

  public dispose(): void {
    if (this.tickTimer) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = null;
    }
    this.rooms.clear();
    this.socketToRoom.clear();
    this.socketToUserId.clear();
    this.actionRates.clear();
  }

  private checkRateLimit(socketId: string, maxPerWindow: number, windowMs: number): boolean {
    const now = Date.now();
    const bucket = this.actionRates.get(socketId);
    if (!bucket || now >= bucket.resetAt) {
      this.actionRates.set(socketId, { count: 1, resetAt: now + windowMs });
      return true;
    }
    bucket.count += 1;
    return bucket.count <= maxPerWindow;
  }

  private generateUniqueRoomCode(): string {
    for (let attempt = 0; attempt < 50; attempt++) {
      const bytes = crypto.randomBytes(ROOM_LIMITS.codeLength);
      let code = '';
      for (let i = 0; i < ROOM_LIMITS.codeLength; i++) {
        code += CODE_CHARS[bytes[i] % CODE_CHARS.length];
      }
      if (!this.rooms.has(code)) {
        return code;
      }
    }
    throw new Error('Unable to allocate unique room code.');
  }

  private pickAvailableColor(room: ServerRoom): string {
    const used = new Set<string>();
    for (const p of room.players.values()) {
      used.add(p.color);
    }
    for (const c of OPERATOR_ACCENT_COLORS) {
      if (!used.has(c)) return c;
    }
    return OPERATOR_ACCENT_COLORS[room.players.size % OPERATOR_ACCENT_COLORS.length];
  }

  private pickSpawnPoint(room: ServerRoom, excludePlayerId?: string): { x: number; y: number; z: number; yaw: number } {
    const map = getMapById(room.settings.mapId);
    const livingOthers: ServerPlayer[] = [];
    for (const p of room.players.values()) {
      if (p.id !== excludePlayerId && p.alive) {
        livingOthers.push(p);
      }
    }

    if (livingOthers.length === 0) {
      const idx = Math.floor(Math.random() * map.spawns.length);
      const sp = map.spawns[idx];
      return {
        x: sp.x,
        y: Math.max(sp.y, groundHeightAt(map.id, sp.x, sp.z)),
        z: sp.z,
        yaw: sp.yaw,
      };
    }

    // Score each spawn by minimum distance to any living enemy (pick among safest top 3)
    const scored = map.spawns.map((sp) => {
      let minDist = Infinity;
      for (const enemy of livingOthers) {
        const d = Math.hypot(enemy.x - sp.x, enemy.z - sp.z);
        if (d < minDist) minDist = d;
      }
      return { sp, minDist };
    });

    scored.sort((a, b) => b.minDist - a.minDist);
    const poolSize = Math.min(3, scored.length);
    const chosen = scored[Math.floor(Math.random() * poolSize)].sp;
    return {
      x: chosen.x,
      y: Math.max(chosen.y, groundHeightAt(map.id, chosen.x, chosen.z)),
      z: chosen.z,
      yaw: chosen.yaw,
    };
  }

  private createServerPlayer(id: string, name: string, color: string): ServerPlayer {
    return {
      id,
      userId: this.socketToUserId.get(id) ?? null,
      name,
      color,
      ready: false,
      pingMs: 0,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: 0,
      pitch: 0,
      grounded: true,
      sprinting: false,
      crouching: false,
      lean: 0,
      aiming: false,
      zoomLevel: 0,
      weapon: 'sniper',
      hp: SNIPER_CONFIG.maxHealth,
      alive: true,
      respawnAt: 0,
      spawnProtectedUntil: 0,
      ammo: SNIPER_CONFIG.magazineSize,
      lastShotAt: 0,
      reloadingUntil: 0,
      reloadStartedAt: 0,
      kills: 0,
      deaths: 0,
      headshots: 0,
      score: 0,
      roundWins: 0,
      vantageAccum: 0,
      lastZoneTickAt: 0,
      shotsFired: 0,
      shotsHit: 0,
      lastProcessedSeq: 0,
      lastInputAt: Date.now(),
      inputTimeBudgetSec: 0.25,
    };
  }

  private getMaxAmmo(room: ServerRoom): number {
    return room.settings.gameMode === 'one_in_chamber' ? 1 : SNIPER_CONFIG.magazineSize;
  }

  private getReloadDurationMs(room: ServerRoom): number {
    return room.settings.gameMode === 'one_in_chamber' ? ONE_IN_CHAMBER_RELOAD_MS : SNIPER_CONFIG.reloadDurationMs;
  }

  private getRoundWinsTarget(room: ServerRoom): number {
    return room.settings.scoreLimit > 0 ? Math.min(10, Math.max(1, room.settings.scoreLimit)) : 3;
  }

  private isPlayerInVantageZone(room: ServerRoom, p: ServerPlayer): boolean {
    if (room.settings.gameMode !== 'king_of_vantage' || !p.alive) return false;
    const map = getMapById(room.settings.mapId);
    const zone = map.vantageZones[room.vantageIndex % map.vantageZones.length];
    if (!zone) return false;
    const horizDist = Math.hypot(p.x - zone.x, p.z - zone.z);
    return horizDist <= zone.radius && p.y >= zone.y - 1.1;
  }

  private serializeRoom(room: ServerRoom): RoomSnapshot {
    const now = Date.now();
    const players: LobbyPlayer[] = [];
    for (const p of room.players.values()) {
      players.push({
        id: p.id,
        name: p.name,
        isHost: p.id === room.hostId,
        ready: p.ready,
        color: p.color,
        pingMs: p.pingMs,
      });
    }

    const countdownSeconds =
      room.phase === 'countdown' ? Math.max(0, Math.ceil((room.countdownEndsAt - now) / 1000)) : 0;
    const timeRemainingSeconds =
      room.phase === 'playing'
        ? Math.max(0, Math.ceil((room.matchEndsAt - now) / 1000))
        : room.settings.durationSeconds;

    return {
      code: room.code,
      hostId: room.hostId,
      phase: room.phase,
      settings: { ...room.settings },
      players,
      countdownSeconds,
      timeRemainingSeconds,
      createdAt: room.createdAt,
    };
  }

  private serializeWorld(room: ServerRoom): WorldSnapshot {
    const now = Date.now();
    const maxAmmo = this.getMaxAmmo(room);
    const reloadDur = this.getReloadDurationMs(room);
    const players: PlayerNetState[] = [];
    let aliveCount = 0;

    for (const p of room.players.values()) {
      if (p.alive) aliveCount += 1;
      const reloading = p.reloadingUntil > now;
      const reloadProgress = reloading
        ? Math.max(0, Math.min(1, (now - p.reloadStartedAt) / reloadDur))
        : 0;
      players.push({
        id: p.id,
        name: p.name,
        color: p.color,
        x: Math.round(p.x * 1000) / 1000,
        y: Math.round(p.y * 1000) / 1000,
        z: Math.round(p.z * 1000) / 1000,
        vx: Math.round(p.vx * 1000) / 1000,
        vy: Math.round(p.vy * 1000) / 1000,
        vz: Math.round(p.vz * 1000) / 1000,
        yaw: Math.round(p.yaw * 10000) / 10000,
        pitch: Math.round(p.pitch * 10000) / 10000,
        hp: p.hp,
        alive: p.alive,
        respawnRemainingMs: p.alive || p.respawnAt === 0 ? 0 : Math.max(0, p.respawnAt - now),
        spawnProtected: p.alive && p.spawnProtectedUntil > now,
        aiming: p.aiming,
        zoomLevel: p.zoomLevel,
        reloading,
        reloadProgress,
        ammo: p.ammo,
        maxAmmo,
        kills: p.kills,
        deaths: p.deaths,
        headshots: p.headshots,
        score: p.score,
        roundWins: p.roundWins,
        shotsFired: p.shotsFired,
        shotsHit: p.shotsHit,
        lastProcessedSeq: p.lastProcessedSeq,
        grounded: p.grounded,
        sprinting: p.sprinting,
        crouching: p.crouching,
        lean: Math.round(p.lean * 100) / 100,
        weapon: p.weapon,
      });
    }

    const map = getMapById(room.settings.mapId);
    const activeVantage =
      room.settings.gameMode === 'king_of_vantage' && map.vantageZones.length > 0
        ? map.vantageZones[room.vantageIndex % map.vantageZones.length]
        : null;

    const modeState: ModeWorldState = {
      gameMode: room.settings.gameMode,
      roundNumber: room.roundNumber,
      roundWinsTarget: this.getRoundWinsTarget(room),
      roundIntermissionMs:
        room.roundIntermissionEndsAt > now ? Math.max(0, room.roundIntermissionEndsAt - now) : 0,
      lastRoundWinnerName: room.lastRoundWinnerName,
      aliveCount,
      safeZone:
        room.settings.gameMode === 'elimination'
          ? {
              x: room.safeZoneX,
              z: room.safeZoneZ,
              radius: Math.round(room.safeZoneRadius * 100) / 100,
              shrinking: room.safeZoneShrinking,
            }
          : null,
      vantageZone: activeVantage
        ? {
            x: activeVantage.x,
            y: activeVantage.y,
            z: activeVantage.z,
            radius: activeVantage.radius,
            label: activeVantage.label,
            holderId: room.vantageHolderId,
            holderName: room.vantageHolderName,
            contested: room.vantageContested,
            rotatesInSeconds: Math.max(0, Math.ceil((room.vantageRotatesAt - now) / 1000)),
          }
        : null,
    };

    return {
      serverTime: now,
      phase: room.phase,
      timeRemainingSeconds:
        room.phase === 'playing'
          ? Math.max(0, Math.ceil((room.matchEndsAt - now) / 1000))
          : room.settings.durationSeconds,
      countdownSeconds:
        room.phase === 'countdown' ? Math.max(0, Math.ceil((room.countdownEndsAt - now) / 1000)) : 0,
      players,
      modeState,
    };
  }

  private broadcastRoomState(room: ServerRoom): void {
    this.io.to(room.code).emit('room:updated', this.serializeRoom(room));
  }

  private spawnPlayerForMatch(room: ServerRoom, p: ServerPlayer, now: number): void {
    const sp = this.pickSpawnPoint(room, p.id);
    p.x = sp.x;
    p.y = sp.y;
    p.z = sp.z;
    p.vx = 0;
    p.vy = 0;
    p.vz = 0;
    p.yaw = sp.yaw;
    p.pitch = 0;
    p.grounded = true;
    p.sprinting = false;
    p.crouching = false;
    p.lean = 0;
    p.aiming = false;
    p.zoomLevel = 0;
    p.weapon = 'sniper';
    p.hp = SNIPER_CONFIG.maxHealth;
    p.alive = true;
    p.respawnAt = 0;
    p.spawnProtectedUntil = now + SNIPER_CONFIG.spawnProtectionMs;
    p.ammo = this.getMaxAmmo(room);
    p.reloadingUntil = 0;
    p.reloadStartedAt = 0;
    p.lastZoneTickAt = now;
  }

  private startEliminationRound(room: ServerRoom, now: number): void {
    room.roundNumber += 1;
    room.roundStartedAt = now;
    room.roundIntermissionEndsAt = 0;
    room.lastRoundWinnerName = null;
    room.safeZoneX = 0;
    room.safeZoneZ = 0;
    room.safeZoneRadius = SAFE_ZONE_START_RADIUS;
    room.safeZoneShrinking = false;

    const map = getMapById(room.settings.mapId);
    const shuffledSpawns = [...map.spawns].sort(() => Math.random() - 0.5);
    let idx = 0;
    for (const p of room.players.values()) {
      const sp = shuffledSpawns[idx % shuffledSpawns.length];
      idx += 1;
      p.x = sp.x;
      p.y = Math.max(sp.y, groundHeightAt(map.id, sp.x, sp.z));
      p.z = sp.z;
      p.vx = 0;
      p.vy = 0;
      p.vz = 0;
      p.yaw = sp.yaw;
      p.pitch = 0;
      p.grounded = true;
      p.sprinting = false;
      p.crouching = false;
      p.lean = 0;
      p.aiming = false;
      p.zoomLevel = 0;
      p.weapon = 'sniper';
      p.hp = SNIPER_CONFIG.maxHealth;
      p.alive = true;
      p.respawnAt = 0;
      p.spawnProtectedUntil = now + 1800;
      p.ammo = this.getMaxAmmo(room);
      p.reloadingUntil = 0;
      p.reloadStartedAt = 0;
      p.lastZoneTickAt = now;
    }
  }

  private checkEliminationRoundEnd(room: ServerRoom, now: number): void {
    if (room.settings.gameMode !== 'elimination' || room.phase !== 'playing') return;
    if (room.roundIntermissionEndsAt > 0) return;

    const alivePlayers = Array.from(room.players.values()).filter((p) => p.alive);
    if (alivePlayers.length > 1) return;

    const targetWins = this.getRoundWinsTarget(room);
    if (alivePlayers.length === 1) {
      const survivor = alivePlayers[0];
      survivor.roundWins += 1;
      survivor.score = survivor.roundWins;
      room.lastRoundWinnerName = survivor.name;
      if (survivor.roundWins >= targetWins) {
        this.finishMatch(room);
        return;
      }
    } else {
      room.lastRoundWinnerName = 'Draw Round';
    }

    room.roundIntermissionEndsAt = now + 3200;
  }

  private beginMatchCountdown(room: ServerRoom): void {
    const now = Date.now();
    room.phase = 'countdown';
    room.countdownEndsAt = now + 3200;
    room.lastActivityAt = now;

    // Initialize mode-specific match state
    room.roundNumber = 1;
    room.roundStartedAt = room.countdownEndsAt;
    room.roundIntermissionEndsAt = 0;
    room.lastRoundWinnerName = null;
    room.safeZoneX = 0;
    room.safeZoneZ = 0;
    room.safeZoneRadius = SAFE_ZONE_START_RADIUS;
    room.safeZoneShrinking = false;
    room.vantageIndex = 0;
    room.vantageRotatesAt = room.countdownEndsAt + VANTAGE_ROTATION_MS;
    room.vantageHolderId = null;
    room.vantageHolderName = null;
    room.vantageContested = false;

    const maxAmmo = this.getMaxAmmo(room);

    // Reset all player match stats and place them at separated spawns
    const map = getMapById(room.settings.mapId);
    const shuffledSpawns = [...map.spawns].sort(() => Math.random() - 0.5);
    let idx = 0;
    for (const p of room.players.values()) {
      const sp = shuffledSpawns[idx % shuffledSpawns.length];
      idx += 1;
      p.x = sp.x;
      p.y = Math.max(sp.y, groundHeightAt(map.id, sp.x, sp.z));
      p.z = sp.z;
      p.vx = 0;
      p.vy = 0;
      p.vz = 0;
      p.yaw = sp.yaw;
      p.pitch = 0;
      p.grounded = true;
      p.sprinting = false;
      p.crouching = false;
      p.lean = 0;
      p.aiming = false;
      p.zoomLevel = 0;
      p.weapon = 'sniper';
      p.hp = SNIPER_CONFIG.maxHealth;
      p.alive = true;
      p.respawnAt = 0;
      p.spawnProtectedUntil = now + 4500;
      p.ammo = maxAmmo;
      p.lastShotAt = 0;
      p.reloadingUntil = 0;
      p.reloadStartedAt = 0;
      p.kills = 0;
      p.deaths = 0;
      p.headshots = 0;
      p.score = 0;
      p.roundWins = 0;
      p.vantageAccum = 0;
      p.lastZoneTickAt = now;
      p.shotsFired = 0;
      p.shotsHit = 0;
      p.lastProcessedSeq = 0;
      p.lastInputAt = now;
      p.inputTimeBudgetSec = 0.28;
    }

    this.broadcastRoomState(room);
    this.io.to(room.code).emit('game:world', this.serializeWorld(room));
  }

  private finishMatch(room: ServerRoom): void {
    if (room.phase === 'ended') return;
    const now = Date.now();
    room.phase = 'ended';
    room.lastActivityAt = now;

    const sorted = Array.from(room.players.values()).sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (b.kills !== a.kills) return b.kills - a.kills;
      if (a.deaths !== b.deaths) return a.deaths - b.deaths;
      return b.headshots - a.headshots;
    });

    const topScore = sorted[0]?.score ?? 0;
    const isDraw =
      sorted.length >= 2 &&
      sorted[0].score === sorted[1].score &&
      sorted[0].kills === sorted[1].kills &&
      sorted[0].deaths === sorted[1].deaths;
    const winner = !isDraw && sorted.length > 0 ? sorted[0] : null;

    const standings: PlayerMatchSummary[] = sorted.map((p) => {
      const accuracy = p.shotsFired > 0 ? Math.round((p.shotsHit / p.shotsFired) * 100) : 0;
      const kdRatio = p.deaths > 0 ? Math.round((p.kills / p.deaths) * 100) / 100 : p.kills;
      return {
        id: p.id,
        name: p.name,
        color: p.color,
        kills: p.kills,
        deaths: p.deaths,
        headshots: p.headshots,
        score: p.score,
        roundWins: p.roundWins,
        shotsFired: p.shotsFired,
        shotsHit: p.shotsHit,
        accuracy,
        kdRatio,
        isWinner: winner ? p.id === winner.id : p.score === topScore && topScore > 0,
      };
    });

    const payload: MatchEndPayload = {
      roomCode: room.code,
      mapId: room.settings.mapId,
      gameMode: room.settings.gameMode,
      durationPlayedSeconds: Math.max(1, Math.round((now - room.matchStartedAt) / 1000)),
      winnerId: winner?.id ?? null,
      winnerName: winner ? winner.name : isDraw ? 'Draw' : 'Match Complete',
      isDraw,
      standings,
    };

    if (this.db) {
      for (const p of room.players.values()) {
        const uid = p.userId ?? this.socketToUserId.get(p.id) ?? null;
        if (uid !== null) {
          try {
            this.db.recordMatchStats(uid, {
              kills: p.kills,
              deaths: p.deaths,
              headshots: p.headshots,
              won: winner ? p.id === winner.id : false,
            });
          } catch (err) {
            console.error('[SIGHTLINE] Failed to record match stats:', err);
          }
        }
      }
    }

    this.broadcastRoomState(room);
    this.io.to(room.code).emit('game:ended', payload);
  }

  private leaveCurrentRoom(socket: Socket): void {
    const code = this.socketToRoom.get(socket.id);
    if (!code) return;
    this.socketToRoom.delete(socket.id);
    socket.leave(code);

    const room = this.rooms.get(code);
    if (!room) return;

    room.players.delete(socket.id);
    room.lastActivityAt = Date.now();

    if (room.players.size === 0) {
      this.rooms.delete(code);
      return;
    }

    // Transfer host if host left
    if (room.hostId === socket.id) {
      const nextHost = room.players.values().next().value;
      if (nextHost) {
        room.hostId = nextHost.id;
        nextHost.ready = true;
      }
    }

    // If match was active and only 1 player remains, end match cleanly
    if ((room.phase === 'playing' || room.phase === 'countdown') && room.players.size < 2) {
      this.finishMatch(room);
      return;
    }

    if (room.phase === 'playing' && room.settings.gameMode === 'elimination') {
      this.checkEliminationRoundEnd(room, Date.now());
    }

    this.broadcastRoomState(room);
  }

  private bindSocketHandlers(): void {
    this.io.on('connection', (socket: Socket) => {
      // Resolve optional authenticated session from handshake
      const authHandshake = socket.handshake.auth as { token?: unknown } | undefined;
      if (authHandshake?.token) {
        this.resolveSocketAuth(socket, authHandshake.token);
      }

      // Allow client to attach or clear its authenticated session on sign-in / sign-out
      socket.on('auth:identify', (payload: { token?: unknown }) => {
        this.resolveSocketAuth(socket, payload?.token ?? null);
        const code = this.socketToRoom.get(socket.id);
        if (code) {
          const room = this.rooms.get(code);
          const player = room?.players.get(socket.id);
          if (player) {
            player.userId = this.socketToUserId.get(socket.id) ?? null;
          }
        }
      });

      // Lightweight latency ping
      socket.on('net:ping', (clientTime: unknown, ack?: (serverTime: number) => void) => {
        if (typeof ack === 'function') {
          ack(Date.now());
        }
        const code = this.socketToRoom.get(socket.id);
        if (code && typeof clientTime === 'number' && Number.isFinite(clientTime)) {
          const room = this.rooms.get(code);
          const player = room?.players.get(socket.id);
          if (player) {
            const est = Math.max(0, Math.min(999, Math.round(Date.now() - clientTime)));
            player.pingMs = est;
          }
        }
      });

      // CREATE ROOM
      socket.on(
        'room:create',
        (
          payload: { name?: unknown; settings?: Partial<RoomSettings> },
          ack?: (res: { ok: boolean; room?: RoomSnapshot; playerId?: string; error?: string }) => void,
        ) => {
          if (!this.checkRateLimit(socket.id, 12, 10_000)) {
            ack?.({ ok: false, error: 'Too many requests. Please wait a moment.' });
            return;
          }

          const nick = sanitizeNickname(payload?.name);
          if (!nick.ok) {
            ack?.({ ok: false, error: nick.error });
            return;
          }

          // Leave any prior room cleanly
          this.leaveCurrentRoom(socket);

          const code = this.generateUniqueRoomCode();
          const now = Date.now();
          const settings = this.mergeSettings(DEFAULT_ROOM_SETTINGS, payload?.settings);

          const room: ServerRoom = {
            code,
            hostId: socket.id,
            phase: 'lobby',
            settings,
            players: new Map(),
            createdAt: now,
            lastActivityAt: now,
            countdownEndsAt: 0,
            matchStartedAt: 0,
            matchEndsAt: 0,
            roundNumber: 1,
            roundStartedAt: 0,
            roundIntermissionEndsAt: 0,
            lastRoundWinnerName: null,
            safeZoneX: 0,
            safeZoneZ: 0,
            safeZoneRadius: SAFE_ZONE_START_RADIUS,
            safeZoneShrinking: false,
            vantageIndex: 0,
            vantageRotatesAt: 0,
            vantageHolderId: null,
            vantageHolderName: null,
            vantageContested: false,
          };

          const hostPlayer = this.createServerPlayer(socket.id, nick.value, OPERATOR_ACCENT_COLORS[0]);
          hostPlayer.ready = true;
          room.players.set(socket.id, hostPlayer);

          this.rooms.set(code, room);
          this.socketToRoom.set(socket.id, code);
          socket.join(code);

          const snapshot = this.serializeRoom(room);
          ack?.({ ok: true, room: snapshot, playerId: socket.id });
        },
      );

      // JOIN ROOM
      socket.on(
        'room:join',
        (
          payload: { code?: unknown; name?: unknown },
          ack?: (res: { ok: boolean; room?: RoomSnapshot; playerId?: string; error?: string }) => void,
        ) => {
          if (!this.checkRateLimit(socket.id, 15, 10_000)) {
            ack?.({ ok: false, error: 'Too many join attempts. Please wait a moment.' });
            return;
          }

          const code = sanitizeRoomCode(payload?.code);
          if (!code) {
            ack?.({ ok: false, error: 'Invalid room code. Enter a 6-character room code.' });
            return;
          }

          const nick = sanitizeNickname(payload?.name);
          if (!nick.ok) {
            ack?.({ ok: false, error: nick.error });
            return;
          }

          const room = this.rooms.get(code);
          if (!room) {
            ack?.({ ok: false, error: `Room "${code}" does not exist or has expired.` });
            return;
          }

          // Prevent duplicate player identity in the same room
          if (room.players.has(socket.id)) {
            ack?.({ ok: true, room: this.serializeRoom(room), playerId: socket.id });
            return;
          }

          if (room.players.size >= ROOM_LIMITS.maxPlayers) {
            ack?.({ ok: false, error: `Room "${code}" is full (${ROOM_LIMITS.maxPlayers}/${ROOM_LIMITS.maxPlayers}).` });
            return;
          }

          if ((room.phase === 'playing' || room.phase === 'countdown') && !room.settings.allowMidMatchJoin) {
            ack?.({ ok: false, error: 'This match is already in progress and mid-match join is disabled.' });
            return;
          }

          // Prevent duplicate nicknames inside the same room
          const lowerTarget = nick.value.toLowerCase();
          for (const existing of room.players.values()) {
            if (existing.name.toLowerCase() === lowerTarget) {
              ack?.({ ok: false, error: `The callsign "${nick.value}" is already taken in this room.` });
              return;
            }
          }

          // Leave any prior room cleanly
          this.leaveCurrentRoom(socket);

          const color = this.pickAvailableColor(room);
          const player = this.createServerPlayer(socket.id, nick.value, color);
          if (room.phase === 'playing') {
            this.spawnPlayerForMatch(room, player, Date.now());
            player.ready = true;
          }

          room.players.set(socket.id, player);
          room.lastActivityAt = Date.now();
          this.socketToRoom.set(socket.id, code);
          socket.join(code);

          const snapshot = this.serializeRoom(room);
          ack?.({ ok: true, room: snapshot, playerId: socket.id });
          this.broadcastRoomState(room);

          if (room.phase === 'playing' || room.phase === 'countdown') {
            socket.emit('game:world', this.serializeWorld(room));
          }
        },
      );

      // LEAVE ROOM
      socket.on('room:leave', () => {
        this.leaveCurrentRoom(socket);
      });

      // TOGGLE READY
      socket.on('room:ready', (payload: { ready?: unknown }) => {
        if (!this.checkRateLimit(socket.id, 20, 5_000)) return;
        const code = this.socketToRoom.get(socket.id);
        if (!code) return;
        const room = this.rooms.get(code);
        if (!room || room.phase !== 'lobby') return;
        const player = room.players.get(socket.id);
        if (!player) return;

        player.ready = typeof payload?.ready === 'boolean' ? payload.ready : !player.ready;
        room.lastActivityAt = Date.now();
        this.broadcastRoomState(room);
      });

      // UPDATE MATCH SETTINGS (HOST ONLY)
      socket.on(
        'room:settings',
        (
          payload: Partial<RoomSettings>,
          ack?: (res: { ok: boolean; error?: string }) => void,
        ) => {
          if (!this.checkRateLimit(socket.id, 25, 5_000)) {
            ack?.({ ok: false, error: 'Rate limit exceeded.' });
            return;
          }
          const code = this.socketToRoom.get(socket.id);
          if (!code) return;
          const room = this.rooms.get(code);
          if (!room) return;
          if (room.hostId !== socket.id) {
            ack?.({ ok: false, error: 'Only the room host can modify match settings.' });
            return;
          }
          if (room.phase !== 'lobby') {
            ack?.({ ok: false, error: 'Settings can only be changed in the lobby.' });
            return;
          }

          room.settings = this.mergeSettings(room.settings, payload);
          room.lastActivityAt = Date.now();
          this.broadcastRoomState(room);
          ack?.({ ok: true });
        },
      );

      // KICK PLAYER (HOST ONLY)
      socket.on(
        'room:kick',
        (
          payload: { targetId?: unknown },
          ack?: (res: { ok: boolean; error?: string }) => void,
        ) => {
          const code = this.socketToRoom.get(socket.id);
          if (!code) return;
          const room = this.rooms.get(code);
          if (!room || room.hostId !== socket.id) {
            ack?.({ ok: false, error: 'Only the host can remove players.' });
            return;
          }
          const targetId = typeof payload?.targetId === 'string' ? payload.targetId : '';
          if (!targetId || targetId === socket.id || !room.players.has(targetId)) {
            ack?.({ ok: false, error: 'Player not found in room.' });
            return;
          }

          room.players.delete(targetId);
          this.socketToRoom.delete(targetId);
          const targetSocket = this.io.sockets.sockets.get(targetId);
          if (targetSocket) {
            targetSocket.leave(code);
            targetSocket.emit('room:kicked', { reason: 'You were removed from the room by the host.' });
          }

          room.lastActivityAt = Date.now();
          this.broadcastRoomState(room);
          ack?.({ ok: true });
        },
      );

      // START MATCH (HOST ONLY)
      socket.on(
        'room:start',
        (ack?: (res: { ok: boolean; error?: string }) => void) => {
          const code = this.socketToRoom.get(socket.id);
          if (!code) {
            ack?.({ ok: false, error: 'You are not in a room.' });
            return;
          }
          const room = this.rooms.get(code);
          if (!room) {
            ack?.({ ok: false, error: 'Room not found.' });
            return;
          }
          if (room.hostId !== socket.id) {
            ack?.({ ok: false, error: 'Only the room host can start the match.' });
            return;
          }
          if (room.phase !== 'lobby' && room.phase !== 'ended') {
            ack?.({ ok: false, error: 'Match is already running.' });
            return;
          }
          if (room.players.size < ROOM_LIMITS.minPlayers) {
            ack?.({
              ok: false,
              error: `At least ${ROOM_LIMITS.minPlayers} players are required to start a match.`,
            });
            return;
          }

          // Verify all non-host players are ready when starting from lobby
          if (room.phase === 'lobby') {
            const unready = Array.from(room.players.values()).filter(
              (p) => p.id !== room.hostId && !p.ready,
            );
            if (unready.length > 0) {
              ack?.({
                ok: false,
                error: `Waiting for ${unready.map((p) => p.name).join(', ')} to ready up.`,
              });
              return;
            }
          }

          this.beginMatchCountdown(room);
          ack?.({ ok: true });
        },
      );

      // RETURN TO LOBBY AFTER MATCH END (HOST ONLY)
      socket.on('room:returnLobby', (ack?: (res: { ok: boolean; error?: string }) => void) => {
        const code = this.socketToRoom.get(socket.id);
        if (!code) return;
        const room = this.rooms.get(code);
        if (!room || room.hostId !== socket.id) {
          ack?.({ ok: false, error: 'Only the host can return the room to lobby.' });
          return;
        }
        room.phase = 'lobby';
        for (const p of room.players.values()) {
          p.ready = p.id === room.hostId;
        }
        room.lastActivityAt = Date.now();
        this.broadcastRoomState(room);
        ack?.({ ok: true });
      });

      // PLAYER MOVEMENT INPUT (Authoritative Server Step)
      socket.on('player:input', (input: Partial<PlayerInputState>) => {
        const code = this.socketToRoom.get(socket.id);
        if (!code) return;
        const room = this.rooms.get(code);
        if (!room || (room.phase !== 'playing' && room.phase !== 'countdown')) return;
        const player = room.players.get(socket.id);
        if (!player || !player.alive) return;

        const now = Date.now();
        // Refill anti-speedhack input time budget smoothly (absorbs real-world network packet bursts cleanly)
        const wallDeltaSec = Math.min(0.25, Math.max(0, (now - player.lastInputAt) / 1000));
        player.lastInputAt = now;
        player.inputTimeBudgetSec = Math.min(0.28, player.inputTimeBudgetSec + wallDeltaSec * 1.08);

        const seq = typeof input?.seq === 'number' && Number.isFinite(input.seq) ? Math.floor(input.seq) : player.lastProcessedSeq;
        if (seq < player.lastProcessedSeq) return;
        player.lastProcessedSeq = seq;

        const yaw = clampFinite(input?.yaw, -Math.PI * 1000, Math.PI * 1000, player.yaw);
        const pitch = clampFinite(input?.pitch, -1.42, 1.42, player.pitch);
        player.yaw = yaw;
        player.pitch = pitch;

        const weapon: WeaponId = input?.weapon === 'knife' ? 'knife' : 'sniper';
        if (weapon !== player.weapon) {
          player.weapon = weapon;
          if (weapon === 'knife' && player.reloadingUntil > now) {
            player.reloadingUntil = 0;
            player.reloadStartedAt = 0;
          }
        }

        const aiming = weapon === 'sniper' && Boolean(input?.aiming);
        const zoomRaw = clampFinite(input?.zoomLevel, 0, 3, 0);
        player.aiming = aiming;
        player.zoomLevel = (aiming ? Math.max(1, Math.round(zoomRaw)) : 0) as ZoomLevel;

        const crouching = Boolean(input?.crouching);
        const leanRaw = clampFinite(input?.lean, -1, 1, 0);
        const lean = leanRaw > 0.2 ? 1 : leanRaw < -0.2 ? -1 : 0;
        player.crouching = crouching;
        player.lean = lean;

        // Freeze horizontal movement during initial 3-2-1 countdown, allow looking around
        if (room.phase === 'countdown') {
          player.vx = 0;
          player.vz = 0;
          player.sprinting = false;
          player.inputTimeBudgetSec = 0.28;
          return;
        }

        const forward = clampFinite(input?.forward, -1, 1, 0);
        const right = clampFinite(input?.right, -1, 1, 0);
        const sprint = Boolean(input?.sprint) && !aiming && !crouching && forward > 0.25;
        const jump = Boolean(input?.jump);
        if (jump && player.grounded) {
          player.crouching = false;
        }
        const requestedDt = clampFinite(input?.dt, 0.005, 0.05, 1 / 30);
        const dt = Math.min(requestedDt, player.inputTimeBudgetSec);
        if (dt < 0.001) return;
        player.inputTimeBudgetSec = Math.max(0, player.inputTimeBudgetSec - dt);

        player.sprinting = sprint;

        const map = getMapById(room.settings.mapId);
        stepPlayerPhysics(
          player,
          { forward, right, jump, sprint, aiming, crouching: player.crouching, weapon: player.weapon, yaw },
          map,
          dt,
        );
      });

      // PLAYER RELOAD REQUEST (Authoritative)
      socket.on('player:reload', () => {
        const code = this.socketToRoom.get(socket.id);
        if (!code) return;
        const room = this.rooms.get(code);
        if (!room || room.phase !== 'playing') return;
        const player = room.players.get(socket.id);
        if (!player || !player.alive || player.weapon !== 'sniper') return;

        const now = Date.now();
        if (player.reloadingUntil > now) return;
        const maxAmmo = this.getMaxAmmo(room);
        if (player.ammo >= maxAmmo) return;

        player.reloadStartedAt = now;
        player.reloadingUntil = now + this.getReloadDurationMs(room);
        player.aiming = false;
        player.zoomLevel = 0;
      });

      // PLAYER SHOOT REQUEST (100% Server-Authoritative Hitscan + Damage Validation)
      socket.on('player:shoot', (payload: { dir?: Partial<Vec3> }) => {
        const code = this.socketToRoom.get(socket.id);
        if (!code) return;
        const room = this.rooms.get(code);
        if (!room || room.phase !== 'playing') return;
        if (room.roundIntermissionEndsAt > Date.now()) return;
        const shooter = room.players.get(socket.id);
        if (!shooter || !shooter.alive) return;

        const now = Date.now();
        const isKnife = shooter.weapon === 'knife';
        const maxAmmo = this.getMaxAmmo(room);
        const reloadDur = this.getReloadDurationMs(room);

        if (!isKnife) {
          // Complete reload if finished
          if (shooter.reloadingUntil > 0 && now >= shooter.reloadingUntil) {
            shooter.ammo = maxAmmo;
            shooter.reloadingUntil = 0;
          }

          // Enforce authoritative reload lock, ammo count, and sniper bolt-cycle fire rate
          if (shooter.reloadingUntil > now) return;
          if (shooter.ammo <= 0) return;
          if (now - shooter.lastShotAt < SNIPER_CONFIG.fireCooldownMs - 80) return;
        } else {
          if (now - shooter.lastShotAt < KNIFE_CONFIG.cooldownMs - 60) return;
        }

        // Validate direction vector strictly
        const dx = payload?.dir?.x;
        const dy = payload?.dir?.y;
        const dz = payload?.dir?.z;
        if (
          typeof dx !== 'number' ||
          typeof dy !== 'number' ||
          typeof dz !== 'number' ||
          !Number.isFinite(dx) ||
          !Number.isFinite(dy) ||
          !Number.isFinite(dz)
        ) {
          return;
        }
        const len = Math.hypot(dx, dy, dz);
        if (len < 0.001) return;
        const dir: Vec3 = { x: dx / len, y: dy / len, z: dz / len };

        // Update cooldown & stats (knife does not consume rifle ammo)
        shooter.lastShotAt = now;
        shooter.shotsFired += 1;
        room.lastActivityAt = now;

        if (!isKnife) {
          shooter.ammo -= 1;
          // Auto-start reload if magazine emptied (may be refunded immediately on One in the Chamber kill)
          if (shooter.ammo === 0) {
            shooter.reloadStartedAt = now + 350;
            shooter.reloadingUntil = now + 350 + reloadDur;
          }
        }

        // Authoritative origin at shooter's crouched/leaned eye position (cannot strike through walls)
        const origin: Vec3 = getPlayerEyePosition(shooter);
        const maxAttackRange = isKnife ? KNIFE_CONFIG.maxRange : SNIPER_CONFIG.maxRange;

        const map = getMapById(room.settings.mapId);
        const worldHit = raycastWorld(map, origin, dir, maxAttackRange);
        const maxPlayerDist = worldHit ? worldHit.distance : maxAttackRange;

        const targets = Array.from(room.players.values()).map((p) => ({
          id: p.id,
          x: p.x,
          y: p.y,
          z: p.z,
          yaw: p.yaw,
          crouching: p.crouching,
          lean: p.lean,
          alive: p.alive,
          spawnProtected: p.spawnProtectedUntil > now,
        }));

        let playerHit = raycastPlayers(origin, dir, maxPlayerDist, shooter.id, targets);

        // Close-quarters melee slash cone fallback so knife strikes feel responsive against strafing opponents
        if (!playerHit && isKnife) {
          let bestDist = maxPlayerDist;
          for (const t of targets) {
            if (t.id === shooter.id || !t.alive) continue;
            const chestY = t.y + (t.crouching ? 0.72 : 1.05);
            const vx = t.x - origin.x;
            const vy = chestY - origin.y;
            const vz = t.z - origin.z;
            const d = Math.hypot(vx, vy, vz);
            if (d < 0.05 || d > bestDist) continue;
            const invD = 1 / d;
            const ndx = vx * invD;
            const ndy = vy * invD;
            const ndz = vz * invD;
            const dot = ndx * dir.x + ndy * dir.y + ndz * dir.z;
            if (dot < 0.78) continue;
            // Ensure no wall blocks the slash path
            const blocked = raycastWorld(map, origin, { x: ndx, y: ndy, z: ndz }, d - 0.15);
            if (blocked) continue;
            bestDist = d;
            playerHit = {
              targetId: t.id,
              hitPart: 'body',
              distance: d,
              point: { x: t.x, y: chestY, z: t.z },
            };
          }
        }

        let endPoint: Vec3 = worldHit
          ? worldHit.point
          : {
              x: origin.x + dir.x * maxAttackRange,
              y: origin.y + dir.y * maxAttackRange,
              z: origin.z + dir.z * maxAttackRange,
            };
        let hitType: ShotBroadcast['hitType'] = worldHit ? 'world' : 'none';
        let hitTargetId: string | undefined;

        if (playerHit) {
          const victim = room.players.get(playerHit.targetId);
          if (victim && victim.alive) {
            endPoint = playerHit.point;
            hitTargetId = victim.id;

            // Check spawn protection
            if (victim.spawnProtectedUntil <= now) {
              const isHeadshot = playerHit.hitPart === 'head';
              hitType = isHeadshot ? 'head' : 'body';
              const damage =
                room.settings.gameMode === 'one_in_chamber'
                  ? SNIPER_CONFIG.maxHealth
                  : isKnife
                    ? isHeadshot
                      ? KNIFE_CONFIG.headDamage
                      : KNIFE_CONFIG.damage
                    : isHeadshot
                      ? room.settings.headshotDamage
                      : room.settings.bodyDamage;

              shooter.shotsHit += 1;
              victim.hp = Math.max(0, victim.hp - damage);
              const eliminated = victim.hp <= 0;
              const distanceMeters = Math.max(1, Math.round(playerHit.distance));

              // Notify shooter (hit marker + sound)
              const hitConfirm: HitConfirmEvent = {
                targetId: victim.id,
                targetName: victim.name,
                damage,
                headshot: isHeadshot,
                eliminated,
                distanceMeters,
              };
              socket.emit('game:hit', hitConfirm);

              // Notify victim (directional damage indicator)
              const dmgEvent: DamageEvent = {
                attackerId: shooter.id,
                attackerName: shooter.name,
                attackerPos: { x: shooter.x, y: shooter.y, z: shooter.z },
                damage,
                headshot: isHeadshot,
                hpRemaining: victim.hp,
              };
              this.io.to(victim.id).emit('game:damaged', dmgEvent);

              if (eliminated) {
                victim.alive = false;
                victim.deaths += 1;
                victim.aiming = false;
                victim.zoomLevel = 0;
                victim.reloadingUntil = 0;
                victim.respawnAt =
                  room.settings.gameMode === 'elimination'
                    ? 0
                    : now + room.settings.respawnDelaySeconds * 1000;

                shooter.kills += 1;
                if (isHeadshot) shooter.headshots += 1;

                // Mode-specific scoring & ammo refund rules
                if (room.settings.gameMode === 'one_in_chamber') {
                  // Instant round refund on elimination (including knife kills!)
                  shooter.ammo = 1;
                  shooter.reloadingUntil = 0;
                  shooter.reloadStartedAt = 0;
                  shooter.score = shooter.kills;
                } else if (room.settings.gameMode === 'king_of_vantage') {
                  const inVantage = this.isPlayerInVantageZone(room, shooter);
                  shooter.score += inVantage ? 6 : 3;
                } else if (room.settings.gameMode === 'ffa') {
                  shooter.score = shooter.kills;
                }

                const killEntry: KillFeedEntry = {
                  id: `${now}_${shooter.id.slice(0, 4)}_${victim.id.slice(0, 4)}`,
                  killerId: shooter.id,
                  killerName: shooter.name,
                  victimId: victim.id,
                  victimName: victim.name,
                  headshot: isHeadshot,
                  distanceMeters,
                  timestamp: now,
                  weapon: shooter.weapon,
                };
                this.io.to(room.code).emit('game:kill', killEntry);

                if (room.settings.gameMode === 'elimination') {
                  this.checkEliminationRoundEnd(room, now);
                } else if (room.settings.scoreLimit > 0 && shooter.score >= room.settings.scoreLimit) {
                  this.finishMatch(room);
                }
              }
            }
          }
        }

        // Broadcast shot tracer / melee slash & impact to everyone in room
        const shotBroadcast: ShotBroadcast = {
          shotId: `${now}_${Math.random().toString(36).slice(2, 7)}`,
          shooterId: shooter.id,
          shooterName: shooter.name,
          origin,
          endPoint,
          hitType,
          targetId: hitTargetId,
          weapon: shooter.weapon,
        };
        this.io.to(room.code).emit('game:shot', shotBroadcast);
      });

      // DISCONNECT
      socket.on('disconnect', () => {
        this.actionRates.delete(socket.id);
        this.socketToUserId.delete(socket.id);
        this.leaveCurrentRoom(socket);
      });
    });
  }

  private mergeSettings(base: RoomSettings, patch?: Partial<RoomSettings>): RoomSettings {
    if (!patch || typeof patch !== 'object') return { ...base };
    const next: RoomSettings = { ...base };
    if (patch.mapId && ALLOWED_MAPS.has(patch.mapId)) {
      next.mapId = patch.mapId;
    }
    if (patch.gameMode && ALLOWED_MODES.has(patch.gameMode)) {
      next.gameMode = patch.gameMode;
    }
    if (patch.durationSeconds !== undefined) {
      next.durationSeconds = Math.round(clampFinite(patch.durationSeconds, 60, 900, base.durationSeconds));
    }
    if (patch.bodyDamage !== undefined) {
      next.bodyDamage = Math.round(clampFinite(patch.bodyDamage, 25, 100, base.bodyDamage));
    }
    if (patch.headshotDamage !== undefined) {
      next.headshotDamage = Math.round(clampFinite(patch.headshotDamage, 50, 200, base.headshotDamage));
    }
    if (patch.respawnDelaySeconds !== undefined) {
      next.respawnDelaySeconds = Math.round(clampFinite(patch.respawnDelaySeconds, 1, 8, base.respawnDelaySeconds));
    }
    if (typeof patch.allowMidMatchJoin === 'boolean') {
      next.allowMidMatchJoin = patch.allowMidMatchJoin;
    }
    if (patch.scoreLimit !== undefined) {
      next.scoreLimit = Math.round(clampFinite(patch.scoreLimit, 0, 200, base.scoreLimit));
    }
    return next;
  }

  private startLoops(): void {
    // 30 Hz authoritative game tick & snapshot broadcast for silky remote interpolation
    let lastTickAt = Date.now();
    this.tickTimer = setInterval(() => {
      const now = Date.now();
      const tickDt = Math.min(0.1, Math.max(0.01, (now - lastTickAt) / 1000));
      lastTickAt = now;
      for (const room of this.rooms.values()) {
        if (room.phase === 'countdown') {
          if (now >= room.countdownEndsAt) {
            room.phase = 'playing';
            room.matchStartedAt = now;
            room.matchEndsAt = now + room.settings.durationSeconds * 1000;
            room.roundStartedAt = now;
            room.vantageRotatesAt = now + VANTAGE_ROTATION_MS;
            for (const p of room.players.values()) {
              p.lastInputAt = now;
              p.inputTimeBudgetSec = 0.28;
            }
            this.broadcastRoomState(room);
          }
          this.io.to(room.code).emit('game:world', this.serializeWorld(room));
          continue;
        }

        if (room.phase === 'playing') {
          const maxAmmo = this.getMaxAmmo(room);

          // Process reloads & respawns
          for (const p of room.players.values()) {
            if (!p.alive && p.respawnAt > 0 && now >= p.respawnAt) {
              this.spawnPlayerForMatch(room, p, now);
            }
            if (p.alive && p.reloadingUntil > 0 && now >= p.reloadingUntil) {
              p.ammo = maxAmmo;
              p.reloadingUntil = 0;
              p.reloadStartedAt = 0;
            }
          }

          // Mode 1: Elimination Rounds — intermission transition & shrinking safe zone storm
          if (room.settings.gameMode === 'elimination') {
            if (room.roundIntermissionEndsAt > 0) {
              if (now >= room.roundIntermissionEndsAt) {
                this.startEliminationRound(room, now);
              }
            } else {
              if (now - room.roundStartedAt >= SAFE_ZONE_SHRINK_DELAY_MS) {
                room.safeZoneShrinking = true;
                room.safeZoneRadius = Math.max(
                  SAFE_ZONE_MIN_RADIUS,
                  room.safeZoneRadius - SAFE_ZONE_SHRINK_RATE_MPS * tickDt,
                );
              }

              // Apply authoritative storm damage outside safe zone (8 HP/sec)
              let stormEliminated = false;
              for (const p of room.players.values()) {
                if (!p.alive) continue;
                const distFromZone = Math.hypot(p.x - room.safeZoneX, p.z - room.safeZoneZ);
                if (distFromZone > room.safeZoneRadius && now - p.lastZoneTickAt >= 1000) {
                  p.lastZoneTickAt = now;
                  p.hp = Math.max(0, p.hp - 8);
                  const dmgEvent: DamageEvent = {
                    attackerId: 'storm',
                    attackerName: 'Storm Perimeter',
                    attackerPos: { x: room.safeZoneX, y: p.y, z: room.safeZoneZ },
                    damage: 8,
                    headshot: false,
                    hpRemaining: p.hp,
                  };
                  this.io.to(p.id).emit('game:damaged', dmgEvent);
                  if (p.hp <= 0) {
                    p.alive = false;
                    p.deaths += 1;
                    p.aiming = false;
                    p.zoomLevel = 0;
                    p.reloadingUntil = 0;
                    p.respawnAt = 0;
                    stormEliminated = true;
                    const killEntry: KillFeedEntry = {
                      id: `${now}_storm_${p.id.slice(0, 4)}`,
                      killerId: 'storm',
                      killerName: 'Storm Zone',
                      victimId: p.id,
                      victimName: p.name,
                      headshot: false,
                      distanceMeters: Math.round(distFromZone),
                      timestamp: now,
                    };
                    this.io.to(room.code).emit('game:kill', killEntry);
                  }
                }
              }
              if (stormEliminated) {
                this.checkEliminationRoundEnd(room, now);
                if ((room.phase as RoomPhase) === 'ended') continue;
              }
            }
          }

          // Mode 2: King of the Vantage — rotating elevated beacon capture (+1 pt/sec)
          if (room.settings.gameMode === 'king_of_vantage') {
            const map = getMapById(room.settings.mapId);
            if (map.vantageZones.length > 0) {
              if (now >= room.vantageRotatesAt) {
                room.vantageIndex = (room.vantageIndex + 1) % map.vantageZones.length;
                room.vantageRotatesAt = now + VANTAGE_ROTATION_MS;
              }

              const occupants: ServerPlayer[] = [];
              for (const p of room.players.values()) {
                if (this.isPlayerInVantageZone(room, p)) {
                  occupants.push(p);
                }
              }

              if (occupants.length === 1) {
                const holder = occupants[0];
                room.vantageContested = false;
                room.vantageHolderId = holder.id;
                room.vantageHolderName = holder.name;
                holder.vantageAccum += tickDt;
                if (holder.vantageAccum >= 1) {
                  const pts = Math.floor(holder.vantageAccum);
                  holder.vantageAccum -= pts;
                  holder.score += pts;
                  if (room.settings.scoreLimit > 0 && holder.score >= room.settings.scoreLimit) {
                    this.finishMatch(room);
                    continue;
                  }
                }
              } else if (occupants.length > 1) {
                room.vantageContested = true;
                room.vantageHolderId = null;
                room.vantageHolderName = null;
              } else {
                room.vantageContested = false;
                room.vantageHolderId = null;
                room.vantageHolderName = null;
              }
            }
          }

          // Check match timer expiry
          if (now >= room.matchEndsAt) {
            this.finishMatch(room);
            continue;
          }

          this.io.to(room.code).emit('game:world', this.serializeWorld(room));
        }
      }
    }, 33);

    // Periodic expired/inactive room sweep (every 30s)
    this.cleanupTimer = setInterval(() => {
      const now = Date.now();
      const maxIdleMs = 45 * 60 * 1000;
      for (const [code, room] of this.rooms.entries()) {
        if (room.players.size === 0 || now - room.lastActivityAt > maxIdleMs) {
          this.rooms.delete(code);
        }
      }
    }, 30_000);
  }
}
