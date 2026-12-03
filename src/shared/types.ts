export type MapId = 'outpost_ridge' | 'canyon_foundry';

export type GameMode = 'ffa' | 'elimination' | 'one_in_chamber' | 'king_of_vantage';

export type RoomPhase = 'lobby' | 'countdown' | 'playing' | 'ended';

export type GraphicsQuality = 'low' | 'medium' | 'high';

export type ZoomLevel = 0 | 1 | 2 | 3; // 0: hip, 1: 2x, 2: 4x, 3: 8x

export type WeaponId = 'sniper' | 'knife';

export interface GameModeInfo {
  id: GameMode;
  name: string;
  shortName: string;
  tagline: string;
  description: string;
  scoreLabel: string;
  defaultScoreLimit: number;
  defaultDurationSeconds: number;
}

export const GAME_MODES: Record<GameMode, GameModeInfo> = {
  ffa: {
    id: 'ffa',
    name: 'Free-For-All',
    shortName: 'FFA',
    tagline: 'Classic Sniper Deathmatch',
    description: 'Standard 5-round rifle with respawns. Most eliminations before timer expiry wins.',
    scoreLabel: 'Kills',
    defaultScoreLimit: 0,
    defaultDurationSeconds: 300,
  },
  one_in_chamber: {
    id: 'one_in_chamber',
    name: 'One in the Chamber',
    shortName: '1-CHAMBER',
    tagline: '1 Bullet · Instant Kill',
    description: 'Every shot is lethal. Start with 1 chambered round—kills refund ammo instantly, misses trigger a 4.5s recharge.',
    scoreLabel: 'Kills',
    defaultScoreLimit: 12,
    defaultDurationSeconds: 240,
  },
  elimination: {
    id: 'elimination',
    name: 'Elimination Rounds',
    shortName: 'ELIMINATION',
    tagline: 'Last Sniper Standing · Shrinking Zone',
    description: 'No mid-round respawns. A shrinking storm perimeter forces campers inward. First to win target rounds takes the match.',
    scoreLabel: 'Rounds',
    defaultScoreLimit: 3,
    defaultDurationSeconds: 360,
  },
  king_of_vantage: {
    id: 'king_of_vantage',
    name: 'King of the Vantage',
    shortName: 'VANTAGE',
    tagline: 'Hold Rotating High Ground',
    description: 'Control the rotating rooftop beacon for +1 pt/sec and 2x bonus points on vantage eliminations.',
    scoreLabel: 'Pts',
    defaultScoreLimit: 75,
    defaultDurationSeconds: 300,
  },
};

export const GAME_MODE_LIST: GameModeInfo[] = [
  GAME_MODES.ffa,
  GAME_MODES.one_in_chamber,
  GAME_MODES.elimination,
  GAME_MODES.king_of_vantage,
];

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface RoomSettings {
  mapId: MapId;
  gameMode: GameMode;
  durationSeconds: number;
  bodyDamage: number;
  headshotDamage: number;
  respawnDelaySeconds: number;
  allowMidMatchJoin: boolean;
  scoreLimit: number; // 0 = time-based only (for elimination, defaults to 3 round wins)
}

export const DEFAULT_ROOM_SETTINGS: RoomSettings = {
  mapId: 'outpost_ridge',
  gameMode: 'ffa',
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

export const KNIFE_CONFIG = {
  weaponName: 'K-Bar Tactical',
  damage: 55,
  headDamage: 100,
  cooldownMs: 440,
  maxRange: 3.1,
  speedMultiplier: 1.18,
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
  weapon: WeaponId;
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
  maxAmmo: number;
  kills: number;
  deaths: number;
  headshots: number;
  score: number; // Mode-specific score (kills in FFA/OIC, round wins in Elim, vantage pts in KOV)
  roundWins: number;
  shotsFired: number;
  shotsHit: number;
  lastProcessedSeq: number;
  grounded: boolean;
  sprinting: boolean;
  crouching: boolean;
  lean: number; // -1..1
  weapon: WeaponId;
}

export interface SafeZoneState {
  x: number;
  z: number;
  radius: number;
  shrinking: boolean;
}

export interface VantageZoneState {
  x: number;
  y: number;
  z: number;
  radius: number;
  label: string;
  holderId: string | null;
  holderName: string | null;
  contested: boolean;
  rotatesInSeconds: number;
}

export interface ModeWorldState {
  gameMode: GameMode;
  roundNumber: number;
  roundWinsTarget: number;
  roundIntermissionMs: number;
  lastRoundWinnerName: string | null;
  aliveCount: number;
  safeZone: SafeZoneState | null;
  vantageZone: VantageZoneState | null;
}

export interface WorldSnapshot {
  serverTime: number;
  phase: RoomPhase;
  timeRemainingSeconds: number;
  countdownSeconds: number;
  players: PlayerNetState[];
  modeState: ModeWorldState;
}

export interface ShotBroadcast {
  shotId: string;
  shooterId: string;
  shooterName: string;
  origin: Vec3;
  endPoint: Vec3;
  hitType: 'none' | 'world' | 'body' | 'head';
  targetId?: string;
  weapon?: WeaponId;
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
  weapon?: WeaponId;
}

export interface PlayerMatchSummary {
  id: string;
  name: string;
  color: string;
  kills: number;
  deaths: number;
  headshots: number;
  score: number;
  roundWins: number;
  shotsFired: number;
  shotsHit: number;
  accuracy: number;
  kdRatio: number;
  isWinner: boolean;
}

export interface MatchEndPayload {
  roomCode: string;
  mapId: MapId;
  gameMode: GameMode;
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

export interface AuthStats {
  kills: number;
  deaths: number;
  headshots: number;
  wins: number;
  matchesPlayed: number;
}

export interface AuthUser {
  id: number;
  username: string;
  callsign: string;
  createdAt: number;
  stats: AuthStats;
}

