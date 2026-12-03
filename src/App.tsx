import { useCallback, useEffect, useRef, useState } from 'react';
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
  type HitConfirmEvent,
  type KillFeedEntry,
  type MapId,
  type MatchEndPayload,
  type ModeWorldState,
  type PlayerNetState,
  type RoomSettings,
  type RoomSnapshot,
  type UserSettings,
} from './shared/types.ts';

type ScreenState = 'menu' | 'lobby' | 'playing' | 'practice' | 'ended';

const INITIAL_HUD: HudTelemetry = {
  hp: SNIPER_CONFIG.maxHealth,
  alive: true,
  respawnRemainingMs: 0,
  spawnProtected: false,
  ammo: SNIPER_CONFIG.magazineSize,
  maxAmmo: SNIPER_CONFIG.magazineSize,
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
};

function detectTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return 'ontouchstart' in window || navigator.maxTouchPoints > 0;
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

  const [loading, setLoading] = useState<{ active: boolean; percent: number; label: string }>({
    active: true,
    percent: 15,
    label: 'Initializing 3D sniper arena...',
  });

  const [screen, setScreen] = useState<ScreenState>('menu');
  const screenRef = useRef<ScreenState>('menu');
  screenRef.current = screen;

  const [nickname, setNickname] = useState<string>(() => generateDefaultNickname());
  const [initialJoinCode] = useState<string>(() => getInitialJoinCode());
  const [previewMapId, setPreviewMapId] = useState<MapId>('outpost_ridge');
  const [settings, setSettings] = useState<UserSettings>(() => ({
    ...DEFAULT_USER_SETTINGS,
    showMobileControls: detectTouchDevice(),
  }));

  const [connected, setConnected] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [room, setRoom] = useState<RoomSnapshot | null>(null);
  const [localPlayerId, setLocalPlayerId] = useState<string>('');
  const localPlayerIdRef = useRef<string>('');
  localPlayerIdRef.current = localPlayerId;

  const [worldPlayers, setWorldPlayers] = useState<PlayerNetState[]>([]);
  const [modeState, setModeState] = useState<ModeWorldState | null>(null);
  const [timeRemaining, setTimeRemaining] = useState<number>(300);
  const [countdownSec, setCountdownSec] = useState<number>(0);
  const [hud, setHud] = useState<HudTelemetry>(INITIAL_HUD);
  const [killFeed, setKillFeed] = useState<KillFeedEntry[]>([]);
  const [hitMarker, setHitMarker] = useState<{ headshot: boolean; eliminated: boolean; key: number } | null>(null);
  const [lastHitNotice, setLastHitNotice] = useState<HitConfirmEvent | null>(null);
  const [damageFlashKey, setDamageFlashKey] = useState<number>(0);
  const [lastKiller, setLastKiller] = useState<{ name: string; headshot: boolean } | null>(null);
  const [matchResult, setMatchResult] = useState<MatchEndPayload | null>(null);

  const [paused, setPaused] = useState(false);
  const [scoreboardOpen, setScoreboardOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [howToPlayOpen, setHowToPlayOpen] = useState(false);
  const [mobileHudLayout, setMobileHudLayout] = useState<MobileHudLayout>(() => loadMobileHudLayout());
  const [hudEditorOpen, setHudEditorOpen] = useState(false);

  const hitTimeoutRef = useRef<number | null>(null);
  const noticeTimeoutRef = useRef<number | null>(null);

  const triggerHitUi = useCallback((hit: HitConfirmEvent) => {
    const key = Date.now() + Math.random();
    setHitMarker({ headshot: hit.headshot, eliminated: hit.eliminated, key });
    setLastHitNotice(hit);

    if (hitTimeoutRef.current) window.clearTimeout(hitTimeoutRef.current);
    hitTimeoutRef.current = window.setTimeout(() => setHitMarker(null), 240);

    if (noticeTimeoutRef.current) window.clearTimeout(noticeTimeoutRef.current);
    noticeTimeoutRef.current = window.setTimeout(() => setLastHitNotice(null), 1650);
  }, []);

  // Initialize SoundEngine, Three.js SniperGameEngine, and Socket.IO MultiplayerClient once
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const sound = new SoundEngine();
    sound.setSettings(settings.masterVolume, settings.muted);
    soundRef.current = sound;

    const engine = new SniperGameEngine(mount, sound, settings, {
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
          setScoreboardOpen(open);
        }
      },
      onPracticeHit: (hit) => triggerHitUi(hit),
      onLoadProgress: (percent, label) => {
        setLoading({ active: percent < 100, percent, label });
      },
    });
    engineRef.current = engine;

    const mp = new MultiplayerClient({
      onConnectionChange: (isConn) => {
        setConnected(isConn);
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
            });
            setScreen('playing');
          }
        } else if (updatedRoom.phase === 'ended') {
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
        setTimeRemaining(world.timeRemainingSeconds);
        setCountdownSec(world.countdownSeconds);
        setWorldPlayers(world.players);
        setModeState(world.modeState ?? null);
        engine.applyWorldSnapshot(world);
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
        setKillFeed((prev) => [entry, ...prev].slice(0, 6));
      },
      onMatchEnded: (payload) => {
        setMatchResult(payload);
        engine.setPaused(true);
        engine.exitPointerLock();
        setPaused(false);
        setScoreboardOpen(false);
        setScreen('ended');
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
      mp.dispose();
      engine.dispose();
      mpRef.current = null;
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Automatically expire old kill feed entries every 2s
  useEffect(() => {
    const id = window.setInterval(() => {
      const cutoff = Date.now() - 6500;
      setKillFeed((prev) => prev.filter((k) => k.timestamp > cutoff));
    }, 2000);
    return () => window.clearInterval(id);
  }, []);

  const handleSettingsChange = (next: UserSettings) => {
    setSettings(next);
    engineRef.current?.updateSettings(next);
  };

  const handleOpenHudEditor = () => {
    soundRef.current?.playUiClick();
    setSettingsOpen(false);
    setHudEditorOpen(true);
  };

  const handleSaveMobileHudLayout = (next: MobileHudLayout) => {
    soundRef.current?.playUiClick();
    setMobileHudLayout(next);
    saveMobileHudLayout(next);
    if (!settings.showMobileControls) {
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
            onRequestPointerLock={() => engineRef.current?.requestPointerLock()}
          />

          {settings.showMobileControls && !paused && !hudEditorOpen && (
            <MobileControls
              layout={mobileHudLayout}
              aiming={hud.aiming}
              zoomLevel={hud.zoomLevel}
              crouching={hud.crouching}
              lean={hud.lean}
              onMove={(x, y, sprint) => engineRef.current?.setMobileMove(x, y, sprint)}
              onLookDelta={(dx, dy) => engineRef.current?.applyLookDelta(dx, dy)}
              onShoot={() => engineRef.current?.triggerShoot()}
              onAimToggle={() => engineRef.current?.triggerAimToggle()}
              onZoomCycle={() => engineRef.current?.cycleZoomLevel()}
              onReload={() => engineRef.current?.triggerReload()}
              onJump={() => engineRef.current?.triggerMobileJump()}
              onCrouchToggle={() => engineRef.current?.triggerCrouchToggle()}
              onLeanToggle={(dir) => engineRef.current?.toggleMobileLean(dir)}
              onPause={() => {
                setPaused(true);
                engineRef.current?.setPaused(true);
              }}
              onScoreboardToggle={() => setScoreboardOpen((s) => !s)}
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
    </div>
  );
}
