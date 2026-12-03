export type MapId = 'outpost_ridge' | 'canyon_foundry';

export type RoomPhase = 'lobby' | 'countdown' | 'playing' | 'ended';

export type GraphicsQuality = 'low' | 'medium' | 'high';

export type ZoomLevel = 0 | 1 | 2 | 3; // 0: hip, 1: 2x, 2: 4x, 3: 8x

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface RoomSettings {
  mapId: MapId;
  durationSeconds: number;
  bodyDamage: number;
  headshotDamage: number;
  respawnDelaySeconds: number;
  allowMidMatchJoin: boolean;
  scoreLimit: number; // 0 = time-based only
}

export const DEFAULT_ROOM_SETTINGS: RoomSettings = {
  mapId: 'outpost_ridge',
  durationSeconds: 300, // 5 minutes default
  bodyDamage: 55,
  headshotDamage: 100,
  respawnDelaySeconds: 3,
  allowMidMatchJoin: false,
  scoreLimit: 0,
};

export const SNIPER_CONFIG = {
  weaponName: 'M98 Tactical',
  magazineSize: 5,
  fireCooldownMs: 1150,
  reloadDurationMs: 2200,
  maxRange: 260,
  maxHealth: 100,
  spawnProtectionMs: 1600,
  playerRadius: 0.42,
  playerHeight: 1.78,
  crouchHeight: 1.24,
  eyeHeight: 1.56,
  crouchEyeHeight: 1.06,
  headRadius: 0.25,
  leanOffset: 0.48,
  leanRollRad: 0.14,
  walkSpeed: 6.4,
  crouchSpeed: 3.4,
  sprintSpeed: 9.8,
  aimSpeed: 3.6,
  jumpVelocity: 8.4,
  gravity: 23.0,
} as const;

export const ROOM_LIMITS = {
  minPlayers: 2,
  maxPlayers: 8,
  codeLength: 6,
  minNameLength: 2,
  maxNameLength: 16,
} as const;

export const OPERATOR_ACCENT_COLORS = [
  '#E5A024', // Tactical Amber
  '#38BDF8', // Sky Recon
  '#F43F5E', // Crimson Marksman
  '#34D399', // Ranger Emerald
  '#A78BFA', // Nightshade Violet
  '#FB923C', // Desert Ochre
  '#2DD4BF', // Glacier Teal
  '#E2E8F0', // Arctic Silver
] as const;

export interface LobbyPlayer {
  id: string;
  name: string;
  isHost: boolean;
  ready: boolean;
  color: string;
  pingMs: number;
}

export interface RoomSnapshot {
  code: string;
  hostId: string;
  phase: RoomPhase;
  settings: RoomSettings;
  players: LobbyPlayer[];
  countdownSeconds: number;
  timeRemainingSeconds: number;
  createdAt: number;
}

export interface PlayerInputState {
  seq: number;
  forward: number; // -1..1
  right: number; // -1..1
  jump: boolean;
  sprint: boolean;
  crouching: boolean;
  lean: -1 | 0 | 1;
  aiming: boolean;
  zoomLevel: ZoomLevel;
  yaw: number;
  pitch: number;
  dt: number;
}

export interface PlayerNetState {
  id: string;
  name: string;
  color: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  hp: number;
  alive: boolean;
  respawnRemainingMs: number;
  spawnProtected: boolean;
  aiming: boolean;
  zoomLevel: ZoomLevel;
  reloading: boolean;
  reloadProgress: number; // 0..1
  ammo: number;
  kills: number;
  deaths: number;
  headshots: number;
  shotsFired: number;
  shotsHit: number;
  lastProcessedSeq: number;
  grounded: boolean;
  sprinting: boolean;
  crouching: boolean;
  lean: number; // -1..1
}

export interface WorldSnapshot {
  serverTime: number;
  phase: RoomPhase;
  timeRemainingSeconds: number;
  countdownSeconds: number;
  players: PlayerNetState[];
}

export interface ShotBroadcast {
  shotId: string;
  shooterId: string;
  shooterName: string;
  origin: Vec3;
  endPoint: Vec3;
  hitType: 'none' | 'world' | 'body' | 'head';
  targetId?: string;
}

export interface HitConfirmEvent {
  targetId: string;
  targetName: string;
  damage: number;
  headshot: boolean;
  eliminated: boolean;
  distanceMeters: number;
}

export interface DamageEvent {
  attackerId: string;
  attackerName: string;
  attackerPos: Vec3;
  damage: number;
  headshot: boolean;
  hpRemaining: number;
}

export interface KillFeedEntry {
  id: string;
  killerId: string;
  killerName: string;
  victimId: string;
  victimName: string;
  headshot: boolean;
  distanceMeters: number;
  timestamp: number;
}

export interface PlayerMatchSummary {
  id: string;
  name: string;
  color: string;
  kills: number;
  deaths: number;
  headshots: number;
  shotsFired: number;
  shotsHit: number;
  accuracy: number;
  kdRatio: number;
  isWinner: boolean;
}

export interface MatchEndPayload {
  roomCode: string;
  mapId: MapId;
  durationPlayedSeconds: number;
  winnerId: string | null;
  winnerName: string;
  isDraw: boolean;
  standings: PlayerMatchSummary[];
}

export interface UserSettings {
  mouseSensitivity: number; // 0.2..2.5
  scopeSensitivity: number; // 0.15..1.5
  masterVolume: number; // 0..1
  muted: boolean;
  graphicsQuality: GraphicsQuality;
  invertY: boolean;
  fov: number; // 60..85
  showMobileControls: boolean;
}

export const DEFAULT_USER_SETTINGS: UserSettings = {
  mouseSensitivity: 1.0,
  scopeSensitivity: 0.45,
  masterVolume: 0.75,
  muted: false,
  graphicsQuality: 'high',
  invertY: false,
  fov: 68,
  showMobileControls: false,
};
