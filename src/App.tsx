import { useCallback, useEffect, useRef, useState } from 'react';
import { RotateCw } from 'lucide-react';
import { AuthModal } from './components/AuthModal.tsx';
import { GameHud } from './components/GameHud.tsx';
import { LobbyScreen } from './components/LobbyScreen.tsx';
import { MainMenu } from './components/MainMenu.tsx';
import { MobileControls } from './components/MobileControls.tsx';
import { MobileHudEditor } from './components/MobileHudEditor.tsx';
import { HowToPlayModal, PauseModal, SettingsModal } from './components/Modals.tsx';
import { VictoryScreen } from './components/VictoryScreen.tsx';
import { MultiplayerClient } from './game/MultiplayerClient.ts';
import { SniperGameEngine, type HudTelemetry } from './game/SniperGameEngine.ts';
import { SoundEngine } from './game/SoundEngine.ts';
import {
  loadMobileHudLayout,
  saveMobileHudLayout,
  type MobileHudLayout,
} from './shared/mobileHudLayout.ts';
import {
  DEFAULT_USER_SETTINGS,
  SNIPER_CONFIG,
  type AuthUser,
  type HitConfirmEvent,
  type KillFeedEntry,
  type MapId,
  type MatchEndPayload,
  type ModeWorldState,
  type PlayerNetState,
  type RoomSettings,
  type RoomSnapshot,
  type UserSettings,
  type WeaponId,
} from './shared/types.ts';

type ScreenState = 'menu' | 'lobby' | 'playing' | 'practice' | 'ended';

const INITIAL_HUD: HudTelemetry = {
  hp: SNIPER_CONFIG.maxHealth,
  alive: true,
  respawnRemainingMs: 0,
  spawnProtected: false,
  ammo: SNIPER_CONFIG.magazineSize,
  maxAmmo: SNIPER_CONFIG.magazineSize,
  activeWeapon: 'sniper',
  reloading: false,
  reloadProgress: 0,
  aiming: false,
  zoomLevel: 0,
  crouching: false,
  lean: 0,
  crosshairSpread: 0,
  rangeMeters: null,
  kills: 0,
  deaths: 0,
  headshots: 0,
  score: 0,
  roundWins: 0,
  outsideSafeZone: false,
  inVantageZone: false,
  vantageDistanceMeters: null,
  pointerLocked: false,
  boltCooldownProgress: 1,
  practiceHits: 0,
  practiceHeadshots: 0,
  fps: 60,
};

function detectMobileDevice(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & { userAgentData?: { mobile?: boolean } };
  const ua = navigator.userAgent || '';
  if (
    /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile|Tablet|Silk|Kindle/i.test(ua) ||
    nav.userAgentData?.mobile === true ||
    (/Macintosh/i.test(ua) && typeof navigator.maxTouchPoints === 'number' && navigator.maxTouchPoints > 1)
  ) {
    return true;
  }
  // Catch phones/tablets even when "Desktop site" spoofs a Linux/Mac UA:
  // true mobile devices have coarse primary pointer + no hover + no fine pointer (mouse/trackpad)
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const noHover = window.matchMedia?.('(hover: none)').matches ?? false;
  const hasFinePointer = window.matchMedia?.('(any-pointer: fine)').matches ?? false;
  const hasTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  if (coarse && noHover && hasTouch && !hasFinePointer) {
    return true;
  }
  // Never falsely trigger on desktop OSes (including touchscreen Windows/Mac/Chromebook laptops)
  if (/Windows NT|Win64|Win32|WOW64|Macintosh|Mac OS X|X11|Linux x86_64|CrOS/i.test(ua)) {
    return false;
  }
  return coarse && noHover && hasTouch;
}

function getViewportMetrics(): { width: number; height: number; isPortrait: boolean } {
  if (typeof window === 'undefined') {
    return { width: 1280, height: 720, isPortrait: false };
  }
  const width = Math.round(window.visualViewport?.width || window.innerWidth || document.documentElement.clientWidth || 1280);
  const height = Math.round(window.visualViewport?.height || window.innerHeight || document.documentElement.clientHeight || 720);
  const isPortrait =
    height !== width
      ? height > width
      : (window.matchMedia?.('(orientation: portrait)').matches ?? false);
  return { width, height, isPortrait };
}

async function requestMobileLandscape(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  try {
    const docEl = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void>;
    };
    if (!document.fullscreenElement) {
      if (docEl.requestFullscreen) {
        await docEl.requestFullscreen().catch(() => {});
      } else if (docEl.webkitRequestFullscreen) {
        await docEl.webkitRequestFullscreen().catch(() => {});
      }
    }
  } catch {
    // Fullscreen may not be supported (e.g., iOS Safari)
  }
  try {
    const orientation = window.screen?.orientation as
      | (ScreenOrientation & { lock?: (orientation: string) => Promise<void> })
      | undefined;
    if (orientation && typeof orientation.lock === 'function') {
      await orientation.lock('landscape');
      return true;
    }
  } catch {
    // Fallback handled by the mandatory portrait rotate overlay
  }
  return false;
}

function getInitialJoinCode(): string {
  if (typeof window === 'undefined') return '';
  const params = new URLSearchParams(window.location.search);
  const code = params.get('room');
  return code ? code.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) : '';
}

function generateDefaultNickname(): string {
  const num = Math.floor(10 + Math.random() * 89);
  return `Ranger${num}`;
}

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<SniperGameEngine | null>(null);
  const mpRef = useRef<MultiplayerClient | null>(null);
  const soundRef = useRef<SoundEngine | null>(null);

  const [viewport, setViewport] = useState<{
    isMobile: boolean;
    width: number;
    height: number;
    isPortrait: boolean;
  }>(() => {
    const metrics = getViewportMetrics();
    return {
      isMobile: detectMobileDevice(),
      ...metrics,
    };
  });
  const isMobileDevice = viewport.isMobile;
  const isPortrait = viewport.isPortrait;
  const showRotateOverlay =
    (isMobileDevice && isPortrait) || (isPortrait && viewport.width <= 768);
  const [rotateHint, setRotateHint] = useState<string | null>(null);

  const [loading, setLoading] = useState<{ active: boolean; percent: number; label: string }>({
    active: true,
    percent: 15,
    label: 'Initializing 3D sniper arena...',
  });

  const [screen, setScreen] = useState<ScreenState>('menu');
  const screenRef = useRef<ScreenState>('menu');
  screenRef.current = screen;

  const [nickname, setNickname] = useState<string>(() => generateDefaultNickname());
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const authTokenRef = useRef<string | null>(null);
  authTokenRef.current = authToken;
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [initialJoinCode] = useState<string>(() => getInitialJoinCode());
  const [previewMapId, setPreviewMapId] = useState<MapId>('outpost_ridge');
  const [settings, setSettings] = useState<UserSettings>(() => {
    const mobile = detectMobileDevice();
    return {
      ...DEFAULT_USER_SETTINGS,
      graphicsQuality: mobile ? 'medium' : DEFAULT_USER_SETTINGS.graphicsQuality,
      showMobileControls: mobile,
    };
  });

  const [connected, setConnected] = useState(false);
  const [pingMs, setPingMs] = useState<number>(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [room, setRoom] = useState<RoomSnapshot | null>(null);
  const [localPlayerId, setLocalPlayerId] = useState<string>('');
  const localPlayerIdRef = useRef<string>('');
  localPlayerIdRef.current = localPlayerId;

  const [worldPlayers, setWorldPlayers] = useState<PlayerNetState[]>([]);
  const latestWorldPlayersRef = useRef<PlayerNetState[]>([]);
  const [modeState, setModeState] = useState<ModeWorldState | null>(null);
  const lastModeSigRef = useRef<string>('');
  const [timeRemaining, setTimeRemaining] = useState<number>(300);
  const lastTimeSecRef = useRef<number>(300);
  const [countdownSec, setCountdownSec] = useState<number>(0);
  const lastCountdownRef = useRef<number>(0);
  const [hud, setHud] = useState<HudTelemetry>(INITIAL_HUD);
  const [killFeed, setKillFeed] = useState<KillFeedEntry[]>([]);
  const [hitMarker, setHitMarker] = useState<{ headshot: boolean; eliminated: boolean; key: number } | null>(null);
  const [lastHitNotice, setLastHitNotice] = useState<HitConfirmEvent | null>(null);
  const [damageFlashKey, setDamageFlashKey] = useState<number>(0);
  const [lastKiller, setLastKiller] = useState<{ name: string; headshot: boolean } | null>(null);
  const [matchResult, setMatchResult] = useState<MatchEndPayload | null>(null);

  const [paused, setPaused] = useState(false);
  const [scoreboardOpen, setScoreboardOpen] = useState(false);
  const scoreboardOpenRef = useRef(false);
  scoreboardOpenRef.current = scoreboardOpen;
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [howToPlayOpen, setHowToPlayOpen] = useState(false);
  const [mobileHudLayout, setMobileHudLayout] = useState<MobileHudLayout>(() => loadMobileHudLayout());
  const [hudEditorOpen, setHudEditorOpen] = useState(false);

  const hitTimeoutRef = useRef<number | null>(null);
  const noticeTimeoutRef = useRef<number | null>(null);
  const killFeedTimersRef = useRef<Set<number>>(new Set());

  const triggerHitUi = useCallback((hit: HitConfirmEvent) => {
    const key = Date.now() + Math.random();
    setHitMarker({ headshot: hit.headshot, eliminated: hit.eliminated, key });
    setLastHitNotice(hit);

    if (hitTimeoutRef.current) window.clearTimeout(hitTimeoutRef.current);
    hitTimeoutRef.current = window.setTimeout(() => setHitMarker(null), 240);

    if (noticeTimeoutRef.current) window.clearTimeout(noticeTimeoutRef.current);
    noticeTimeoutRef.current = window.setTimeout(
      () => setLastHitNotice(null),
      hit.eliminated ? 4000 : 1650,
    );
  }, []);

  // Initialize SoundEngine, Three.js SniperGameEngine, and Socket.IO MultiplayerClient once
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const sound = new SoundEngine();
    sound.setSettings(settings.masterVolume, settings.muted);
    soundRef.current = sound;

    const engine = new SniperGameEngine(
      mount,
      sound,
      settings,
      {
        onHudUpdate: (nextHud) => setHud(nextHud),
        onSendInput: (input) => mpRef.current?.sendInput(input),
        onSendShoot: (dir) => mpRef.current?.sendShoot(dir),
        onSendReload: () => mpRef.current?.sendReload(),
        onPauseRequested: () => {
          if (screenRef.current === 'playing' || screenRef.current === 'practice') {
            setPaused(true);
            engineRef.current?.setPaused(true);
          }
        },
        onScoreboardToggle: (open) => {
          if (screenRef.current === 'playing') {
            if (open) setWorldPlayers(latestWorldPlayersRef.current);
            setScoreboardOpen(open);
          }
        },
        onPracticeHit: (hit) => triggerHitUi(hit),
        onLoadProgress: (percent, label) => {
          setLoading({ active: percent < 100, percent, label });
        },
      },
      isMobileDevice,
    );
    engineRef.current = engine;

    const mp = new MultiplayerClient({
      onConnectionChange: (isConn, ping) => {
        setConnected(isConn);
        setPingMs(isConn ? ping : 0);
      },
      onRoomUpdated: (updatedRoom) => {
        setRoom(updatedRoom);
        setTimeRemaining(updatedRoom.timeRemainingSeconds);
        setCountdownSec(updatedRoom.countdownSeconds);

        const myId = mp.id || localPlayerIdRef.current;
        if (myId) setLocalPlayerId(myId);

        if (updatedRoom.phase === 'lobby') {
          setMatchResult(null);
          setPaused(false);
          setScoreboardOpen(false);
          setKillFeed([]);
          setScreen('lobby');
          engine.setMode('menu', { mapId: updatedRoom.settings.mapId });
        } else if (updatedRoom.phase === 'countdown' || updatedRoom.phase === 'playing') {
          if (screenRef.current !== 'playing') {
            setMatchResult(null);
            setPaused(false);
            setScoreboardOpen(false);
            setKillFeed([]);
            const me = updatedRoom.players.find((p) => p.id === myId);
            engine.setMode('multiplayer', {
              mapId: updatedRoom.settings.mapId,
              localPlayerId: myId,
              localName: me?.name ?? 'Operator',
              localColor: me?.color ?? '#E5A024',
              phase: updatedRoom.phase,
            });
            setScreen('playing');
          } else {
            engine.setMatchPhase(updatedRoom.phase);
          }
        } else if (updatedRoom.phase === 'ended') {
          engine.setMatchPhase('ended');
          engine.setPaused(true);
          engine.exitPointerLock();
          setPaused(false);
          setScoreboardOpen(false);
          setScreen('ended');
        }
      },
      onRoomKicked: (reason) => {
        setRoom(null);
        setWorldPlayers([]);
        setMatchResult(null);
        setPaused(false);
        setScreen('menu');
        setError(reason);
        engine.setMode('menu');
      },
      onWorldSnapshot: (world) => {
        engine.applyWorldSnapshot(world);
        latestWorldPlayersRef.current = world.players;

        const sec = Math.max(0, Math.floor(world.timeRemainingSeconds));
        if (sec !== lastTimeSecRef.current) {
          lastTimeSecRef.current = sec;
          setTimeRemaining(sec);
        }
        if (world.countdownSeconds !== lastCountdownRef.current) {
          lastCountdownRef.current = world.countdownSeconds;
          setCountdownSec(world.countdownSeconds);
        }
        if (scoreboardOpenRef.current) {
          setWorldPlayers(world.players);
        }
        const ms = world.modeState ?? null;
        const modeSig = ms
          ? `${ms.gameMode}|${ms.roundNumber}|${ms.roundWinsTarget}|${Math.ceil(ms.roundIntermissionMs / 100)}|${ms.lastRoundWinnerName ?? ''}|${ms.aliveCount}|${ms.safeZone ? `${Math.round(ms.safeZone.radius)}:${ms.safeZone.shrinking ? 1 : 0}` : ''}|${ms.vantageZone ? `${ms.vantageZone.label}:${ms.vantageZone.holderId ?? ''}:${ms.vantageZone.contested ? 1 : 0}:${ms.vantageZone.rotatesInSeconds}` : ''}`
          : '';
        if (modeSig !== lastModeSigRef.current) {
          lastModeSigRef.current = modeSig;
          setModeState(ms);
        }
      },
      onShot: (shot) => {
        engine.handleShotBroadcast(shot);
      },
      onHitConfirm: (hit) => {
        engine.handleHitConfirm(hit);
        triggerHitUi(hit);
      },
      onDamaged: (dmg) => {
        engine.handleDamageTaken(dmg);
        setDamageFlashKey(Date.now());
        if (dmg.hpRemaining <= 0) {
          setLastKiller({ name: dmg.attackerName, headshot: dmg.headshot });
        }
      },
      onKillFeed: (entry) => {
        const localEntry: KillFeedEntry = {
          ...entry,
          id: `${entry.id}_${Math.random().toString(36).slice(2, 6)}`,
          timestamp: Date.now(),
        };
        setKillFeed((prev) => [localEntry, ...prev].slice(0, 6));
        const timerId = window.setTimeout(() => {
          killFeedTimersRef.current.delete(timerId);
          setKillFeed((prev) => prev.filter((k) => k.id !== localEntry.id));
        }, 4000);
        killFeedTimersRef.current.add(timerId);
      },
      onMatchEnded: (payload) => {
        setMatchResult(payload);
        engine.setMatchPhase('ended');
        engine.setPaused(true);
        engine.exitPointerLock();
        setPaused(false);
        setScoreboardOpen(false);
        setScreen('ended');
        // Refresh SQLite career stats for signed-in operator
        const token = authTokenRef.current;
        if (token) {
          fetch('/api/auth/me', {
            headers: { Authorization: `Bearer ${token}` },
          })
            .then((r) => (r.ok ? r.json() : null))
            .then((data: { user?: AuthUser } | null) => {
              if (data?.user) setAuthUser(data.user);
            })
            .catch(() => {});
        }
      },
    });
    mpRef.current = mp;

    // Smoothly clear initial loader once first frame is ready
    const readyTimer = window.setTimeout(() => {
      setLoading({ active: false, percent: 100, label: 'Ready' });
    }, 220);

    return () => {
      window.clearTimeout(readyTimer);
      if (hitTimeoutRef.current) window.clearTimeout(hitTimeoutRef.current);
      if (noticeTimeoutRef.current) window.clearTimeout(noticeTimeoutRef.current);
      for (const tid of killFeedTimersRef.current) {
        window.clearTimeout(tid);
      }
      killFeedTimersRef.current.clear();
      mp.dispose();
      engine.dispose();
      mpRef.current = null;
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Track mobile orientation & suspend 3D rendering while held in portrait
  useEffect(() => {
    let settleTimer1: number | null = null;
    let settleTimer2: number | null = null;
    const syncOrientation = () => {
      const mobileNow = detectMobileDevice();
      const metrics = getViewportMetrics();
      setViewport((prev) => {
        if (
          prev.isMobile === mobileNow &&
          prev.width === metrics.width &&
          prev.height === metrics.height &&
          prev.isPortrait === metrics.isPortrait
        ) {
          return prev;
        }
        return { isMobile: mobileNow, ...metrics };
      });
      if (!metrics.isPortrait) {
        setRotateHint(null);
      }
    };
    const handleOrientationEvent = () => {
      syncOrientation();
      if (settleTimer1) window.clearTimeout(settleTimer1);
      if (settleTimer2) window.clearTimeout(settleTimer2);
      // Match Dungeon Zero's 120ms & 300ms settle checks for iOS Safari / Android browsers
      settleTimer1 = window.setTimeout(() => {
        syncOrientation();
        window.dispatchEvent(new Event('resize'));
      }, 120);
      settleTimer2 = window.setTimeout(() => {
        syncOrientation();
        window.dispatchEvent(new Event('resize'));
      }, 300);
    };

    // Sync once immediately after mount (handles iframe / WebView initial layout settle)
    syncOrientation();

    const portraitMql = window.matchMedia?.('(orientation: portrait)');
    window.addEventListener('resize', syncOrientation);
    window.addEventListener('orientationchange', handleOrientationEvent);
    window.screen?.orientation?.addEventListener?.('change', handleOrientationEvent);
    window.visualViewport?.addEventListener('resize', syncOrientation);
    portraitMql?.addEventListener?.('change', handleOrientationEvent);
    return () => {
      if (settleTimer1) window.clearTimeout(settleTimer1);
      if (settleTimer2) window.clearTimeout(settleTimer2);
      window.removeEventListener('resize', syncOrientation);
      window.removeEventListener('orientationchange', handleOrientationEvent);
      window.screen?.orientation?.removeEventListener?.('change', handleOrientationEvent);
      window.visualViewport?.removeEventListener('resize', syncOrientation);
      portraitMql?.removeEventListener?.('change', handleOrientationEvent);
    };
  }, []);

  useEffect(() => {
    engineRef.current?.setRenderSuspended(showRotateOverlay);
    if (!showRotateOverlay) {
      window.dispatchEvent(new Event('resize'));
    }
  }, [showRotateOverlay]);

  const handleRequestRotate = async () => {
    const locked = await requestMobileLandscape();
    if (!locked && getViewportMetrics().isPortrait) {
      setRotateHint('Turn your phone sideways (make sure Portrait Lock is off).');
    }
  };

  const handleSettingsChange = (next: UserSettings) => {
    setSettings(next);
    engineRef.current?.updateSettings(next);
  };

  const handleAuthSuccess = (user: AuthUser, token: string) => {
    soundRef.current?.playUiClick();
    setAuthUser(user);
    setAuthToken(token);
    setNickname(user.callsign);
    setAuthModalOpen(false);
    setError(null);
    mpRef.current?.setAuthToken(token);
  };

  const handleLogout = () => {
    soundRef.current?.playUiClick();
    const token = authTokenRef.current;
    setAuthUser(null);
    setAuthToken(null);
    mpRef.current?.setAuthToken(null);
    if (token) {
      fetch('/api/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
    }
  };

  const handleSaveCallsign = async (nextCallsign: string) => {
    const token = authTokenRef.current;
    if (!token) return;
    try {
      const res = await fetch('/api/auth/callsign', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ callsign: nextCallsign }),
      });
      const data = (await res.json().catch(() => ({}))) as { user?: AuthUser; error?: string };
      if (!res.ok || !data.user) {
        setError(data.error || 'Could not save callsign.');
        return;
      }
      soundRef.current?.playUiClick();
      setAuthUser(data.user);
      setNickname(data.user.callsign);
    } catch {
      setError('Could not save callsign right now.');
    }
  };

  const handleOpenHudEditor = () => {
    soundRef.current?.playUiClick();
    setSettingsOpen(false);
    setHudEditorOpen(true);
    if (isMobileDevice) {
      void requestMobileLandscape();
    }
  };

  const handleSaveMobileHudLayout = (next: MobileHudLayout) => {
    soundRef.current?.playUiClick();
    setMobileHudLayout(next);
    saveMobileHudLayout(next);
    if (isMobileDevice && !settings.showMobileControls) {
      const updated = { ...settings, showMobileControls: true };
      setSettings(updated);
      engineRef.current?.updateSettings(updated);
    }
    setHudEditorOpen(false);
  };

  const handlePreviewMapChange = (mapId: MapId) => {
    soundRef.current?.playUiClick();
    setPreviewMapId(mapId);
    engineRef.current?.loadMap(mapId);
  };

  const handleCreateRoom = async () => {
    soundRef.current?.playUiClick();
    setBusy(true);
    setError(null);
    const res = await mpRef.current?.createRoom(nickname, { mapId: previewMapId });
    setBusy(false);
    if (!res?.ok || !res.room) {
      setError(res?.error || 'Could not create room.');
      return;
    }
    setLocalPlayerId(res.playerId || mpRef.current?.id || '');
    setRoom(res.room);
    setScreen('lobby');
  };

  const handleJoinRoom = async (code: string) => {
    soundRef.current?.playUiClick();
    setBusy(true);
    setError(null);
    const res = await mpRef.current?.joinRoom(code, nickname);
    setBusy(false);
    if (!res?.ok || !res.room) {
      setError(res?.error || 'Could not join room.');
      return;
    }
    const myId = res.playerId || mpRef.current?.id || '';
    setLocalPlayerId(myId);
    setRoom(res.room);

    if (res.room.phase === 'playing' || res.room.phase === 'countdown') {
      if (isMobileDevice) {
        void requestMobileLandscape();
      }
      const me = res.room.players.find((p) => p.id === myId);
      engineRef.current?.setMode('multiplayer', {
        mapId: res.room.settings.mapId,
        localPlayerId: myId,
        localName: me?.name ?? nickname,
        localColor: me?.color ?? '#E5A024',
      });
      setScreen('playing');
    } else {
      engineRef.current?.setMode('menu', { mapId: res.room.settings.mapId });
      setScreen('lobby');
    }
  };

  const handleStartPractice = () => {
    soundRef.current?.playUiClick();
    if (isMobileDevice) {
      void requestMobileLandscape();
    }
    setError(null);
    setPaused(false);
    setKillFeed([]);
    engineRef.current?.setMode('practice', {
      mapId: previewMapId,
      localPlayerId: 'local',
      localName: nickname.trim() || 'Operator',
      localColor: '#E5A024',
    });
    setScreen('practice');
  };

  const handleLeaveRoom = () => {
    soundRef.current?.playUiClick();
    mpRef.current?.leaveRoom();
    setRoom(null);
    setWorldPlayers([]);
    setModeState(null);
    setMatchResult(null);
    setPaused(false);
    setScoreboardOpen(false);
    setError(null);
    setScreen('menu');
    engineRef.current?.setMode('menu', { mapId: previewMapId });
  };

  const handleToggleReady = (ready: boolean) => {
    soundRef.current?.playUiClick();
    if (ready && isMobileDevice) {
      void requestMobileLandscape();
    }
    mpRef.current?.setReady(ready);
  };

  const handleUpdateSettings = async (patch: Partial<RoomSettings>) => {
    soundRef.current?.playUiClick();
    if (patch.mapId) {
      setPreviewMapId(patch.mapId);
    }
    const res = await mpRef.current?.updateSettings(patch);
    if (res && !res.ok && res.error) setError(res.error);
  };

  const handleKickPlayer = async (targetId: string) => {
    soundRef.current?.playUiClick();
    const res = await mpRef.current?.kickPlayer(targetId);
    if (res && !res.ok && res.error) setError(res.error);
  };

  const handleStartMatch = async () => {
    soundRef.current?.playUiClick();
    if (isMobileDevice) {
      void requestMobileLandscape();
    }
    setError(null);
    const res = await mpRef.current?.startMatch();
    if (res && !res.ok && res.error) setError(res.error);
  };

  const handleReturnToLobby = async () => {
    soundRef.current?.playUiClick();
    const res = await mpRef.current?.returnToLobby();
    if (res && !res.ok && res.error) setError(res.error);
  };

  const handleResume = () => {
    soundRef.current?.playUiClick();
    setPaused(false);
    engineRef.current?.setPaused(false);
    engineRef.current?.requestPointerLock();
  };

  // Stable callbacks so React.memo HUD & MobileControls never re-render needlessly
  const handleRequestPointerLock = useCallback(() => engineRef.current?.requestPointerLock(), []);
  const handleMobileMove = useCallback((x: number, y: number, sprint: boolean) => engineRef.current?.setMobileMove(x, y, sprint), []);
  const handleMobileLookDelta = useCallback((dx: number, dy: number) => engineRef.current?.applyLookDelta(dx, dy), []);
  const handleMobileShoot = useCallback(() => engineRef.current?.triggerShoot(), []);
  const handleMobileAimToggle = useCallback(() => engineRef.current?.triggerAimToggle(), []);
  const handleMobileZoomCycle = useCallback(() => engineRef.current?.cycleZoomLevel(), []);
  const handleMobileReload = useCallback(() => engineRef.current?.triggerReload(), []);
  const handleMobileJump = useCallback(() => engineRef.current?.triggerMobileJump(), []);
  const handleMobileCrouchToggle = useCallback(() => engineRef.current?.triggerCrouchToggle(), []);
  const handleMobileLeanToggle = useCallback((dir: -1 | 1) => engineRef.current?.toggleMobileLean(dir), []);
  const handleSelectWeapon = useCallback((weapon: WeaponId) => engineRef.current?.equipWeapon(weapon), []);
  const handleCycleWeapon = useCallback(() => engineRef.current?.cycleWeapon(), []);
  const handleMobilePause = useCallback(() => {
    setPaused(true);
    engineRef.current?.setPaused(true);
  }, []);
  const handleMobileScoreboardToggle = useCallback(() => {
    setScoreboardOpen((s) => {
      if (!s) setWorldPlayers(latestWorldPlayersRef.current);
      return !s;
    });
  }, []);

  const isHost = room ? room.hostId === localPlayerId : false;

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#0A0D12]">
      {/* Isolated WebGL 3D Canvas Container (never torn down by React HUD updates) */}
      <div ref={canvasMountRef} className="fixed inset-0 w-full h-full" />

      {/* Loading Progress Overlay */}
      {loading.active && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#0A0D12] p-6">
          <div className="w-full max-w-sm space-y-3 text-center">
            <div className="font-display text-2xl font-bold tracking-[0.2em] text-white">
              SIGHTLINE
            </div>
            <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-[#E5A024] transition-all duration-200"
                style={{ width: `${loading.percent}%` }}
              />
            </div>
            <div className="text-xs text-slate-400 font-mono-tabular">
              {loading.label} · {loading.percent}%
            </div>
          </div>
        </div>
      )}

      {/* Main Menu Screen */}
      {screen === 'menu' && (
        <MainMenu
          nickname={nickname}
          onNicknameChange={setNickname}
          authUser={authUser}
          onOpenAuth={() => {
            soundRef.current?.playUiClick();
            setAuthModalOpen(true);
          }}
          onLogout={handleLogout}
          onSaveCallsign={handleSaveCallsign}
          initialJoinCode={initialJoinCode}
          connected={connected}
          previewMapId={previewMapId}
          onPreviewMapChange={handlePreviewMapChange}
          busy={busy}
          error={error}
          onClearError={() => setError(null)}
          onCreateRoom={handleCreateRoom}
          onJoinRoom={handleJoinRoom}
          onStartPractice={handleStartPractice}
          onOpenHowToPlay={() => {
            soundRef.current?.playUiClick();
            setHowToPlayOpen(true);
          }}
          onOpenSettings={() => {
            soundRef.current?.playUiClick();
            setSettingsOpen(true);
          }}
        />
      )}

      {/* Multiplayer Lobby Screen */}
      {screen === 'lobby' && room && (
        <LobbyScreen
          room={room}
          localPlayerId={localPlayerId}
          error={error}
          onClearError={() => setError(null)}
          onToggleReady={handleToggleReady}
          onUpdateSettings={handleUpdateSettings}
          onKickPlayer={handleKickPlayer}
          onStartMatch={handleStartMatch}
          onLeaveRoom={handleLeaveRoom}
        />
      )}

      {/* In-Game HUD (Multiplayer & Solo Practice Range) */}
      {(screen === 'playing' || screen === 'practice') && (
        <>
          <GameHud
            mode={screen === 'playing' ? 'multiplayer' : 'practice'}
            roomCode={room?.code}
            phase={room?.phase ?? 'playing'}
            countdownSeconds={countdownSec}
            timeRemainingSeconds={timeRemaining}
            hud={hud}
            modeState={screen === 'playing' ? modeState : null}
            players={worldPlayers}
            localPlayerId={localPlayerId}
            killFeed={killFeed}
            hitMarker={hitMarker}
            lastHitNotice={lastHitNotice}
            damageFlashKey={damageFlashKey}
            lastKillerName={lastKiller?.name ?? null}
            lastKillerHeadshot={lastKiller?.headshot ?? false}
            scoreboardOpen={scoreboardOpen}
            isMobileMode={settings.showMobileControls}
            pingMs={connected ? pingMs : null}
            onRequestPointerLock={handleRequestPointerLock}
            onSelectWeapon={handleSelectWeapon}
          />

          {settings.showMobileControls && !paused && !hudEditorOpen && (
            <MobileControls
              layout={mobileHudLayout}
              activeWeapon={hud.activeWeapon}
              ammo={hud.ammo}
              maxAmmo={hud.maxAmmo}
              reloading={hud.reloading}
              reloadProgress={hud.reloadProgress}
              aiming={hud.aiming}
              zoomLevel={hud.zoomLevel}
              crouching={hud.crouching}
              lean={hud.lean}
              onMove={handleMobileMove}
              onLookDelta={handleMobileLookDelta}
              onShoot={handleMobileShoot}
              onAimToggle={handleMobileAimToggle}
              onZoomCycle={handleMobileZoomCycle}
              onReload={handleMobileReload}
              onJump={handleMobileJump}
              onCrouchToggle={handleMobileCrouchToggle}
              onLeanToggle={handleMobileLeanToggle}
              onSelectWeapon={handleSelectWeapon}
              onCycleWeapon={handleCycleWeapon}
              onPause={handleMobilePause}
              onScoreboardToggle={handleMobileScoreboardToggle}
            />
          )}

          {paused && !settingsOpen && !howToPlayOpen && !hudEditorOpen && (
            <PauseModal
              mode={screen === 'playing' ? 'multiplayer' : 'practice'}
              roomCode={room?.code}
              showMobileControls={settings.showMobileControls}
              onResume={handleResume}
              onOpenSettings={() => setSettingsOpen(true)}
              onCustomizeMobileHud={handleOpenHudEditor}
              onOpenHowToPlay={() => setHowToPlayOpen(true)}
              onLeave={handleLeaveRoom}
            />
          )}
        </>
      )}

      {/* Match Ending / Victory Screen */}
      {screen === 'ended' && matchResult && (
        <VictoryScreen
          result={matchResult}
          localPlayerId={localPlayerId}
          isHost={isHost}
          onPlayAgain={handleStartMatch}
          onReturnToLobby={handleReturnToLobby}
          onLeaveRoom={handleLeaveRoom}
        />
      )}

      {/* Global Settings, Mobile HUD Editor & How to Play Modals */}
      {settingsOpen && (
        <SettingsModal
          settings={settings}
          onChange={handleSettingsChange}
          onCustomizeMobileHud={handleOpenHudEditor}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {hudEditorOpen && (
        <MobileHudEditor
          layout={mobileHudLayout}
          onSave={handleSaveMobileHudLayout}
          onClose={() => setHudEditorOpen(false)}
        />
      )}

      {howToPlayOpen && <HowToPlayModal onClose={() => setHowToPlayOpen(false)} />}

      {authModalOpen && (
        <AuthModal
          defaultCallsign={nickname}
          onAuthSuccess={handleAuthSuccess}
          onClose={() => setAuthModalOpen(false)}
        />
      )}

      {/* Mandatory Mobile Rotate-to-Landscape Overlay (Dungeon Zero style) */}
      {showRotateOverlay && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Rotate device to landscape"
          className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#07090F]/96 px-8 text-center select-none touch-game-surface"
        >
          <div className="mb-7 flex items-center justify-center">
            <svg
              width="88"
              height="88"
              viewBox="0 0 88 88"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              className="animate-rotate-hint"
              aria-hidden="true"
            >
              <rect
                x="24"
                y="10"
                width="40"
                height="68"
                rx="7"
                stroke="#E5A024"
                strokeWidth="2.5"
                fill="#0D1322"
              />
              <line
                x1="37"
                y1="17"
                x2="51"
                y2="17"
                stroke="#64748B"
                strokeWidth="2"
                strokeLinecap="round"
              />
              <circle cx="44" cy="69" r="2.8" fill="#E5A024" />
              <path
                d="M36 39 L44 31 L52 39 M44 31 L44 52"
                stroke="#E2E8F0"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
          <div className="text-xs font-mono-tabular tracking-widest text-[#E5A024] uppercase mb-2">
            Landscape Required
          </div>
          <h2 className="font-display text-2xl font-bold tracking-wide text-slate-100">
            Rotate Your Device
          </h2>
          <p className="mt-2.5 max-w-xs text-sm text-slate-400 leading-relaxed">
            SIGHTLINE is designed for horizontal gameplay. Turn your screen sideways for full touch controls.
          </p>
          <button
            type="button"
            onClick={() => void handleRequestRotate()}
            className="mt-7 inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-[#E5A024] hover:bg-[#F2AF32] active:bg-[#D4911C] text-slate-950 font-display font-bold text-xs tracking-wider cursor-pointer"
          >
            <RotateCw className="w-4 h-4" />
            <span>Lock Landscape</span>
          </button>
          {rotateHint && (
            <p className="mt-3 max-w-xs text-[11px] text-amber-300/90 leading-snug">
              {rotateHint}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
