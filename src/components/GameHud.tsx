import React, { memo, useMemo } from 'react';
import { Crosshair, Shield } from 'lucide-react';
import type { HudTelemetry } from '../game/SniperGameEngine.ts';
import {
  GAME_MODES,
  type HitConfirmEvent,
  type KillFeedEntry,
  type ModeWorldState,
  type PlayerNetState,
  type RoomPhase,
} from '../shared/types.ts';

interface GameHudProps {
  mode: 'multiplayer' | 'practice';
  roomCode?: string;
  phase: RoomPhase;
  countdownSeconds: number;
  timeRemainingSeconds: number;
  hud: HudTelemetry;
  modeState: ModeWorldState | null;
  players: PlayerNetState[];
  localPlayerId: string;
  killFeed: KillFeedEntry[];
  hitMarker: { headshot: boolean; eliminated: boolean; key: number } | null;
  lastHitNotice: HitConfirmEvent | null;
  damageFlashKey: number;
  lastKillerName: string | null;
  lastKillerHeadshot: boolean;
  scoreboardOpen: boolean;
  isMobileMode: boolean;
  onRequestPointerLock: () => void;
}

function formatTimer(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export const GameHud: React.FC<GameHudProps> = memo(({
  mode,
  roomCode,
  phase,
  countdownSeconds,
  timeRemainingSeconds,
  hud,
  modeState,
  players,
  localPlayerId,
  killFeed,
  hitMarker,
  lastHitNotice,
  damageFlashKey,
  lastKillerName,
  lastKillerHeadshot,
  scoreboardOpen,
  isMobileMode,
  onRequestPointerLock,
}) => {
  const zoomLabel = hud.zoomLevel === 1 ? '2X' : hud.zoomLevel === 2 ? '4X' : hud.zoomLevel === 3 ? '8X' : '1X';
  const spreadPx = Math.round(10 + hud.crosshairSpread * 18);
  const activeMode = modeState?.gameMode ?? 'ffa';
  const modeInfo = GAME_MODES[activeMode];
  const usesCustomScore = activeMode === 'elimination' || activeMode === 'king_of_vantage';

  const sortedPlayers = useMemo(() => {
    if (!scoreboardOpen || mode !== 'multiplayer') return [];
    return [...players].sort((a, b) => {
      const scoreA = a.score ?? a.kills;
      const scoreB = b.score ?? b.kills;
      if (scoreB !== scoreA) return scoreB - scoreA;
      if (b.kills !== a.kills) return b.kills - a.kills;
      return a.deaths - b.deaths;
    });
  }, [scoreboardOpen, mode, players]);

  return (
    <div className="fixed inset-0 z-10 pointer-events-none select-none overflow-hidden">
      {/* 1. Sniper Scope Overlay (Full-Screen Tactical Mil-Dot Optic) */}
      {hud.aiming && hud.alive && (
        <div className="fixed inset-0 pointer-events-none">
          <svg
            viewBox="0 0 1000 1000"
            preserveAspectRatio="xMidYMid slice"
            className="w-full h-full"
            aria-hidden="true"
          >
            <defs>
              <mask id="scope-lens-mask">
                <rect width="1000" height="1000" fill="white" />
                <circle cx="500" cy="500" r="355" fill="black" />
              </mask>
              <radialGradient id="scope-edge-vignette" cx="50%" cy="50%" r="50%">
                <stop offset="78%" stopColor="rgba(0,0,0,0)" />
                <stop offset="96%" stopColor="rgba(0,0,0,0.62)" />
                <stop offset="100%" stopColor="rgba(0,0,0,0.95)" />
              </radialGradient>
            </defs>

            {/* Dark outer ocular housing */}
            <rect width="1000" height="1000" fill="#05070B" mask="url(#scope-lens-mask)" />
            {/* Inner lens edge vignette */}
            <circle cx="500" cy="500" r="355" fill="url(#scope-edge-vignette)" />
            {/* Machined scope ring */}
            <circle cx="500" cy="500" r="355" fill="none" stroke="#1E293B" strokeWidth="6" />
            <circle cx="500" cy="500" r="348" fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="1" />

            {/* Heavy outer reticle posts */}
            <line x1="145" y1="500" x2="365" y2="500" stroke="#0B0F17" strokeWidth="4.5" />
            <line x1="635" y1="500" x2="855" y2="500" stroke="#0B0F17" strokeWidth="4.5" />
            <line x1="500" y1="635" x2="500" y2="855" stroke="#0B0F17" strokeWidth="4.5" />
            <line x1="500" y1="145" x2="500" y2="365" stroke="#0B0F17" strokeWidth="3" />

            {/* Fine central mil-dot crosshairs */}
            <line x1="365" y1="500" x2="635" y2="500" stroke="#0F172A" strokeWidth="1.2" />
            <line x1="500" y1="365" x2="500" y2="635" stroke="#0F172A" strokeWidth="1.2" />

            {/* Precision mil-dot windage & bullet-drop ticks */}
            {[-100, -75, -50, -25, 25, 50, 75, 100].map((offset) => (
              <g key={`x_${offset}`}>
                <line
                  x1={500 + offset}
                  y1="494"
                  x2={500 + offset}
                  y2="506"
                  stroke="#0F172A"
                  strokeWidth="1.4"
                />
                <line
                  x1="494"
                  y1={500 + offset}
                  x2="506"
                  y2={500 + offset}
                  stroke="#0F172A"
                  strokeWidth="1.4"
                />
              </g>
            ))}

            {/* Illuminated central amber/red ballistic dot */}
            <circle cx="500" cy="500" r="2.6" fill="#EF4444" />
          </svg>

          {/* Digital Scope Telemetry Inside Ocular Edge */}
          <div className="fixed left-1/2 top-1/2 -translate-x-1/2 translate-y-[120px] sm:translate-y-[165px] flex items-center gap-6 font-mono-tabular text-xs tracking-wider text-amber-300/90">
            <span>ZOOM {zoomLabel}</span>
            <span>RNG {hud.rangeMeters !== null ? `${hud.rangeMeters}m` : '---'}</span>
            <span>{hud.boltCooldownProgress >= 0.99 ? 'CHAMBERED' : 'CYCLING'}</span>
          </div>
        </div>
      )}

      {/* 2. Dynamic Hip-Fire Crosshair */}
      {!hud.aiming && hud.alive && (
        <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
          <div className="relative w-0 h-0">
            <span className="absolute -left-[1.5px] -top-[1.5px] w-[3px] h-[3px] rounded-full bg-white/90" />
            <span
              className="absolute left-1/2 -translate-x-1/2 w-[1.5px] h-2.5 bg-white/85"
              style={{ bottom: `${spreadPx}px` }}
            />
            <span
              className="absolute left-1/2 -translate-x-1/2 w-[1.5px] h-2.5 bg-white/85"
              style={{ top: `${spreadPx}px` }}
            />
            <span
              className="absolute top-1/2 -translate-y-1/2 h-[1.5px] w-2.5 bg-white/85"
              style={{ right: `${spreadPx}px` }}
            />
            <span
              className="absolute top-1/2 -translate-y-1/2 h-[1.5px] w-2.5 bg-white/85"
              style={{ left: `${spreadPx}px` }}
            />
          </div>
        </div>
      )}

      {/* 3. Crisp Hit Marker Flash */}
      {hitMarker && (
        <div
          key={hitMarker.key}
          className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"
        >
          <svg width="36" height="36" viewBox="0 0 36 36" fill="none">
            <line
              x1="7"
              y1="7"
              x2="14"
              y2="14"
              stroke={hitMarker.headshot ? '#EF4444' : '#F8FAFC'}
              strokeWidth={hitMarker.headshot ? '2.8' : '2.2'}
              strokeLinecap="round"
            />
            <line
              x1="29"
              y1="7"
              x2="22"
              y2="14"
              stroke={hitMarker.headshot ? '#EF4444' : '#F8FAFC'}
              strokeWidth={hitMarker.headshot ? '2.8' : '2.2'}
              strokeLinecap="round"
            />
            <line
              x1="7"
              y1="29"
              x2="14"
              y2="22"
              stroke={hitMarker.headshot ? '#EF4444' : '#F8FAFC'}
              strokeWidth={hitMarker.headshot ? '2.8' : '2.2'}
              strokeLinecap="round"
            />
            <line
              x1="29"
              y1="29"
              x2="22"
              y2="22"
              stroke={hitMarker.headshot ? '#EF4444' : '#F8FAFC'}
              strokeWidth={hitMarker.headshot ? '2.8' : '2.2'}
              strokeLinecap="round"
            />
          </svg>
        </div>
      )}

      {/* Elimination / Hit Confirmation Toast */}
      {lastHitNotice && (
        <div className="fixed left-1/2 top-[60%] -translate-x-1/2 text-center">
          <div
            className={`font-display text-sm font-bold tracking-wider ${
              lastHitNotice.headshot ? 'text-red-400' : 'text-[#E5A024]'
            }`}
          >
            {lastHitNotice.eliminated
              ? lastHitNotice.headshot
                ? `HEADSHOT ELIMINATION · ${lastHitNotice.targetName}`
                : `ELIMINATED · ${lastHitNotice.targetName}`
              : lastHitNotice.headshot
                ? `HEADSHOT -${lastHitNotice.damage}`
                : `HIT -${lastHitNotice.damage}`}
          </div>
          <div className="font-mono-tabular text-[11px] text-slate-300">
            {lastHitNotice.distanceMeters}m
          </div>
        </div>
      )}

      {/* Directional Damage Vignette */}
      {damageFlashKey > 0 && (
        <div
          key={damageFlashKey}
          className="fixed inset-0 pointer-events-none transition-opacity duration-200"
          style={{
            boxShadow: 'inset 0 0 90px rgba(239, 68, 68, 0.55)',
          }}
        />
      )}

      {/* 4. Top-Center Match Timer & Mode Score Cluster */}
      <div className="fixed top-4 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5">
        <div className="flex items-center gap-4 px-5 py-2 rounded-lg bg-[#0A0E15]/88 border border-white/10">
          {mode === 'multiplayer' ? (
            <>
              <div className="text-right">
                <div className="text-[10px] text-slate-400 uppercase tracking-wider">
                  {modeInfo.scoreLabel}
                </div>
                <div className="font-mono-tabular text-base font-bold text-[#E5A024] leading-tight">
                  {usesCustomScore ? hud.score : hud.kills}
                </div>
              </div>
              <div className="h-7 w-px bg-white/10" />
              <div className="text-center min-w-[82px]">
                <div className="font-mono-tabular text-xl font-bold text-slate-50 leading-none">
                  {formatTimer(timeRemainingSeconds)}
                </div>
                <div className="text-[10px] text-slate-400 font-mono-tabular mt-0.5">
                  {modeInfo.shortName} · {roomCode}
                </div>
              </div>
              <div className="h-7 w-px bg-white/10" />
              <div className="text-left">
                <div className="text-[10px] text-slate-400 uppercase tracking-wider">
                  {usesCustomScore ? 'Kills' : 'Deaths'}
                </div>
                <div className="font-mono-tabular text-base font-bold text-slate-200 leading-tight">
                  {usesCustomScore ? hud.kills : hud.deaths}
                </div>
              </div>
            </>
          ) : (
            <div className="flex items-center gap-4 text-xs">
              <span className="font-display font-semibold text-[#E5A024] tracking-wider">
                SOLO FIRING RANGE
              </span>
              <span className="text-slate-500">·</span>
              <span className="font-mono-tabular text-slate-200">
                Hits {hud.practiceHits}
              </span>
              <span className="text-slate-500">·</span>
              <span className="font-mono-tabular text-red-400">
                Headshots {hud.practiceHeadshots}
              </span>
            </div>
          )}
        </div>

        {/* Mode Objective Status Strip */}
        {mode === 'multiplayer' && phase === 'playing' && modeState && activeMode === 'elimination' && (
          <div className="px-3.5 py-1 rounded-md bg-[#0A0E15]/88 border border-white/10 flex items-center gap-3 text-[11px] font-mono-tabular">
            <span className="text-[#E5A024] font-semibold">
              RD {modeState.roundNumber} (First to {modeState.roundWinsTarget})
            </span>
            <span className="text-slate-500">·</span>
            <span className="text-slate-200">{modeState.aliveCount} Alive</span>
            {modeState.safeZone && (
              <>
                <span className="text-slate-500">·</span>
                <span className={modeState.safeZone.shrinking ? 'text-red-400 font-semibold' : 'text-slate-300'}>
                  Zone {Math.round(modeState.safeZone.radius)}m{modeState.safeZone.shrinking ? ' ↓' : ''}
                </span>
              </>
            )}
          </div>
        )}

        {mode === 'multiplayer' && phase === 'playing' && modeState?.vantageZone && activeMode === 'king_of_vantage' && (
          <div className="px-3.5 py-1 rounded-md bg-[#0A0E15]/88 border border-white/10 flex items-center gap-2.5 text-[11px] font-mono-tabular">
            <span className="text-[#E5A024] font-semibold">{modeState.vantageZone.label}</span>
            {hud.vantageDistanceMeters !== null && (
              <span className="text-slate-400">{hud.vantageDistanceMeters}m</span>
            )}
            <span className="text-slate-600">·</span>
            {modeState.vantageZone.contested ? (
              <span className="text-amber-300 font-semibold">CONTESTED</span>
            ) : modeState.vantageZone.holderId === localPlayerId ? (
              <span className="text-emerald-400 font-semibold">HOLDING (+1/s · 2x KILL)</span>
            ) : modeState.vantageZone.holderName ? (
              <span className="text-red-400 font-semibold">HELD: {modeState.vantageZone.holderName}</span>
            ) : (
              <span className="text-slate-300">UNCLAIMED</span>
            )}
            <span className="text-slate-600">·</span>
            <span className="text-slate-400">{modeState.vantageZone.rotatesInSeconds}s</span>
          </div>
        )}

        {mode === 'multiplayer' && phase === 'playing' && activeMode === 'one_in_chamber' && (
          <div className="px-3.5 py-1 rounded-md bg-[#0A0E15]/88 border border-[#E5A024]/30 text-[11px] font-mono-tabular text-[#E5A024]">
            {hud.ammo > 0 ? '1-SHOT LETHAL · KILL REFUNDS ROUND' : 'RECOVERING CHAMBER ROUND...'}
          </div>
        )}

        {mode === 'multiplayer' && hud.outsideSafeZone && (
          <div className="px-4 py-1.5 rounded-md bg-red-950/92 border border-red-400/70 text-xs font-display font-bold tracking-wider text-red-200">
            OUTSIDE SAFE ZONE — MOVE INWARD (-8 HP/s)
          </div>
        )}
      </div>

      {/* 5. Top-Right Kill Feed */}
      {killFeed.length > 0 && (
        <div className="fixed top-4 right-4 flex flex-col items-end gap-1.5 max-w-xs">
          {killFeed.slice(0, 5).map((entry) => (
            <div
              key={entry.id}
              className="px-3 py-1.5 rounded-md bg-[#0A0E15]/88 border border-white/10 text-xs flex items-center gap-2"
            >
              <span
                className={
                  entry.killerId === localPlayerId ? 'text-[#E5A024] font-semibold' : 'text-slate-100 font-medium'
                }
              >
                {entry.killerName}
              </span>
              <span className={entry.headshot ? 'text-red-400 flex items-center gap-0.5' : 'text-slate-400'}>
                <Crosshair className="w-3.5 h-3.5" />
                {entry.headshot && <span className="text-[10px] font-bold">HS</span>}
              </span>
              <span
                className={
                  entry.victimId === localPlayerId ? 'text-red-300 font-semibold' : 'text-slate-300'
                }
              >
                {entry.victimName}
              </span>
              <span className="font-mono-tabular text-[10px] text-slate-500">
                {entry.distanceMeters}m
              </span>
            </div>
          ))}
        </div>
      )}

      {/* 6. Bottom-Left Health Cluster (shifted up slightly on mobile to clear joystick) */}
      <div
        className={`fixed left-5 ${
          isMobileMode ? 'top-16' : 'bottom-5'
        } w-52 px-4 py-3 rounded-lg bg-[#0A0E15]/88 border border-white/10`}
      >
        <div className="flex items-baseline justify-between mb-1.5">
          <span className="text-xs text-slate-400 font-medium">Health</span>
          <div className="flex items-center gap-1.5">
            {hud.spawnProtected && (
              <span className="inline-flex items-center gap-1 text-[10px] text-sky-400 font-medium">
                <Shield className="w-3 h-3" />
                Shield
              </span>
            )}
            <span
              className={`font-mono-tabular text-xl font-bold leading-none ${
                hud.hp > 50 ? 'text-slate-50' : hud.hp > 25 ? 'text-[#E5A024]' : 'text-red-400'
              }`}
            >
              {hud.hp}
            </span>
          </div>
        </div>
        <div className="h-2 w-full rounded-sm bg-slate-800 overflow-hidden">
          <div
            className={`h-full transition-all duration-150 ${
              hud.hp > 50 ? 'bg-emerald-500' : hud.hp > 25 ? 'bg-[#E5A024]' : 'bg-red-500'
            }`}
            style={{ width: `${Math.max(0, Math.min(100, hud.hp))}%` }}
          />
        </div>
        <div className="mt-2 flex items-center justify-between text-[11px] font-mono-tabular text-slate-400">
          <span className={hud.crouching ? 'text-[#E5A024] font-semibold' : 'text-slate-400'}>
            {hud.crouching ? 'CROUCH (C)' : 'STAND (C)'}
          </span>
          <span className={hud.lean !== 0 ? 'text-sky-300 font-semibold' : 'text-slate-500'}>
            {hud.lean < 0 ? 'LEAN L (Q)' : hud.lean > 0 ? 'LEAN R (E)' : 'Q/E LEAN'}
          </span>
        </div>
      </div>

      {/* 7. Bottom-Right Sniper Ammo & Reload Cluster */}
      <div
        className={`fixed right-5 ${
          isMobileMode ? 'top-16' : 'bottom-5'
        } w-56 px-4 py-3 rounded-lg bg-[#0A0E15]/88 border border-white/10`}
      >
        <div className="flex items-baseline justify-between">
          <div>
            <div className="font-display text-xs font-semibold tracking-wider text-slate-200">
              M98 TACTICAL
            </div>
            <div className="text-[11px] text-slate-400 font-mono-tabular">
              Optic {zoomLabel} · {hud.reloading ? 'Reloading' : hud.boltCooldownProgress < 0.99 ? 'Cycling Bolt' : 'Ready'}
            </div>
          </div>
          <div className="font-mono-tabular text-2xl font-bold text-slate-50 leading-none">
            {hud.ammo}
            <span className="text-sm text-slate-500">/{hud.maxAmmo}</span>
          </div>
        </div>

        {/* 5 Brass Round Pips */}
        <div className="mt-2.5 flex items-center gap-1.5">
          {Array.from({ length: hud.maxAmmo }).map((_, i) => (
            <div
              key={i}
              className={`h-2 flex-1 rounded-xs transition-colors ${
                i < hud.ammo ? 'bg-[#E5A024]' : 'bg-slate-800'
              }`}
            />
          ))}
        </div>

        {/* Reload Progress Indicator */}
        {hud.reloading && (
          <div className="mt-2">
            <div className="h-1.5 w-full rounded-sm bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-sky-400 transition-all duration-75"
                style={{ width: `${Math.round(hud.reloadProgress * 100)}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* 8. Pre-Match 3-2-1 Countdown Banner */}
      {mode === 'multiplayer' && phase === 'countdown' && (
        <div className="fixed inset-0 flex items-center justify-center">
          <div className="px-10 py-6 rounded-xl bg-[#0A0E15]/92 border border-[#E5A024]/50 text-center">
            <div className="text-xs font-display tracking-[0.25em] text-[#E5A024]">
              MATCH STARTING
            </div>
            <div className="font-mono-tabular text-6xl font-bold text-white mt-1">
              {Math.max(1, countdownSeconds)}
            </div>
          </div>
        </div>
      )}

      {/* 8b. Elimination Round Complete Intermission Banner */}
      {mode === 'multiplayer' && phase === 'playing' && modeState && modeState.roundIntermissionMs > 0 && (
        <div className="fixed inset-0 flex items-center justify-center">
          <div className="px-9 py-6 rounded-xl bg-[#0A0E15]/94 border border-[#E5A024]/55 text-center max-w-sm">
            <div className="text-xs font-display tracking-[0.22em] text-[#E5A024]">
              ROUND {modeState.roundNumber} COMPLETE
            </div>
            <div className="font-display text-2xl font-bold text-white mt-1">
              {modeState.lastRoundWinnerName === 'Draw Round'
                ? 'Draw Round'
                : `${modeState.lastRoundWinnerName} Survives`}
            </div>
            <div className="mt-2 font-mono-tabular text-xs text-slate-400">
              Next round in {(modeState.roundIntermissionMs / 1000).toFixed(1)}s
            </div>
          </div>
        </div>
      )}

      {/* 9. Eliminated / Respawn Countdown Overlay */}
      {mode === 'multiplayer' &&
        !hud.alive &&
        phase === 'playing' &&
        !(modeState && modeState.roundIntermissionMs > 0) && (
          <div className="fixed inset-0 flex items-center justify-center">
            <div className="px-8 py-6 rounded-xl bg-[#0A0E15]/92 border border-red-500/40 text-center max-w-sm">
              <div className="font-display text-sm font-bold tracking-[0.2em] text-red-400">
                ELIMINATED
              </div>
              {lastKillerName && (
                <p className="mt-1.5 text-sm text-slate-200">
                  Taken out by <span className="font-semibold text-white">{lastKillerName}</span>
                  {lastKillerHeadshot ? ' (Headshot)' : ''}
                </p>
              )}
              <div className="mt-3 font-mono-tabular text-xs text-slate-400">
                {activeMode === 'elimination' ? (
                  <span>Waiting for next round ({modeState?.aliveCount ?? 0} remaining)</span>
                ) : (
                  <>
                    Respawning in{' '}
                    <span className="text-white font-semibold text-base">
                      {(Math.max(0, hud.respawnRemainingMs) / 1000).toFixed(1)}s
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>
        )}

      {/* 10. Desktop Pointer-Lock Prompt */}
      {!isMobileMode && !hud.pointerLocked && hud.alive && phase !== 'ended' && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 pointer-events-auto">
          <button
            type="button"
            onClick={onRequestPointerLock}
            className="px-5 py-2.5 rounded-lg bg-[#0D121B]/95 hover:bg-[#172030] border border-[#E5A024]/60 text-xs font-medium text-slate-100 shadow-lg cursor-pointer transition-colors"
          >
            Click arena to aim and shoot · Hold Tab for Scoreboard · Esc for Pause
          </button>
        </div>
      )}

      {/* 11. Live Scoreboard Overlay (Hold TAB or tap mobile Scores) */}
      {scoreboardOpen && mode === 'multiplayer' && (
        <div className="fixed inset-0 flex items-center justify-center p-4">
          <div className="w-full max-w-2xl rounded-xl bg-[#0B0F17]/95 border border-white/12 shadow-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between">
              <div className="font-display text-sm font-bold tracking-wider text-slate-100">
                LIVE SCOREBOARD · {modeInfo.name.toUpperCase()}
              </div>
              <div className="font-mono-tabular text-xs text-slate-400">
                Room {roomCode} · {formatTimer(timeRemainingSeconds)} remaining
              </div>
            </div>
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/8 text-slate-400">
                  <th className="py-2.5 px-4 font-medium">#</th>
                  <th className="py-2.5 px-4 font-medium">Operator</th>
                  {usesCustomScore && (
                    <th className="py-2.5 px-4 font-medium text-right">{modeInfo.scoreLabel}</th>
                  )}
                  <th className="py-2.5 px-4 font-medium text-right">Kills</th>
                  <th className="py-2.5 px-4 font-medium text-right">Deaths</th>
                  <th className="py-2.5 px-4 font-medium text-right">Headshots</th>
                  <th className="py-2.5 px-4 font-medium text-right">K/D</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/6 font-mono-tabular">
                {sortedPlayers.map((p, idx) => {
                  const kd = p.deaths > 0 ? (p.kills / p.deaths).toFixed(2) : p.kills.toFixed(2);
                  const isMe = p.id === localPlayerId;
                  return (
                    <tr key={p.id} className={isMe ? 'bg-[#E5A024]/12' : ''}>
                      <td className="py-2.5 px-4 text-slate-400">{idx + 1}</td>
                      <td className="py-2.5 px-4 font-sans font-medium text-slate-100 flex items-center gap-2">
                        <span className="w-2 h-2 rounded-xs shrink-0" style={{ backgroundColor: p.color }} />
                        <span>{p.name}</span>
                        {!p.alive && <span className="text-[10px] text-red-400">Eliminated</span>}
                      </td>
                      {usesCustomScore && (
                        <td className="py-2.5 px-4 text-right font-bold text-[#E5A024]">{p.score ?? 0}</td>
                      )}
                      <td
                        className={`py-2.5 px-4 text-right ${
                          usesCustomScore ? 'text-slate-200' : 'font-bold text-[#E5A024]'
                        }`}
                      >
                        {p.kills}
                      </td>
                      <td className="py-2.5 px-4 text-right text-slate-300">{p.deaths}</td>
                      <td className="py-2.5 px-4 text-right text-slate-300">{p.headshots}</td>
                      <td className="py-2.5 px-4 text-right text-slate-200">{kd}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
});
