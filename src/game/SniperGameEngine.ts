import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { getMapById, groundHeightAt, type MapDefinition } from '../shared/maps.ts';
import { getPlayerEyePosition, raycastPlayers, raycastWorld, stepPlayerPhysics, type PhysicsBody } from '../shared/physics.ts';
import {
  SNIPER_CONFIG,
  type DamageEvent,
  type GraphicsQuality,
  type HitConfirmEvent,
  type MapId,
  type ModeWorldState,
  type PlayerInputState,
  type PlayerNetState,
  type ShotBroadcast,
  type UserSettings,
  type Vec3,
  type WorldSnapshot,
  type ZoomLevel,
} from '../shared/types.ts';
import { createMaterialLibrary, type MaterialLibrary } from './materials.ts';
import {
  buildMapScene,
  createOperatorRig,
  createPracticeTarget,
  type OperatorRig,
  type PracticeTargetRig,
} from './models.ts';
import type { SoundEngine } from './SoundEngine.ts';

export type EngineMode = 'menu' | 'multiplayer' | 'practice';

export interface HudTelemetry {
  hp: number;
  alive: boolean;
  respawnRemainingMs: number;
  spawnProtected: boolean;
  ammo: number;
  maxAmmo: number;
  reloading: boolean;
  reloadProgress: number;
  aiming: boolean;
  zoomLevel: ZoomLevel;
  crouching: boolean;
  lean: -1 | 0 | 1;
  crosshairSpread: number;
  rangeMeters: number | null;
  kills: number;
  deaths: number;
  headshots: number;
  score: number;
  roundWins: number;
  outsideSafeZone: boolean;
  inVantageZone: boolean;
  vantageDistanceMeters: number | null;
  pointerLocked: boolean;
  boltCooldownProgress: number; // 0..1 (1 = ready)
  practiceHits: number;
  practiceHeadshots: number;
}

export interface EngineCallbacks {
  onHudUpdate: (hud: HudTelemetry) => void;
  onSendInput: (input: PlayerInputState) => void;
  onSendShoot: (dir: Vec3) => void;
  onSendReload: () => void;
  onPauseRequested: () => void;
  onScoreboardToggle: (open: boolean) => void;
  onPracticeHit?: (hit: HitConfirmEvent) => void;
  onLoadProgress?: (percent: number, label: string) => void;
}

interface RemoteVisual {
  rig: OperatorRig;
  targetPos: THREE.Vector3;
  currentPos: THREE.Vector3;
  targetYaw: number;
  currentYaw: number;
  targetPitch: number;
  currentPitch: number;
  currentCrouch: number;
  currentLean: number;
  speed: number;
  stridePhase: number;
  state: PlayerNetState;
}

interface ActiveTracer {
  line: THREE.Mesh;
  age: number;
  maxAge: number;
}

interface ActiveParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
}

// Pre-allocated math helpers outside render loop (Zero-GC discipline)
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _camTarget = new THREE.Vector3();
const _camDesired = new THREE.Vector3();
const _upAxis = new THREE.Vector3(0, 1, 0);
const _quat = new THREE.Quaternion();

function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class SniperGameEngine {
  private container: HTMLElement;
  private sound: SoundEngine;
  private callbacks: EngineCallbacks;
  private isSoftwareGl: boolean;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private materials: MaterialLibrary;
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private rimLight: THREE.DirectionalLight;
  private muzzleLight: THREE.PointLight;
  private muzzleFlashTimer = 0;

  private currentMapId: MapId = 'outpost_ridge';
  private currentMap: MapDefinition;
  private mapSceneHandle: { group: THREE.Group; dispose: () => void } | null = null;

  private mode: EngineMode = 'menu';
  private paused = false;
  private disposed = false;
  private frameId = 0;
  private lastTimeMs = 0;
  private elapsedSec = 0;
  private hitstopTimer = 0;

  // Settings
  private settings: UserSettings;

  // Local player physics & weapon state
  private localId = 'local';
  private localName = 'Operator';
  private localColor = '#E5A024';
  private localRig: OperatorRig | null = null;
  private localBody: PhysicsBody = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, grounded: true };
  private localYaw = 0;
  private localPitch = 0;
  private localHp = 100;
  private localAlive = true;
  private localRespawnMs = 0;
  private localSpawnProtected = false;
  private localAmmo: number = SNIPER_CONFIG.magazineSize;
  private localMaxAmmo: number = SNIPER_CONFIG.magazineSize;
  private localReloading = false;
  private localReloadStart = 0;
  private localReloadProgress = 0;
  private localLastShotAt = 0;
  private localKills = 0;
  private localDeaths = 0;
  private localHeadshots = 0;
  private localScore = 0;
  private localRoundWins = 0;
  private localStridePhase = 0;
  private footstepAccum = 0;
  private practiceHits = 0;
  private practiceHeadshots = 0;
  private matchPhase: 'lobby' | 'countdown' | 'playing' | 'ended' = 'playing';
  private latestModeState: ModeWorldState | null = null;

  // Scoping, Stance & Camera feel
  private aiming = false;
  private zoomLevel: ZoomLevel = 0;
  private preferredZoom: ZoomLevel = 2; // defaults to 4x when pressing RMB, cycle 2x/4x/8x
  private crouching = false;
  private currentCrouch = 0; // 0..1 damped
  private targetLean: -1 | 0 | 1 = 0;
  private currentLean = 0; // -1..1 damped
  private currentFov = 68;
  private currentCamPos = new THREE.Vector3(0, 18, 44);
  private recoilPitch = 0;
  private recoilKickZ = 0;
  private shakeIntensity = 0;
  private swayTime = 0;
  private rangeMeters: number | null = null;
  private rangeSampleAccum = 0;

  // Input state (continuous held vs edge-triggered)
  private heldKeys = new Set<string>();
  private jumpQueued = false;
  private pointerLocked = false;
  private mobileMoveX = 0;
  private mobileMoveY = 0;
  private mobileSprint = false;
  private inputSeq = 0;
  private inputSendAccum = 0;
  private hudEmitAccum = 0;

  // Remote multiplayer actors
  private remoteVisuals = new Map<string, RemoteVisual>();

  // Practice range steel targets
  private practiceTargets: PracticeTargetRig[] = [];

  // VFX pools
  private tracers: ActiveTracer[] = [];
  private particles: ActiveParticle[] = [];
  private tracerGeo: THREE.CylinderGeometry;
  private particleGeo: THREE.BoxGeometry;

  // Mode 3D Objective Visuals (Elimination Safe Zone + King of the Vantage Beacon)
  private safeZoneGroup: THREE.Group;
  private safeZoneWall: THREE.Mesh;
  private safeZoneRing: THREE.Mesh;
  private safeZoneCurrentRadius = 66;
  private vantageGroup: THREE.Group;
  private vantageRing: THREE.Mesh;
  private vantageBeam: THREE.Mesh;

  constructor(
    container: HTMLElement,
    sound: SoundEngine,
    initialSettings: UserSettings,
    callbacks: EngineCallbacks,
  ) {
    this.container = container;
    this.sound = sound;
    this.settings = { ...initialSettings };
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareWebGL();
    this.currentMap = getMapById('outpost_ridge');

    // 1. Renderer setup (exact Three.js skill spec)
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl && this.settings.graphicsQuality !== 'low',
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.applyGraphicsQuality(this.settings.graphicsQuality);
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    // Handle WebGL context loss gracefully
    this.renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
    });

    // 2. Scene & Mandatory RoomEnvironment IBL
    this.scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // 3. Camera
    this.camera = new THREE.PerspectiveCamera(
      this.settings.fov,
      (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight),
      0.15,
      360,
    );

    // 4. Warm/Cool 3-Point Outdoor Tactical Lighting Rig
    this.hemiLight = new THREE.HemisphereLight(0x8db6e0, 0x3a4838, 0.95);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffe4b8, 2.35);
    this.sunLight.position.set(68, 84, 42);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    const d = 66;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 220;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.03;
    this.scene.add(this.sunLight);

    this.rimLight = new THREE.DirectionalLight(0x9bc5f5, 0.45);
    this.rimLight.position.set(-55, 40, -60);
    this.scene.add(this.rimLight);

    this.muzzleLight = new THREE.PointLight(0xffb84d, 0, 12, 2);
    this.scene.add(this.muzzleLight);

    // 5. Materials & Shared VFX Geometry
    this.materials = createMaterialLibrary(this.renderer, this.isSoftwareGl);
    this.tracerGeo = new THREE.CylinderGeometry(0.018, 0.018, 1, 5);
    this.tracerGeo.rotateX(Math.PI / 2);
    this.particleGeo = new THREE.BoxGeometry(0.09, 0.09, 0.09);

    // 5b. Mode Objective 3D Visuals (hidden until Elimination / King of the Vantage active)
    this.safeZoneGroup = new THREE.Group();
    this.safeZoneGroup.visible = false;
    const szWallGeo = new THREE.CylinderGeometry(1, 1, 38, 48, 1, true);
    const szWallMat = new THREE.MeshBasicMaterial({
      color: 0xf43f5e,
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.safeZoneWall = new THREE.Mesh(szWallGeo, szWallMat);
    this.safeZoneWall.position.y = 18;
    const szRingGeo = new THREE.RingGeometry(0.985, 1.0, 64);
    szRingGeo.rotateX(-Math.PI / 2);
    const szRingMat = new THREE.MeshBasicMaterial({
      color: 0xfb7185,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.safeZoneRing = new THREE.Mesh(szRingGeo, szRingMat);
    this.safeZoneRing.position.y = 0.25;
    this.safeZoneGroup.add(this.safeZoneWall, this.safeZoneRing);
    this.scene.add(this.safeZoneGroup);

    this.vantageGroup = new THREE.Group();
    this.vantageGroup.visible = false;
    const vRingGeo = new THREE.RingGeometry(0.87, 1.0, 48);
    vRingGeo.rotateX(-Math.PI / 2);
    const vRingMat = new THREE.MeshBasicMaterial({
      color: 0xe5a024,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.vantageRing = new THREE.Mesh(vRingGeo, vRingMat);
    const vBeamGeo = new THREE.CylinderGeometry(0.22, 0.58, 42, 16, 1, true);
    const vBeamMat = new THREE.MeshBasicMaterial({
      color: 0xe5a024,
      transparent: true,
      opacity: 0.2,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.vantageBeam = new THREE.Mesh(vBeamGeo, vBeamMat);
    this.vantageBeam.position.y = 21;
    this.vantageGroup.add(this.vantageRing, this.vantageBeam);
    this.scene.add(this.vantageGroup);

    // 6. Build default arena
    this.loadMap('outpost_ridge');
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // 7. Bind Events & Start Loop
    this.bindEvents();
    this.lastTimeMs = performance.now();
    this.scheduleNextFrame();
  }

  public loadMap(mapId: MapId): void {
    this.callbacks.onLoadProgress?.(20, 'Configuring environment lighting...');
    this.currentMapId = mapId;
    this.currentMap = getMapById(mapId);

    if (this.mapSceneHandle) {
      this.scene.remove(this.mapSceneHandle.group);
      this.mapSceneHandle.dispose();
      this.mapSceneHandle = null;
    }

    this.clearPracticeTargets();

    this.scene.background = new THREE.Color(this.currentMap.skyHorizonColor);
    this.scene.fog = new THREE.Fog(
      this.currentMap.fogColor,
      this.currentMap.fogNear,
      this.settings.graphicsQuality === 'low' ? this.currentMap.fogFar * 0.75 : this.currentMap.fogFar,
    );

    this.sunLight.color.setHex(this.currentMap.sunColor);
    this.sunLight.intensity = this.currentMap.sunIntensity;
    this.sunLight.position.set(
      this.currentMap.sunPosition.x,
      this.currentMap.sunPosition.y,
      this.currentMap.sunPosition.z,
    );
    this.hemiLight.color.setHex(this.currentMap.hemiSkyColor);
    this.hemiLight.groundColor.setHex(this.currentMap.hemiGroundColor);
    this.hemiLight.intensity = this.currentMap.hemiIntensity;

    this.callbacks.onLoadProgress?.(65, `Constructing ${this.currentMap.name} arena...`);
    this.mapSceneHandle = buildMapScene(this.currentMap, this.materials, this.isSoftwareGl);
    this.scene.add(this.mapSceneHandle.group);
    this.callbacks.onLoadProgress?.(100, 'Arena ready');
  }

  public setMode(
    mode: EngineMode,
    options?: { mapId?: MapId; localPlayerId?: string; localName?: string; localColor?: string },
  ): void {
    this.mode = mode;
    this.paused = false;
    this.aiming = false;
    this.zoomLevel = 0;
    this.crouching = false;
    this.currentCrouch = 0;
    this.targetLean = 0;
    this.currentLean = 0;
    this.heldKeys.clear();
    this.mobileMoveX = 0;
    this.mobileMoveY = 0;

    if (options?.mapId && options.mapId !== this.currentMapId) {
      this.loadMap(options.mapId);
    }

    if (options?.localPlayerId) this.localId = options.localPlayerId;
    if (options?.localName) this.localName = options.localName;
    if (options?.localColor) this.localColor = options.localColor;

    // Clear previous remote players & mode visuals when leaving multiplayer
    if (mode !== 'multiplayer') {
      this.clearRemoteVisuals();
      this.latestModeState = null;
      this.safeZoneGroup.visible = false;
      this.vantageGroup.visible = false;
    }

    if (mode === 'menu') {
      this.exitPointerLock();
      this.removeLocalRig();
      this.clearPracticeTargets();
      return;
    }

    this.ensureLocalRig();

    if (mode === 'practice') {
      this.matchPhase = 'playing';
      const sp = this.currentMap.spawns[0];
      this.localBody = {
        x: sp.x,
        y: Math.max(sp.y, groundHeightAt(this.currentMapId, sp.x, sp.z)),
        z: sp.z,
        vx: 0,
        vy: 0,
        vz: 0,
        grounded: true,
      };
      this.localYaw = sp.yaw;
      this.localPitch = 0;
      this.localHp = 100;
      this.localAlive = true;
      this.localAmmo = SNIPER_CONFIG.magazineSize;
      this.localMaxAmmo = SNIPER_CONFIG.magazineSize;
      this.localReloading = false;
      this.localKills = 0;
      this.localDeaths = 0;
      this.localHeadshots = 0;
      this.localScore = 0;
      this.localRoundWins = 0;
      this.practiceHits = 0;
      this.practiceHeadshots = 0;
      this.spawnPracticeTargets();
      this.emitHudNow();
    } else if (mode === 'multiplayer') {
      this.clearPracticeTargets();
      this.emitHudNow();
    }
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused) {
      this.heldKeys.clear();
      this.aiming = false;
      this.zoomLevel = 0;
      this.exitPointerLock();
    }
  }

  public updateSettings(next: UserSettings): void {
    const qualityChanged = next.graphicsQuality !== this.settings.graphicsQuality;
    this.settings = { ...next };
    if (qualityChanged) {
      this.applyGraphicsQuality(next.graphicsQuality);
    }
    this.sound.setSettings(next.masterVolume, next.muted);
  }

  public requestPointerLock(): void {
    if (this.mode === 'menu' || this.paused || this.settings.showMobileControls) return;
    try {
      this.renderer.domElement.requestPointerLock?.();
    } catch {
      // Ignore pointer lock rejection on mobile/iframe
    }
  }

  public exitPointerLock(): void {
    try {
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock?.();
      }
    } catch {
      // ignore
    }
  }

  // Mobile Touch Control Imperative Hooks (zero React re-renders!)
  public setMobileMove(x: number, y: number, sprint: boolean): void {
    this.mobileMoveX = Math.max(-1, Math.min(1, x));
    this.mobileMoveY = Math.max(-1, Math.min(1, y));
    this.mobileSprint = sprint;
  }

  public applyLookDelta(dx: number, dy: number): void {
    if (this.mode === 'menu' || this.paused || !this.localAlive) return;
    const zoomSensScale = this.zoomLevel === 0 ? 1 : this.zoomLevel === 1 ? 0.55 : this.zoomLevel === 2 ? 0.32 : 0.18;
    const baseSens = this.aiming ? this.settings.scopeSensitivity : this.settings.mouseSensitivity;
    const factor = 0.0022 * baseSens * zoomSensScale;
    const invY = this.settings.invertY ? -1 : 1;
    this.localYaw -= dx * factor;
    this.localPitch = THREE.MathUtils.clamp(this.localPitch - dy * factor * invY, -1.38, 1.38);
  }

  public triggerMobileJump(): void {
    if (this.mode !== 'menu' && !this.paused) {
      this.crouching = false;
      this.jumpQueued = true;
    }
  }

  public triggerCrouchToggle(): void {
    if (this.mode === 'menu' || this.paused || !this.localAlive) return;
    this.crouching = !this.crouching;
    this.emitHudNow();
  }

  public toggleMobileLean(dir: -1 | 1): void {
    if (this.mode === 'menu' || this.paused || !this.localAlive) return;
    this.targetLean = this.targetLean === dir ? 0 : dir;
    this.emitHudNow();
  }

  public triggerAimToggle(): void {
    if (this.mode === 'menu' || this.paused || !this.localAlive) return;
    if (this.aiming) {
      this.aiming = false;
      this.zoomLevel = 0;
      this.sound.playScopeToggle(0);
      this.emitHudNow();
      return;
    }
    if (this.localReloading) return;
    this.aiming = true;
    this.zoomLevel = this.preferredZoom;
    this.sound.playScopeToggle(this.zoomLevel);
    this.emitHudNow();
  }

  public cycleZoomLevel(): void {
    if (this.mode === 'menu' || this.paused || !this.localAlive || this.localReloading) return;
    if (!this.aiming) {
      this.aiming = true;
      this.zoomLevel = this.preferredZoom;
    } else {
      const next: ZoomLevel = this.zoomLevel === 1 ? 2 : this.zoomLevel === 2 ? 3 : 1;
      this.zoomLevel = next;
      this.preferredZoom = next;
    }
    this.sound.playScopeToggle(this.zoomLevel);
    this.emitHudNow();
  }

  public triggerShoot(): void {
    if (this.mode === 'menu' || this.paused || !this.localAlive) return;
    if (this.mode === 'multiplayer' && this.matchPhase !== 'playing') return;

    const now = performance.now();
    if (this.localReloading) return;
    if (this.localAmmo <= 0) {
      this.sound.playEmptyClick();
      this.triggerReload();
      return;
    }
    if (now - this.localLastShotAt < SNIPER_CONFIG.fireCooldownMs) {
      return;
    }

    // Compute exact ray direction from player eye toward the world point under the center reticle!
    const aimDir = this.computeReticleAimDirection();
    this.localLastShotAt = now;
    this.localAmmo = Math.max(0, this.localAmmo - 1);

    // Tactile recoil kick + sound + muzzle flash
    this.recoilPitch += this.aiming ? 0.048 : 0.068;
    this.recoilKickZ = 0.22;
    this.shakeIntensity = Math.max(this.shakeIntensity, this.aiming ? 0.06 : 0.09);
    this.sound.playSniperShot(1.0);

    if (this.mode === 'multiplayer') {
      this.callbacks.onSendShoot(aimDir);
    } else if (this.mode === 'practice') {
      this.resolvePracticeShot(aimDir);
    }

    if (this.localAmmo === 0) {
      window.setTimeout(() => {
        if (!this.disposed && this.localAmmo === 0 && !this.localReloading && this.localAlive) {
          this.triggerReload();
        }
      }, 360);
    }

    this.emitHudNow();
  }

  public triggerReload(): void {
    if (this.mode === 'menu' || this.paused || !this.localAlive) return;
    if (this.localReloading || this.localAmmo >= this.localMaxAmmo) return;
    this.localReloading = true;
    this.localReloadStart = performance.now();
    this.localReloadProgress = 0;
    this.aiming = false;
    this.zoomLevel = 0;
    this.sound.playReload();
    if (this.mode === 'multiplayer') {
      this.callbacks.onSendReload();
    }
    this.emitHudNow();
  }

  /**
   * Apply authoritative server WorldSnapshot (reconcile local player, interpolate remote players).
   */
  public applyWorldSnapshot(snapshot: WorldSnapshot): void {
    if (this.mode !== 'multiplayer') return;
    this.matchPhase = snapshot.phase;
    this.latestModeState = snapshot.modeState ?? null;

    const seenIds = new Set<string>();

    for (const ps of snapshot.players) {
      seenIds.add(ps.id);

      if (ps.id === this.localId) {
        const wasAlive = this.localAlive;
        this.localHp = ps.hp;
        this.localAlive = ps.alive;
        this.localRespawnMs = ps.respawnRemainingMs;
        this.localSpawnProtected = ps.spawnProtected;
        this.localAmmo = ps.ammo;
        this.localMaxAmmo = ps.maxAmmo || SNIPER_CONFIG.magazineSize;
        this.localReloading = ps.reloading;
        this.localReloadProgress = ps.reloadProgress;
        this.localKills = ps.kills;
        this.localDeaths = ps.deaths;
        this.localHeadshots = ps.headshots;
        this.localScore = ps.score ?? ps.kills;
        this.localRoundWins = ps.roundWins ?? 0;

        if (!ps.alive) {
          this.aiming = false;
          this.zoomLevel = 0;
        }

        // Smooth reconciliation with authoritative server position (snap on respawn or large drift)
        const distErr = Math.hypot(ps.x - this.localBody.x, ps.y - this.localBody.y, ps.z - this.localBody.z);
        if (!wasAlive && ps.alive) {
          // Fresh respawn
          this.localBody.x = ps.x;
          this.localBody.y = ps.y;
          this.localBody.z = ps.z;
          this.localBody.vx = 0;
          this.localBody.vy = 0;
          this.localBody.vz = 0;
          this.localYaw = ps.yaw;
          this.localPitch = 0;
          this.crouching = false;
          this.targetLean = 0;
        } else if (distErr > 2.4 || snapshot.phase === 'countdown') {
          this.localBody.x = ps.x;
          this.localBody.y = ps.y;
          this.localBody.z = ps.z;
        } else if (distErr > 0.14) {
          this.localBody.x = THREE.MathUtils.lerp(this.localBody.x, ps.x, 0.25);
          this.localBody.y = THREE.MathUtils.lerp(this.localBody.y, ps.y, 0.3);
          this.localBody.z = THREE.MathUtils.lerp(this.localBody.z, ps.z, 0.25);
        }
        continue;
      }

      // Remote player visual sync
      let rv = this.remoteVisuals.get(ps.id);
      if (!rv) {
        const rig = createOperatorRig(ps.name, ps.color, this.materials);
        rig.root.position.set(ps.x, ps.y, ps.z);
        this.scene.add(rig.root);
        rv = {
          rig,
          targetPos: new THREE.Vector3(ps.x, ps.y, ps.z),
          currentPos: new THREE.Vector3(ps.x, ps.y, ps.z),
          targetYaw: ps.yaw,
          currentYaw: ps.yaw,
          targetPitch: ps.pitch,
          currentPitch: ps.pitch,
          currentCrouch: ps.crouching ? 1 : 0,
          currentLean: ps.lean ?? 0,
          speed: 0,
          stridePhase: 0,
          state: ps,
        };
        this.remoteVisuals.set(ps.id, rv);
      } else {
        // Snap if remote player just respawned far away
        if (!rv.state.alive && ps.alive) {
          rv.currentPos.set(ps.x, ps.y, ps.z);
        }
        rv.targetPos.set(ps.x, ps.y, ps.z);
        rv.targetYaw = ps.yaw;
        rv.targetPitch = ps.pitch;
        rv.speed = Math.hypot(ps.vx, ps.vz);
        rv.state = ps;
      }
    }

    // Remove visuals for players who left
    for (const [id, rv] of this.remoteVisuals.entries()) {
      if (!seenIds.has(id)) {
        this.scene.remove(rv.rig.root);
        rv.rig.dispose();
        this.remoteVisuals.delete(id);
      }
    }
  }

  /**
   * Render authoritative shot tracer, muzzle flash, impact sparks, and spatial sound.
   */
  public handleShotBroadcast(shot: ShotBroadcast): void {
    const start = new THREE.Vector3(shot.origin.x, shot.origin.y, shot.origin.z);
    const end = new THREE.Vector3(shot.endPoint.x, shot.endPoint.y, shot.endPoint.z);

    // Offset visual tracer start to rifle muzzle for third-person visual polish
    if (shot.shooterId === this.localId && this.localRig && !this.aiming) {
      this.localRig.muzzleAnchor.getWorldPosition(start);
    } else if (shot.shooterId !== this.localId) {
      const rv = this.remoteVisuals.get(shot.shooterId);
      if (rv) {
        rv.rig.muzzleAnchor.getWorldPosition(start);
      }
      // Spatial audio for remote sniper shots
      const dist = start.distanceTo(this.camera.position);
      const atten = Math.max(0.14, 1 - dist / 150);
      this.sound.playSniperShot(atten * 0.8);
    }

    this.spawnTracer(start, end, shot.hitType === 'head' ? 0xf87171 : 0xfde68a);
    this.triggerMuzzleFlash(start);

    if (shot.hitType !== 'none') {
      const color = shot.hitType === 'head' ? 0xef4444 : shot.hitType === 'body' ? 0xf97316 : 0xe2e8f0;
      this.spawnImpactParticles(end, color, shot.hitType === 'head' ? 14 : 8);
    }
  }

  public handleHitConfirm(hit: HitConfirmEvent): void {
    this.sound.playHitMarker(hit.headshot, hit.eliminated);
    if (hit.headshot || hit.eliminated) {
      // Crisp 40ms tactile hitstop on heavy headshot/elimination!
      this.hitstopTimer = 0.04;
    }
  }

  public handleDamageTaken(_dmg: DamageEvent): void {
    this.sound.playDamageTaken();
    this.shakeIntensity = Math.max(this.shakeIntensity, 0.14);
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.unbindEvents();
    this.exitPointerLock();
    this.clearRemoteVisuals();
    this.clearPracticeTargets();
    this.removeLocalRig();
    if (this.mapSceneHandle) {
      this.scene.remove(this.mapSceneHandle.group);
      this.mapSceneHandle.dispose();
    }
    for (const t of this.tracers) {
      this.scene.remove(t.line);
      (t.line.material as THREE.Material).dispose();
    }
    for (const p of this.particles) {
      this.scene.remove(p.mesh);
      (p.mesh.material as THREE.Material).dispose();
    }
    this.tracerGeo.dispose();
    this.particleGeo.dispose();
    this.safeZoneWall.geometry.dispose();
    (this.safeZoneWall.material as THREE.Material).dispose();
    this.safeZoneRing.geometry.dispose();
    (this.safeZoneRing.material as THREE.Material).dispose();
    this.vantageRing.geometry.dispose();
    (this.vantageRing.material as THREE.Material).dispose();
    this.vantageBeam.geometry.dispose();
    (this.vantageBeam.material as THREE.Material).dispose();
    this.materials.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }

  // --- Internal Helpers ---

  private applyGraphicsQuality(quality: GraphicsQuality): void {
    if (this.isSoftwareGl) {
      this.renderer.setPixelRatio(1);
      this.renderer.shadowMap.enabled = false;
      return;
    }
    if (quality === 'low') {
      this.renderer.setPixelRatio(1);
      this.renderer.shadowMap.enabled = false;
    } else if (quality === 'medium') {
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
      this.renderer.shadowMap.enabled = true;
      if (this.sunLight) this.sunLight.shadow.mapSize.set(1024, 1024);
    } else {
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      this.renderer.shadowMap.enabled = true;
      if (this.sunLight) this.sunLight.shadow.mapSize.set(2048, 2048);
    }
  }

  private ensureLocalRig(): void {
    if (this.localRig) {
      this.scene.remove(this.localRig.root);
      this.localRig.dispose();
    }
    this.localRig = createOperatorRig(this.localName, this.localColor, this.materials);
    // Hide own nameplate & HP bar
    this.localRig.nameSprite.visible = false;
    this.localRig.hpBarGroup.visible = false;
    this.scene.add(this.localRig.root);
  }

  private removeLocalRig(): void {
    if (!this.localRig) return;
    this.scene.remove(this.localRig.root);
    this.localRig.dispose();
    this.localRig = null;
  }

  private clearRemoteVisuals(): void {
    for (const rv of this.remoteVisuals.values()) {
      this.scene.remove(rv.rig.root);
      rv.rig.dispose();
    }
    this.remoteVisuals.clear();
  }

  private spawnPracticeTargets(): void {
    this.clearPracticeTargets();
    const specs: Array<[number, number, number, 'x' | 'z' | 'none', number, number]> = [
      [-14, 0, -24, 'x', 4.5, 1.4],
      [14, 0, -24, 'x', 5.0, 1.1],
      [0, 6.2, -3, 'x', 3.2, 1.3],
      [-28, 5.0, -30, 'x', 3.0, 1.0],
      [30, 5.6, -28, 'z', 3.5, 1.2],
      [-16, 0, 12, 'z', 4.0, 1.5],
      [20, 0, 18, 'x', 4.5, 1.6],
      [0, 3.85, -40, 'x', 3.8, 1.15],
    ];
    specs.forEach(([x, y, z, axis, amp, spd], idx) => {
      const gy = y > 0 ? y : groundHeightAt(this.currentMapId, x, z);
      const t = createPracticeTarget(`target_${idx}`, x, gy, z, axis, amp, spd, idx * 1.1);
      this.scene.add(t.root);
      this.practiceTargets.push(t);
    });
  }

  private clearPracticeTargets(): void {
    for (const t of this.practiceTargets) {
      this.scene.remove(t.root);
      t.dispose();
    }
    this.practiceTargets = [];
  }

  private computeReticleAimDirection(): Vec3 {
    const eye: Vec3 = getPlayerEyePosition({
      x: this.localBody.x,
      y: this.localBody.y,
      z: this.localBody.z,
      yaw: this.localYaw,
      crouching: this.crouching,
      lean: this.targetLean,
    });

    // Camera forward vector (including subtle scope sway + recoil)
    this.camera.getWorldDirection(_vA);
    const camPos: Vec3 = { x: this.camera.position.x, y: this.camera.position.y, z: this.camera.position.z };
    const camDir: Vec3 = { x: _vA.x, y: _vA.y, z: _vA.z };

    // When scoped, camera is right at eye position -> direct vector!
    if (this.aiming) {
      return camDir;
    }

    // In third-person hip fire, find exact world convergence point under the center crosshair
    const worldHit = raycastWorld(this.currentMap, camPos, camDir, SNIPER_CONFIG.maxRange);
    const maxDist = worldHit ? worldHit.distance : SNIPER_CONFIG.maxRange;

    const remoteTargets =
      this.mode === 'multiplayer'
        ? Array.from(this.remoteVisuals.values()).map((rv) => ({
            id: rv.state.id,
            x: rv.currentPos.x,
            y: rv.currentPos.y,
            z: rv.currentPos.z,
            yaw: rv.currentYaw,
            crouching: rv.state.crouching,
            lean: rv.state.lean,
            alive: rv.state.alive,
          }))
        : this.practiceTargets.map((t) => ({
            id: t.id,
            x: t.root.position.x,
            y: t.root.position.y,
            z: t.root.position.z,
            alive: t.alive,
          }));

    const pHit = raycastPlayers(camPos, camDir, maxDist, this.localId, remoteTargets);
    const aimPoint = pHit
      ? pHit.point
      : worldHit
        ? worldHit.point
        : {
            x: camPos.x + camDir.x * 160,
            y: camPos.y + camDir.y * 160,
            z: camPos.z + camDir.z * 160,
          };

    const dx = aimPoint.x - eye.x;
    const dy = aimPoint.y - eye.y;
    const dz = aimPoint.z - eye.z;
    const len = Math.hypot(dx, dy, dz) || 1;
    return { x: dx / len, y: dy / len, z: dz / len };
  }

  private resolvePracticeShot(dir: Vec3): void {
    const eye: Vec3 = getPlayerEyePosition({
      x: this.localBody.x,
      y: this.localBody.y,
      z: this.localBody.z,
      yaw: this.localYaw,
      crouching: this.crouching,
      lean: this.targetLean,
    });
    const worldHit = raycastWorld(this.currentMap, eye, dir, SNIPER_CONFIG.maxRange);
    const maxDist = worldHit ? worldHit.distance : SNIPER_CONFIG.maxRange;

    const targets = this.practiceTargets.map((t) => ({
      id: t.id,
      x: t.root.position.x,
      y: t.root.position.y,
      z: t.root.position.z,
      alive: t.alive,
    }));

    const hit = raycastPlayers(eye, dir, maxDist, this.localId, targets);
    const endPoint = hit
      ? hit.point
      : worldHit
        ? worldHit.point
        : { x: eye.x + dir.x * 160, y: eye.y + dir.y * 160, z: eye.z + dir.z * 160 };

    const hitType: ShotBroadcast['hitType'] = hit
      ? hit.hitPart === 'head'
        ? 'head'
        : 'body'
      : worldHit
        ? 'world'
        : 'none';

    this.handleShotBroadcast({
      shotId: `${Date.now()}`,
      shooterId: this.localId,
      shooterName: this.localName,
      origin: eye,
      endPoint,
      hitType,
    });

    if (hit) {
      const target = this.practiceTargets.find((t) => t.id === hit.targetId);
      if (target && target.alive) {
        const isHead = hit.hitPart === 'head';
        const dmg = isHead ? 100 : 55;
        target.hp -= dmg;
        this.practiceHits += 1;
        if (isHead) this.practiceHeadshots += 1;
        const eliminated = target.hp <= 0;
        if (eliminated) {
          target.alive = false;
          target.root.visible = false;
          target.respawnAt = performance.now() + 2600;
          this.localKills += 1;
          if (isHead) this.localHeadshots += 1;
        }
        const hitEvt: HitConfirmEvent = {
          targetId: target.id,
          targetName: 'Steel Target',
          damage: dmg,
          headshot: isHead,
          eliminated,
          distanceMeters: Math.max(1, Math.round(hit.distance)),
        };
        this.handleHitConfirm(hitEvt);
        this.callbacks.onPracticeHit?.(hitEvt);
      }
    }
  }

  private spawnTracer(start: THREE.Vector3, end: THREE.Vector3, colorHex: number): void {
    const dist = start.distanceTo(end);
    if (dist < 0.2) return;
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.tracerGeo, mat);
    mesh.position.copy(start).lerp(end, 0.5);
    mesh.scale.set(1, 1, dist);
    mesh.lookAt(end);
    this.scene.add(mesh);
    this.tracers.push({ line: mesh, age: 0, maxAge: 0.18 });
  }

  private triggerMuzzleFlash(pos: THREE.Vector3): void {
    this.muzzleLight.position.copy(pos);
    this.muzzleLight.intensity = 7;
    this.muzzleFlashTimer = 0.065;
  }

  private spawnImpactParticles(pos: THREE.Vector3, colorHex: number, count: number): void {
    const actualCount = this.settings.graphicsQuality === 'low' ? Math.ceil(count / 2) : count;
    for (let i = 0; i < actualCount; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 1 });
      const mesh = new THREE.Mesh(this.particleGeo, mat);
      mesh.position.copy(pos);
      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * 7.5,
        1.5 + Math.random() * 5.2,
        (Math.random() - 0.5) * 7.5,
      );
      this.scene.add(mesh);
      this.particles.push({ mesh, vel, age: 0, maxAge: 0.35 + Math.random() * 0.25 });
    }
  }

  private getForwardStrafeInput(): { forward: number; right: number; sprint: boolean } {
    let forward = 0;
    let right = 0;
    if (this.heldKeys.has('KeyW') || this.heldKeys.has('ArrowUp')) forward += 1;
    if (this.heldKeys.has('KeyS') || this.heldKeys.has('ArrowDown')) forward -= 1;
    if (this.heldKeys.has('KeyD') || this.heldKeys.has('ArrowRight')) right += 1;
    if (this.heldKeys.has('KeyA') || this.heldKeys.has('ArrowLeft')) right -= 1;

    if (Math.abs(this.mobileMoveX) > 0.05 || Math.abs(this.mobileMoveY) > 0.05) {
      right = this.mobileMoveX;
      forward = this.mobileMoveY;
    }

    const sprint =
      (this.heldKeys.has('ShiftLeft') || this.heldKeys.has('ShiftRight') || this.mobileSprint) &&
      !this.aiming &&
      forward > 0.25;

    return { forward, right, sprint };
  }

  // --- Main Render & Simulation Loop ---

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(() => this.tick());
    } else {
      this.frameId = requestAnimationFrame(() => this.tick());
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    if (!sync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const poll = () => {
      if (this.disposed) {
        gl.deleteSync(sync);
        return;
      }
      const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick(): void {
    if (this.disposed) return;

    const nowMs = performance.now();
    const rawDt = (nowMs - this.lastTimeMs) / 1000;
    this.lastTimeMs = nowMs;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
    this.elapsedSec += dt;

    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
    } else {
      this.stepSimulation(dt, nowMs);
    }

    this.renderer.render(this.scene, this.camera);
    this.scheduleNextFrame();
  }

  private stepSimulation(dt: number, nowMs: number): void {
    // 1. Update VFX (tracers, muzzle flash, impact sparks)
    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer -= dt;
      if (this.muzzleFlashTimer <= 0) this.muzzleLight.intensity = 0;
    }

    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i];
      t.age += dt;
      const mat = t.line.material as THREE.MeshBasicMaterial;
      if (t.age >= t.maxAge) {
        this.scene.remove(t.line);
        mat.dispose();
        this.tracers.splice(i, 1);
      } else {
        mat.opacity = 1 - t.age / t.maxAge;
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += dt;
      const mat = p.mesh.material as THREE.MeshBasicMaterial;
      if (p.age >= p.maxAge) {
        this.scene.remove(p.mesh);
        mat.dispose();
        this.particles.splice(i, 1);
      } else {
        p.vel.y -= 16 * dt;
        p.mesh.position.addScaledVector(p.vel, dt);
        p.mesh.scale.setScalar(1 - p.age / p.maxAge);
        mat.opacity = 1 - p.age / p.maxAge;
      }
    }

    // 2. Menu mode: smooth live camera orbit around the sniper arena
    if (this.mode === 'menu') {
      const orb = this.currentMap.menuCameraOrbit;
      const angle = this.elapsedSec * orb.speed;
      this.camera.position.set(
        orb.center.x + Math.cos(angle) * orb.radius,
        orb.height + Math.sin(angle * 0.7) * 2.2,
        orb.center.z + Math.sin(angle) * orb.radius,
      );
      this.camera.lookAt(orb.center.x, orb.center.y, orb.center.z);
      if (Math.abs(this.camera.fov - 56) > 0.1) {
        this.camera.fov = 56;
        this.camera.updateProjectionMatrix();
      }
      return;
    }

    // 2b. Animate 3D Mode Objective Visuals (Elimination Safe Zone + Vantage Beacon)
    if (this.mode === 'multiplayer' && this.latestModeState) {
      const sz = this.latestModeState.safeZone;
      if (sz) {
        this.safeZoneGroup.visible = true;
        this.safeZoneCurrentRadius = THREE.MathUtils.damp(this.safeZoneCurrentRadius, sz.radius, 8, dt);
        this.safeZoneGroup.position.set(sz.x, 0, sz.z);
        this.safeZoneWall.scale.set(this.safeZoneCurrentRadius, 1, this.safeZoneCurrentRadius);
        this.safeZoneRing.scale.set(this.safeZoneCurrentRadius, this.safeZoneCurrentRadius, 1);
        const wallMat = this.safeZoneWall.material as THREE.MeshBasicMaterial;
        wallMat.opacity = sz.shrinking ? 0.14 + Math.sin(this.elapsedSec * 5) * 0.035 : 0.08;
      } else {
        this.safeZoneGroup.visible = false;
      }

      const vz = this.latestModeState.vantageZone;
      if (vz) {
        this.vantageGroup.visible = true;
        this.vantageGroup.position.set(vz.x, vz.y + 0.08, vz.z);
        this.vantageRing.scale.set(vz.radius, vz.radius, 1);
        const pulse = 0.65 + Math.sin(this.elapsedSec * 4.5) * 0.18;
        const ringMat = this.vantageRing.material as THREE.MeshBasicMaterial;
        const beamMat = this.vantageBeam.material as THREE.MeshBasicMaterial;
        const colorHex = vz.contested
          ? 0xf59e0b
          : vz.holderId === this.localId
            ? 0x34d399
            : vz.holderId
              ? 0xf43f5e
              : 0xe5a024;
        ringMat.color.setHex(colorHex);
        beamMat.color.setHex(colorHex);
        ringMat.opacity = vz.contested ? pulse : 0.78;
        beamMat.opacity = vz.contested ? 0.28 * pulse : 0.18;
      } else {
        this.vantageGroup.visible = false;
      }
    } else {
      this.safeZoneGroup.visible = false;
      this.vantageGroup.visible = false;
    }

    // 3. Practice Range target animation & respawn
    if (this.mode === 'practice') {
      for (const t of this.practiceTargets) {
        if (!t.alive && nowMs >= t.respawnAt) {
          t.alive = true;
          t.hp = 100;
          t.root.visible = true;
        }
        if (t.alive && t.moveAxis !== 'none') {
          const offset = Math.sin(this.elapsedSec * t.moveSpeed + t.phase) * t.moveAmp;
          t.root.position.set(
            t.baseX + (t.moveAxis === 'x' ? offset : 0),
            t.baseY,
            t.baseZ + (t.moveAxis === 'z' ? offset : 0),
          );
        }
      }

      // Practice reload completion
      if (this.localReloading) {
        const elapsed = nowMs - this.localReloadStart;
        this.localReloadProgress = Math.min(1, elapsed / SNIPER_CONFIG.reloadDurationMs);
        if (elapsed >= SNIPER_CONFIG.reloadDurationMs) {
          this.localReloading = false;
          this.localReloadProgress = 0;
          this.localAmmo = SNIPER_CONFIG.magazineSize;
        }
      }
    }

    // 4. Local Player Physics Prediction, Stance & Input Streaming
    const { forward, right, sprint: rawSprint } = this.paused
      ? { forward: 0, right: 0, sprint: false }
      : this.getForwardStrafeInput();
    const jump = this.jumpQueued && !this.paused;
    this.jumpQueued = false;

    // Stand up on jump; otherwise crouch stays toggled until C / CRCH is pressed again
    if (jump && this.crouching) {
      this.crouching = false;
    }
    const sprint = rawSprint && !this.crouching;

    // Reset lean if eliminated; otherwise Q / E stays toggled until pressed again
    if (!this.localAlive) {
      this.targetLean = 0;
    }

    // Smooth exponential damping for crouch & lean transitions
    this.currentCrouch = THREE.MathUtils.damp(this.currentCrouch, this.crouching ? 1 : 0, 14, dt);
    this.currentLean = THREE.MathUtils.damp(this.currentLean, this.targetLean, 14, dt);

    const canMove = this.localAlive && (this.mode === 'practice' || this.matchPhase === 'playing');
    if (canMove) {
      stepPlayerPhysics(
        this.localBody,
        { forward, right, jump, sprint, aiming: this.aiming, crouching: this.crouching, yaw: this.localYaw },
        this.currentMap,
        dt,
      );

      // Subtle tactical footsteps (quieter/slower cadence when crouched)
      const horizSpeed = Math.hypot(this.localBody.vx, this.localBody.vz);
      if (this.localBody.grounded && horizSpeed > 1.2) {
        this.localStridePhase += dt * horizSpeed * 1.45;
        this.footstepAccum += dt * (sprint ? 2.8 : this.crouching ? 1.15 : 1.9);
        if (this.footstepAccum >= 1) {
          this.footstepAccum = 0;
          this.sound.playFootstep(sprint);
        }
      } else {
        this.localStridePhase = THREE.MathUtils.damp(this.localStridePhase, 0, 10, dt);
      }
    }

    // Stream movement & stance input to authoritative multiplayer server (~33Hz)
    if (this.mode === 'multiplayer') {
      this.inputSendAccum += dt;
      if (this.inputSendAccum >= 0.03) {
        this.inputSeq += 1;
        this.callbacks.onSendInput({
          seq: this.inputSeq,
          forward: canMove ? forward : 0,
          right: canMove ? right : 0,
          jump: canMove && jump,
          sprint: canMove && sprint,
          crouching: this.crouching,
          lean: this.targetLean,
          aiming: this.aiming,
          zoomLevel: this.zoomLevel,
          yaw: this.localYaw,
          pitch: this.localPitch,
          dt: Math.min(0.05, this.inputSendAccum),
        });
        this.inputSendAccum = 0;
      }
    }

    // 5. Animate Local Operator Rig (Crouch squat + Q/E lateral lean + stride)
    if (this.localRig) {
      this.localRig.root.visible = this.localAlive && !this.aiming;
      this.localRig.root.position.set(this.localBody.x, this.localBody.y, this.localBody.z);
      this.localRig.root.rotation.y = this.localYaw;

      const c = this.currentCrouch;
      const l = this.currentLean;
      this.localRig.pelvis.position.y = 0.84 - c * 0.34;
      this.localRig.leftLeg.position.y = 0.78 - c * 0.24;
      this.localRig.rightLeg.position.y = 0.78 - c * 0.24;
      this.localRig.leftLeg.scale.y = 1 - c * 0.31;
      this.localRig.rightLeg.scale.y = 1 - c * 0.31;

      this.localRig.upperBody.position.set(l * 0.34, 0.92 - c * 0.36 - Math.abs(l) * 0.06, 0);
      this.localRig.upperBody.rotation.x = this.localPitch * 0.55 + c * 0.12;
      this.localRig.upperBody.rotation.z = -l * 0.34;
      this.localRig.headGroup.rotation.x = this.localPitch * 0.45 - c * 0.1;
      this.localRig.headGroup.rotation.z = -l * 0.1;

      const stride = Math.sin(this.localStridePhase) * (0.55 - c * 0.2);
      this.localRig.leftLeg.rotation.x = stride;
      this.localRig.rightLeg.rotation.x = -stride;
      this.localRig.shieldRing.visible = this.localSpawnProtected;

      // Rifle recoil & reload tilt animation
      this.recoilKickZ = THREE.MathUtils.damp(this.recoilKickZ, 0, 10, dt);
      const reloadTilt = this.localReloading ? Math.sin(this.localReloadProgress * Math.PI) * 0.55 : 0;
      this.localRig.rifleGroup.position.z = -0.26 + this.recoilKickZ;
      this.localRig.rifleGroup.rotation.x = reloadTilt + this.recoilKickZ * 0.8;
      this.localRig.rifleGroup.rotation.z = reloadTilt * 0.45;
    }

    // 6. Interpolate Remote Operators (including live crouch & Q/E lean)
    for (const rv of this.remoteVisuals.values()) {
      const alive = rv.state.alive;
      rv.rig.root.visible = alive;
      if (!alive) continue;

      const lerpFactor = 1 - Math.exp(-14 * dt);
      rv.currentPos.lerp(rv.targetPos, lerpFactor);

      // Shortest-angle yaw interpolation
      let dyaw = rv.targetYaw - rv.currentYaw;
      while (dyaw > Math.PI) dyaw -= Math.PI * 2;
      while (dyaw < -Math.PI) dyaw += Math.PI * 2;
      rv.currentYaw += dyaw * lerpFactor;
      rv.currentPitch = THREE.MathUtils.lerp(rv.currentPitch, rv.targetPitch, lerpFactor);
      rv.currentCrouch = THREE.MathUtils.damp(rv.currentCrouch, rv.state.crouching ? 1 : 0, 14, dt);
      rv.currentLean = THREE.MathUtils.damp(rv.currentLean, rv.state.lean ?? 0, 14, dt);

      const rc = rv.currentCrouch;
      const rl = rv.currentLean;

      rv.rig.root.position.copy(rv.currentPos);
      rv.rig.root.rotation.y = rv.currentYaw;
      rv.rig.pelvis.position.y = 0.84 - rc * 0.34;
      rv.rig.leftLeg.position.y = 0.78 - rc * 0.24;
      rv.rig.rightLeg.position.y = 0.78 - rc * 0.24;
      rv.rig.leftLeg.scale.y = 1 - rc * 0.31;
      rv.rig.rightLeg.scale.y = 1 - rc * 0.31;

      rv.rig.upperBody.position.set(rl * 0.34, 0.92 - rc * 0.36 - Math.abs(rl) * 0.06, 0);
      rv.rig.upperBody.rotation.x = rv.currentPitch * 0.55 + rc * 0.12;
      rv.rig.upperBody.rotation.z = -rl * 0.34;
      rv.rig.headGroup.rotation.x = rv.currentPitch * 0.45 - rc * 0.1;
      rv.rig.headGroup.rotation.z = -rl * 0.1;

      if (rv.speed > 0.6) {
        rv.stridePhase += dt * rv.speed * 1.45;
      }
      const s = rv.speed > 0.6 ? Math.sin(rv.stridePhase) * (0.55 - rc * 0.2) : 0;
      rv.rig.leftLeg.rotation.x = s;
      rv.rig.rightLeg.rotation.x = -s;

      // Scope glint visible when opponent is aiming down sights toward camera!
      rv.rig.scopeGlint.visible = rv.state.aiming && rv.state.zoomLevel >= 1;
      rv.rig.shieldRing.visible = rv.state.spawnProtected;

      // Keep floating nameplate & health bar snug above crouched/leaned head
      rv.rig.nameSprite.position.set(rl * 0.36, 2.24 - rc * 0.48, 0);
      rv.rig.hpBarGroup.position.set(rl * 0.36, 1.98 - rc * 0.48, 0);

      // Update floating health bar
      const hpRatio = Math.max(0, Math.min(1, rv.state.hp / SNIPER_CONFIG.maxHealth));
      rv.rig.hpBarFill.scale.x = Math.max(0.001, hpRatio);
      rv.rig.hpBarFill.position.x = -(1 - hpRatio) * 0.44;
      const fillMat = rv.rig.hpBarFill.material as THREE.MeshBasicMaterial;
      fillMat.color.setHex(hpRatio > 0.5 ? 0x22c55e : hpRatio > 0.25 ? 0xe5a024 : 0xef4444);
      rv.rig.hpBarGroup.lookAt(this.camera.position);
    }

    // 7. Update Third-Person Over-The-Shoulder / Scoped Sniper Camera
    this.updatePlayerCamera(dt);

    // 8. Sample Rangefinder Distance (~8Hz when aiming)
    this.rangeSampleAccum += dt;
    if (this.rangeSampleAccum >= 0.12) {
      this.rangeSampleAccum = 0;
      if (this.aiming && this.localAlive) {
        this.camera.getWorldDirection(_vA);
        const wHit = raycastWorld(
          this.currentMap,
          { x: this.camera.position.x, y: this.camera.position.y, z: this.camera.position.z },
          { x: _vA.x, y: _vA.y, z: _vA.z },
          SNIPER_CONFIG.maxRange,
        );
        this.rangeMeters = wHit ? Math.round(wHit.distance) : null;
      } else {
        this.rangeMeters = null;
      }
    }

    // 9. Throttled HUD Telemetry Push (~18Hz)
    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.055) {
      this.hudEmitAccum = 0;
      this.emitHudNow();
    }
  }

  private updatePlayerCamera(dt: number): void {
    // Smoothly decay recoil and camera shake
    this.recoilPitch = THREE.MathUtils.damp(this.recoilPitch, 0, 9.5, dt);
    this.shakeIntensity = THREE.MathUtils.damp(this.shakeIntensity, 0, 12, dt);
    this.swayTime += dt;

    // Breathing sway when scoped (40% steadier while crouched!)
    const crouchSteady = 1 - this.currentCrouch * 0.4;
    const swayMult =
      (this.aiming ? (this.zoomLevel === 3 ? 0.0028 : this.zoomLevel === 2 ? 0.0019 : 0.0012) : 0) *
      crouchSteady;
    const swayX = Math.sin(this.swayTime * 1.45) * swayMult;
    const swayY = Math.cos(this.swayTime * 2.15) * swayMult * 0.7;

    const effYaw = this.localYaw + swayX;
    const effPitch = THREE.MathUtils.clamp(this.localPitch + this.recoilPitch + swayY, -1.4, 1.4);

    // Target FOV per zoom tier
    const targetFov =
      !this.aiming || !this.localAlive
        ? this.settings.fov
        : this.zoomLevel === 1
          ? 34
          : this.zoomLevel === 2
            ? 17
            : 8.5;

    this.currentFov = THREE.MathUtils.damp(this.currentFov, targetFov, 15, dt);
    if (Math.abs(this.camera.fov - this.currentFov) > 0.03) {
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }

    // Eye pivot position shifted smoothly by crouch height and Q/E lateral lean
    const baseEyeH = THREE.MathUtils.lerp(
      SNIPER_CONFIG.eyeHeight,
      SNIPER_CONFIG.crouchEyeHeight,
      this.currentCrouch,
    );
    const leanRightX = Math.cos(effYaw);
    const leanRightZ = -Math.sin(effYaw);
    let leanShift = this.currentLean * SNIPER_CONFIG.leanOffset;

    // Prevent leaning eye/camera into a solid wall
    const centerEyeY = this.localBody.y + baseEyeH - Math.abs(this.currentLean) * 0.08;
    if (Math.abs(leanShift) > 0.03) {
      const sign = Math.sign(leanShift);
      const leanWallHit = raycastWorld(
        this.currentMap,
        { x: this.localBody.x, y: centerEyeY, z: this.localBody.z },
        { x: leanRightX * sign, y: 0, z: leanRightZ * sign },
        Math.abs(leanShift) + 0.24,
      );
      if (leanWallHit) {
        leanShift = sign * Math.max(0, leanWallHit.distance - 0.24);
      }
    }

    const eyeX = this.localBody.x + leanRightX * leanShift;
    const eyeY = centerEyeY;
    const eyeZ = this.localBody.z + leanRightZ * leanShift;

    if (!this.localAlive) {
      // Elevated spectator orbit over elimination spot while waiting for respawn
      const orbitA = this.elapsedSec * 0.55;
      _camDesired.set(eyeX + Math.cos(orbitA) * 7, eyeY + 5.5, eyeZ + Math.sin(orbitA) * 7);
      this.currentCamPos.lerp(_camDesired, 1 - Math.exp(-6 * dt));
      this.camera.up.set(0, 1, 0);
      this.camera.position.copy(this.currentCamPos);
      this.camera.lookAt(eyeX, eyeY, eyeZ);
      return;
    }

    if (this.aiming) {
      // Scoped first-person optic camera anchored right at crouched/leaned eye height with tactical roll
      const shakeX = (Math.random() - 0.5) * this.shakeIntensity;
      const shakeY = (Math.random() - 0.5) * this.shakeIntensity;
      this.camera.up.set(0, 1, 0);
      this.camera.position.set(eyeX + shakeX, eyeY + shakeY, eyeZ);
      this.camera.rotation.order = 'YXZ';
      this.camera.rotation.y = effYaw;
      this.camera.rotation.x = effPitch;
      this.camera.rotation.z = -this.currentLean * SNIPER_CONFIG.leanRollRad;
      this.currentCamPos.copy(this.camera.position);
      return;
    }

    // Third-Person Over-The-Shoulder Camera (dynamically mirrors shoulder side when leaning left with Q!)
    const sinY = Math.sin(effYaw);
    const cosY = Math.cos(effYaw);
    const cosP = Math.cos(effPitch);
    const sinP = Math.sin(effPitch);

    // Look forward vector
    _vB.set(-sinY * cosP, sinP, -cosY * cosP).normalize();
    // Right shoulder vector
    _vC.set(cosY, 0, -sinY).normalize();

    const shoulderOffsetRight = 0.72 + this.currentLean * 0.55;
    const shoulderOffsetUp = 0.34 - this.currentCrouch * 0.1;
    const followDist = 3.85 - this.currentCrouch * 0.35;

    // Anchor pivot at shoulder
    _camTarget.set(
      eyeX + _vC.x * shoulderOffsetRight,
      eyeY + shoulderOffsetUp,
      eyeZ + _vC.z * shoulderOffsetRight,
    );

    // Desired camera position behind shoulder along opposite of look vector
    _camDesired.copy(_camTarget).addScaledVector(_vB, -followDist);

    // Camera wall-collision raycast so walls/buildings never block view!
    _vA.copy(_camDesired).sub(_camTarget);
    const desiredLen = _vA.length();
    if (desiredLen > 0.05) {
      _vA.divideScalar(desiredLen);
      const colHit = raycastWorld(
        this.currentMap,
        { x: _camTarget.x, y: _camTarget.y, z: _camTarget.z },
        { x: _vA.x, y: _vA.y, z: _vA.z },
        desiredLen,
      );
      if (colHit) {
        const safeDist = Math.max(0.55, colHit.distance - 0.32);
        _camDesired.copy(_camTarget).addScaledVector(_vA, safeDist);
      }
    }

    // Prevent camera dipping underground
    const minCamY = groundHeightAt(this.currentMapId, _camDesired.x, _camDesired.z) + 0.4;
    if (_camDesired.y < minCamY) _camDesired.y = minCamY;

    // Smooth camera follow
    const camBlend = 1 - Math.exp(-22 * dt);
    this.currentCamPos.lerp(_camDesired, camBlend);

    const shakeX = (Math.random() - 0.5) * this.shakeIntensity;
    const shakeY = (Math.random() - 0.5) * this.shakeIntensity;
    this.camera.position.set(
      this.currentCamPos.x + shakeX,
      this.currentCamPos.y + shakeY,
      this.currentCamPos.z,
    );

    // Apply subtle tactical camera roll while leaning in third-person
    const rollAngle = -this.currentLean * SNIPER_CONFIG.leanRollRad * 0.72;
    this.camera.up.set(0, 1, 0).applyAxisAngle(_vB, rollAngle);

    // Look ahead from shoulder pivot along aim vector
    _vA.copy(_camTarget).addScaledVector(_vB, 42);
    this.camera.lookAt(_vA);
    _quat.setFromAxisAngle(_upAxis, 0);
  }

  private emitHudNow(): void {
    const horizSpeed = Math.hypot(this.localBody.vx, this.localBody.vz);
    const spread = Math.min(1, horizSpeed / SNIPER_CONFIG.sprintSpeed + (this.localBody.grounded ? 0 : 0.65));
    const boltElapsed = performance.now() - this.localLastShotAt;
    const boltReady = Math.max(0, Math.min(1, boltElapsed / SNIPER_CONFIG.fireCooldownMs));

    const sz = this.latestModeState?.safeZone;
    const outsideSafeZone = Boolean(
      this.mode === 'multiplayer' &&
        this.localAlive &&
        sz &&
        Math.hypot(this.localBody.x - sz.x, this.localBody.z - sz.z) > sz.radius,
    );

    const vz = this.latestModeState?.vantageZone;
    const vantageDist =
      this.mode === 'multiplayer' && vz
        ? Math.round(Math.hypot(this.localBody.x - vz.x, this.localBody.z - vz.z))
        : null;
    const inVantageZone = Boolean(
      this.mode === 'multiplayer' &&
        this.localAlive &&
        vz &&
        Math.hypot(this.localBody.x - vz.x, this.localBody.z - vz.z) <= vz.radius &&
        this.localBody.y >= vz.y - 1.1,
    );

    this.callbacks.onHudUpdate({
      hp: this.localHp,
      alive: this.localAlive,
      respawnRemainingMs: this.localRespawnMs,
      spawnProtected: this.localSpawnProtected,
      ammo: this.localAmmo,
      maxAmmo: this.localMaxAmmo,
      reloading: this.localReloading,
      reloadProgress: this.localReloadProgress,
      aiming: this.aiming,
      zoomLevel: this.zoomLevel,
      crouching: this.crouching,
      lean: this.targetLean,
      crosshairSpread: spread * (this.crouching ? 0.65 : 1),
      rangeMeters: this.rangeMeters,
      kills: this.localKills,
      deaths: this.localDeaths,
      headshots: this.localHeadshots,
      score: this.localScore,
      roundWins: this.localRoundWins,
      outsideSafeZone,
      inVantageZone,
      vantageDistanceMeters: vantageDist,
      pointerLocked: this.pointerLocked,
      boltCooldownProgress: boltReady,
      practiceHits: this.practiceHits,
      practiceHeadshots: this.practiceHeadshots,
    });
  }

  // --- DOM Input Listeners ---

  private onResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (this.mode === 'menu') return;
    // Ignore typing inside input fields
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    if (e.code === 'Escape') {
      if (!this.paused) {
        this.callbacks.onPauseRequested();
      }
      return;
    }

    if (e.code === 'Tab') {
      e.preventDefault();
      this.callbacks.onScoreboardToggle(true);
      return;
    }

    if (this.paused) return;

    this.heldKeys.add(e.code);

    if (e.code === 'Space' && !e.repeat) {
      e.preventDefault();
      this.crouching = false;
      this.jumpQueued = true;
    } else if (e.code === 'KeyC' && !e.repeat) {
      this.triggerCrouchToggle();
    } else if (e.code === 'KeyQ' && !e.repeat) {
      this.toggleMobileLean(-1);
    } else if (e.code === 'KeyE' && !e.repeat) {
      this.toggleMobileLean(1);
    } else if (e.code === 'KeyR' && !e.repeat) {
      this.triggerReload();
    } else if ((e.code === 'KeyF' || e.code === 'KeyV') && !e.repeat) {
      this.cycleZoomLevel();
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.heldKeys.delete(e.code);
    if (e.code === 'Tab') {
      e.preventDefault();
      this.callbacks.onScoreboardToggle(false);
    }
  };

  private onBlur = (): void => {
    this.heldKeys.clear();
    this.mobileMoveX = 0;
    this.mobileMoveY = 0;
    this.callbacks.onScoreboardToggle(false);
  };

  private onPointerLockChange = (): void => {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    if (!this.pointerLocked && this.mode !== 'menu' && !this.paused && !this.settings.showMobileControls) {
      // Release aiming on unlock so screen stays clean
      this.aiming = false;
      this.zoomLevel = 0;
    }
    this.emitHudNow();
  };

  private onMouseMove = (e: MouseEvent): void => {
    if (!this.pointerLocked || this.paused || this.mode === 'menu') return;
    this.applyLookDelta(e.movementX, e.movementY);
  };

  private onMouseDown = (e: MouseEvent): void => {
    if (this.mode === 'menu' || this.paused || this.settings.showMobileControls) return;
    if (e.target !== this.renderer.domElement) return;

    this.sound.unlock();
    if (!this.pointerLocked) {
      this.requestPointerLock();
      return;
    }

    if (e.button === 0) {
      this.triggerShoot();
    } else if (e.button === 2) {
      this.triggerAimToggle();
    }
  };

  private onWheel = (e: WheelEvent): void => {
    if (!this.pointerLocked || !this.aiming || this.paused || this.mode === 'menu') return;
    e.preventDefault();
    const dir = e.deltaY < 0 ? 1 : -1;
    const next = Math.max(1, Math.min(3, this.zoomLevel + dir)) as ZoomLevel;
    if (next !== this.zoomLevel) {
      this.zoomLevel = next;
      this.preferredZoom = next;
      this.sound.playScopeToggle(next);
      this.emitHudNow();
    }
  };

  private onContextMenu = (e: MouseEvent): void => {
    if (this.mode !== 'menu') {
      e.preventDefault();
    }
  };

  private bindEvents(): void {
    window.addEventListener('resize', this.onResize);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    document.addEventListener('mousemove', this.onMouseMove);
    this.renderer.domElement.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('wheel', this.onWheel, { passive: false });
    this.renderer.domElement.addEventListener('contextmenu', this.onContextMenu);
  }

  private unbindEvents(): void {
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    document.removeEventListener('mousemove', this.onMouseMove);
    this.renderer.domElement.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('wheel', this.onWheel);
    this.renderer.domElement.removeEventListener('contextmenu', this.onContextMenu);
  }
}
