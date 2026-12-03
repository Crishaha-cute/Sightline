import React, { memo, useMemo } from 'react';
import { Crosshair, Shield } from 'lucide-react';
import type { HudTelemetry } from '../game/SniperGameEngine.ts';
import {
  GAME_MODES,
  KNIFE_CONFIG,
  type HitConfirmEvent,
  type KillFeedEntry,
  type ModeWorldState,
  type PlayerNetState,
  type RoomPhase,
  type WeaponId,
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
  pingMs?: number | null;
  onRequestPointerLock: () => void;
  onSelectWeapon?: (weapon: WeaponId) => void;
}

const KnifeIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <path d="M19.5 4.5L9.5 14.5L7 12L15.5 3.5C17 2 19.5 3 19.5 4.5Z" fill="currentColor" fillOpacity="0.22" />
    <path d="M9.5 14.5L6.5 17.5" />
    <path d="M7.5 11.5L11.5 15.5" />
    <path d="M6.5 17.5L4.5 19.5" />
  </svg>
);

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
  pingMs,
  onRequestPointerLock,
  onSelectWeapon,
}) => {
  const isKnife = hud.activeWeapon === 'knife';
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
      {/* 1. Sniper Scope Overlay (GPU-Composited Ocular Housing + Crisp Mil-Dot Reticle) */}
      {hud.aiming && !isKnife && hud.alive && (
        <div className="fixed inset-0 pointer-events-none">
          {/* Fast GPU radial ocular vignette + black outer housing (avoids expensive SVG <mask> compositing) */}
          <div
            className="fixed inset-0"
            style={{
              background:
                'radial-gradient(circle at 50% 50%, rgba(0,0,0,0) 0%, rgba(0,0,0,0) 31vmin, rgba(5,7,11,0.58) 38vmin, #05070B 41.5vmin, #05070B 100%)',
            }}
          />
          <svg
            viewBox="0 0 1000 1000"
            preserveAspectRatio="xMidYMid meet"
            className="fixed inset-0 w-full h-full"
            aria-hidden="true"
          >
            {/* Machined scope ring */}
            <circle cx="500" cy="500" r="415" fill="none" stroke="#1E293B" strokeWidth="7" />
            <circle cx="500" cy="500" r="406" fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="1.2" />

            {/* Heavy outer reticle posts */}
            <line x1="85" y1="500" x2="365" y2="500" stroke="#0B0F17" strokeWidth="4.5" />
            <line x1="635" y1="500" x2="915" y2="500" stroke="#0B0F17" strokeWidth="4.5" />
            <line x1="500" y1="635" x2="500" y2="915" stroke="#0B0F17" strokeWidth="4.5" />
            <line x1="500" y1="85" x2="500" y2="365" stroke="#0B0F17" strokeWidth="3" />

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

            {/* Illuminated central ballistic dot */}
            <circle cx="500" cy="500" r="2.6" fill="#EF4444" />
          </svg>

          {/* Digital Scope Telemetry Inside Ocular Edge (compact on mobile so it clears weapon switcher) */}
          <div
            className={`fixed left-1/2 top-1/2 -translate-x-1/2 ${
              isMobileMode ? 'translate-y-[74px] gap-4 text-[10px]' : 'translate-y-[165px] gap-6 text-xs'
            } flex items-center font-mono-tabular tracking-wider text-amber-300/90`}
          >
            <span>ZOOM {zoomLabel}</span>
            <span>RNG {hud.rangeMeters !== null ? `${hud.rangeMeters}m` : '---'}</span>
            <span>{hud.boltCooldownProgress >= 0.99 ? 'CHAMBERED' : 'CYCLING'}</span>
          </div>
        </div>
      )}

      {/* 2. Dynamic Hip-Fire Crosshair (Sniper) OR Close-Quarters Blade Reticle (Knife) */}
      {(!hud.aiming || isKnife) && hud.alive && (
        <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
          {isKnife ? (
            <div className="relative w-7 h-7 flex items-center justify-center">
              <span className="w-1.5 h-1.5 rounded-full bg-[#E5A024]" />
              <span className="absolute left-0 top-1/2 -translate-y-1/2 w-2 h-2 border-l-2 border-b-2 border-amber-300/85 rotate-45" />
              <span className="absolute right-0 top-1/2 -translate-y-1/2 w-2 h-2 border-r-2 border-t-2 border-amber-300/85 rotate-45" />
            </div>
          ) : (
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
          )}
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
        <div
          className={`fixed left-1/2 -translate-x-1/2 text-center ${
            isMobileMode ? 'top-[56%]' : 'top-[60%]'
          }`}
        >
          <div
            className={`font-display font-bold tracking-wider ${
              isMobileMode ? 'text-xs' : 'text-sm'
            } ${lastHitNotice.headshot ? 'text-red-400' : 'text-[#E5A024]'}`}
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

      {/* Outside Safe Zone Persistent Crimson Storm Vignette */}
      {mode === 'multiplayer' && hud.outsideSafeZone && hud.alive && (
        <div
          className="fixed inset-0 pointer-events-none animate-pulse"
          style={{
            boxShadow: 'inset 0 0 110px rgba(244, 63, 94, 0.58)',
            border: '3px solid rgba(251, 113, 133, 0.55)',
          }}
        />
      )}

      {/* 4. Top-Center Match Timer & Mode Score Cluster (Compact on Mobile Landscape) */}
      <div
        className={`fixed left-1/2 -translate-x-1/2 flex flex-col items-center ${
          isMobileMode ? 'top-2 gap-1' : 'top-4 gap-1.5'
        }`}
      >
        <div
          className={`flex items-center rounded-lg bg-[#0A0E15]/88 border border-white/10 ${
            isMobileMode ? 'gap-2.5 px-3 py-1' : 'gap-4 px-5 py-2'
          }`}
        >
          {mode === 'multiplayer' ? (
            <>
              <div className="text-right">
                <div className="text-[9px] text-slate-400 uppercase tracking-wider leading-none">
                  {modeInfo.scoreLabel}
                </div>
                <div
                  className={`font-mono-tabular font-bold text-[#E5A024] leading-tight ${
                    isMobileMode ? 'text-sm' : 'text-base'
                  }`}
                >
                  {usesCustomScore ? hud.score : hud.kills}
                </div>
              </div>
              <div className={`${isMobileMode ? 'h-5' : 'h-7'} w-px bg-white/10`} />
              <div className={`text-center ${isMobileMode ? 'min-w-[68px]' : 'min-w-[82px]'}`}>
                <div
                  className={`font-mono-tabular font-bold text-slate-50 leading-none ${
                    isMobileMode ? 'text-base' : 'text-xl'
                  }`}
                >
                  {formatTimer(timeRemainingSeconds)}
                </div>
                <div className="text-[9px] text-slate-400 font-mono-tabular mt-0.5 leading-none">
                  {modeInfo.shortName} · {roomCode}
                </div>
              </div>
              <div className={`${isMobileMode ? 'h-5' : 'h-7'} w-px bg-white/10`} />
              <div className="text-left">
                <div className="text-[9px] text-slate-400 uppercase tracking-wider leading-none">
                  {usesCustomScore ? 'Kills' : 'Deaths'}
                </div>
                <div
                  className={`font-mono-tabular font-bold text-slate-200 leading-tight ${
                    isMobileMode ? 'text-sm' : 'text-base'
                  }`}
                >
                  {usesCustomScore ? hud.kills : hud.deaths}
                </div>
              </div>
            </>
          ) : (
            <div className={`flex items-center ${isMobileMode ? 'gap-2 text-[11px]' : 'gap-4 text-xs'}`}>
              <span className="font-display font-semibold text-[#E5A024] tracking-wider">
                {isMobileMode ? 'RANGE' : 'SOLO FIRING RANGE'}
              </span>
              <span className="text-slate-500">·</span>
              <span className="font-mono-tabular text-slate-200">
                Hits {hud.practiceHits}
              </span>
              <span className="text-slate-500">·</span>
              <span className="font-mono-tabular text-red-400">
                HS {hud.practiceHeadshots}
              </span>
            </div>
          )}
        </div>

        {/* Mode Objective Status Strip */}
        {mode === 'multiplayer' && phase === 'playing' && modeState && activeMode === 'elimination' && (
          <div
            className={`rounded-md bg-[#0A0E15]/88 border border-white/10 flex items-center font-mono-tabular ${
              isMobileMode ? 'px-2.5 py-0.5 gap-2 text-[10px]' : 'px-3.5 py-1 gap-3 text-[11px]'
            }`}
          >
            <span className="text-[#E5A024] font-semibold">
              RD {modeState.roundNumber} (FT{modeState.roundWinsTarget})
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
          <div
            className={`rounded-md bg-[#0A0E15]/88 border border-white/10 flex items-center font-mono-tabular ${
              isMobileMode ? 'px-2.5 py-0.5 gap-1.5 text-[10px]' : 'px-3.5 py-1 gap-2.5 text-[11px]'
            }`}
          >
            <span className="text-[#E5A024] font-semibold">{modeState.vantageZone.label}</span>
            {hud.vantageDistanceMeters !== null && (
              <span className="text-slate-400">{hud.vantageDistanceMeters}m</span>
            )}
            <span className="text-slate-600">·</span>
            {modeState.vantageZone.contested ? (
              <span className="text-amber-300 font-semibold">CONTESTED</span>
            ) : modeState.vantageZone.holderId === localPlayerId ? (
              <span className="text-emerald-400 font-semibold">
                {isMobileMode ? 'HOLDING' : 'HOLDING (+1/s · 2x KILL)'}
              </span>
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
          <div
            className={`rounded-md bg-[#0A0E15]/88 border border-[#E5A024]/30 font-mono-tabular text-[#E5A024] ${
              isMobileMode ? 'px-2.5 py-0.5 text-[10px]' : 'px-3.5 py-1 text-[11px]'
            }`}
          >
            {hud.ammo > 0 ? '1-SHOT LETHAL · KILL REFUNDS ROUND' : 'USE KNIFE OR WAIT FOR ROUND...'}
          </div>
        )}

        {mode === 'multiplayer' && hud.outsideSafeZone && (
          <div className="px-3 py-1 rounded-md bg-red-950/92 border border-red-400/70 text-[11px] font-display font-bold tracking-wider text-red-200">
            OUTSIDE SAFE ZONE — MOVE INWARD (-8 HP/s)
          </div>
        )}
      </div>

      {/* 5. Top-Right Compact FPS / Ping & Kill Feed Stack */}
      <div
        className={`fixed flex flex-col items-end ${
          isMobileMode ? 'top-2 right-2.5 gap-1 max-w-[195px]' : 'top-3.5 right-4 gap-1.5 max-w-xs'
        }`}
      >
        {/* Small FPS & Ping Readout */}
        <div
          className={`rounded-md bg-[#0A0E15]/82 border border-white/10 font-mono-tabular flex items-center leading-none ${
            isMobileMode ? 'px-2 py-1 text-[10px] gap-1.5' : 'px-2.5 py-1 text-[11px] gap-2'
          }`}
        >
          <span
            className={
              hud.fps >= 50
                ? 'text-emerald-400 font-semibold'
                : hud.fps >= 30
                  ? 'text-[#E5A024] font-semibold'
                  : 'text-red-400 font-semibold'
            }
          >
            {hud.fps} <span className="text-slate-400 font-normal">FPS</span>
          </span>
          {pingMs !== null && pingMs !== undefined && (
            <>
              <span className="text-slate-600">·</span>
              <span
                className={
                  pingMs <= 0
                    ? 'text-slate-300 font-semibold'
                    : pingMs <= 80
                      ? 'text-emerald-400 font-semibold'
                      : pingMs <= 150
                        ? 'text-[#E5A024] font-semibold'
                        : 'text-red-400 font-semibold'
                }
              >
                {pingMs > 0 ? pingMs : '--'}
                <span className="text-slate-400 font-normal">ms</span>
              </span>
            </>
          )}
        </div>

        {/* Kill Feed (Compact 2-row on Mobile so it stays well clear of Zoom button) */}
        {killFeed.slice(0, isMobileMode ? 2 : 5).map((entry) => (
          <div
            key={entry.id}
            className={`rounded-md bg-[#0A0E15]/88 border border-white/10 flex items-center ${
              isMobileMode ? 'px-2 py-0.5 text-[10px] gap-1.5' : 'px-3 py-1.5 text-xs gap-2'
            }`}
          >
            <span
              className={`truncate max-w-[72px] ${
                entry.killerId === localPlayerId ? 'text-[#E5A024] font-semibold' : 'text-slate-100 font-medium'
              }`}
            >
              {entry.killerName}
            </span>
            <span
              className={
                entry.headshot
                  ? 'text-red-400 flex items-center gap-0.5 shrink-0'
                  : entry.weapon === 'knife'
                    ? 'text-[#E5A024] flex items-center shrink-0'
                    : 'text-slate-400 flex items-center shrink-0'
              }
            >
              {entry.weapon === 'knife' ? (
                <KnifeIcon className={isMobileMode ? 'w-3 h-3' : 'w-3.5 h-3.5'} />
              ) : (
                <Crosshair className={isMobileMode ? 'w-3 h-3' : 'w-3.5 h-3.5'} />
              )}
              {entry.headshot && <span className="text-[9px] font-bold">HS</span>}
            </span>
            <span
              className={`truncate max-w-[72px] ${
                entry.victimId === localPlayerId ? 'text-red-300 font-semibold' : 'text-slate-300'
              }`}
            >
              {entry.victimName}
            </span>
            {!isMobileMode && (
              <span className="font-mono-tabular text-[10px] text-slate-500">
                {entry.distanceMeters}m
              </span>
            )}
          </div>
        ))}
      </div>

      {/* 6. Health Cluster: Compact Bottom-Center Strip on Mobile (clears Joystick & Weapon Tab); Bottom-Left on Desktop */}
      {isMobileMode ? (
        <div className="fixed bottom-2 left-1/2 -translate-x-1/2 w-44 px-3 py-1.5 rounded-lg bg-[#0A0E15]/88 border border-white/12">
          <div className="flex items-center justify-between gap-2 mb-1">
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] text-slate-400 font-medium uppercase tracking-wider">HP</span>
              {hud.spawnProtected && <Shield className="w-3 h-3 text-sky-400" />}
              {hud.crouching && (
                <span className="text-[9px] font-mono-tabular font-bold text-[#E5A024]">CRCH</span>
              )}
              {hud.lean !== 0 && (
                <span className="text-[9px] font-mono-tabular font-bold text-sky-300">
                  {hud.lean < 0 ? 'L' : 'R'}
                </span>
              )}
            </div>
            <span
              className={`font-mono-tabular text-sm font-bold leading-none ${
                hud.hp > 50 ? 'text-slate-50' : hud.hp > 25 ? 'text-[#E5A024]' : 'text-red-400'
              }`}
            >
              {hud.hp}
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
            <div
              className={`h-full transition-all duration-150 ${
                hud.hp > 50 ? 'bg-emerald-500' : hud.hp > 25 ? 'bg-[#E5A024]' : 'bg-red-500'
              }`}
              style={{ width: `${Math.max(0, Math.min(100, hud.hp))}%` }}
            />
          </div>
        </div>
      ) : (
        <div className="fixed left-5 bottom-5 w-52 px-4 py-3 rounded-lg bg-[#0A0E15]/88 border border-white/10">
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
      )}

      {/* 7. Bottom-Right Desktop Weapon Loadout & Ammo Cluster (Hidden on Mobile — handled by Swipeable Weapon Tab) */}
      {!isMobileMode && (
        <div className="fixed right-5 bottom-5 w-60 rounded-lg bg-[#0A0E15]/88 border border-white/10 overflow-hidden">
          {/* 2-Slot Weapon Bar ([1] Sniper | [2] Knife) */}
          <div className="grid grid-cols-2 border-b border-white/10 text-[11px] font-mono-tabular">
            <button
              type="button"
              onClick={() => onSelectWeapon?.('sniper')}
              className={`px-2.5 py-1.5 flex items-center justify-center gap-1.5 transition-colors pointer-events-auto cursor-pointer ${
                !isKnife
                  ? 'bg-[#E5A024]/20 text-white border-b-2 border-[#E5A024] font-semibold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <span className={!isKnife ? 'text-[#E5A024] font-bold' : 'text-slate-500'}>[1]</span>
              <Crosshair className="w-3 h-3" />
              <span>M98</span>
            </button>
            <button
              type="button"
              onClick={() => onSelectWeapon?.('knife')}
              className={`px-2.5 py-1.5 flex items-center justify-center gap-1.5 border-l border-white/10 transition-colors pointer-events-auto cursor-pointer ${
                isKnife
                  ? 'bg-[#E5A024]/20 text-white border-b-2 border-[#E5A024] font-semibold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <span className={isKnife ? 'text-[#E5A024] font-bold' : 'text-slate-500'}>[2]</span>
              <KnifeIcon className="w-3.5 h-3.5" />
              <span>KNIFE</span>
            </button>
          </div>

          <div className="px-4 py-3">
            {isKnife ? (
              <>
                <div className="flex items-baseline justify-between">
                  <div>
                    <div className="font-display text-xs font-semibold tracking-wider text-slate-100">
                      {KNIFE_CONFIG.weaponName.toUpperCase()}
                    </div>
                    <div className="text-[11px] text-emerald-400 font-mono-tabular">
                      +18% Sprint · Close Quarters
                    </div>
                  </div>
                  <KnifeIcon className="w-5 h-5 text-[#E5A024]" />
                </div>
                <div className="mt-2.5 flex items-center justify-between text-[10px] font-mono-tabular text-slate-400">
                  <span>BODY {KNIFE_CONFIG.damage} · HEAD {KNIFE_CONFIG.headDamage}</span>
                  <span className="text-[#E5A024]">READY</span>
                </div>
              </>
            ) : (
              <>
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
              </>
            )}
          </div>
        </div>
      )}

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
            Click arena to aim · 1 Sniper / 2 Knife · Tab Scoreboard · Esc Pause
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
