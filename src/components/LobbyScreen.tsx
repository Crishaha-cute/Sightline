import React, { useState } from 'react';
import { Check, Copy, Crown, Link2, LogOut, Play, Settings2, UserMinus } from 'lucide-react';
import { MAP_LIST } from '../shared/maps.ts';
import {
  GAME_MODES,
  GAME_MODE_LIST,
  ROOM_LIMITS,
  type GameMode,
  type MapId,
  type RoomSettings,
  type RoomSnapshot,
} from '../shared/types.ts';

interface LobbyScreenProps {
  room: RoomSnapshot;
  localPlayerId: string;
  error: string | null;
  onClearError: () => void;
  onToggleReady: (ready: boolean) => void;
  onUpdateSettings: (patch: Partial<RoomSettings>) => void;
  onKickPlayer: (targetId: string) => void;
  onStartMatch: () => void;
  onLeaveRoom: () => void;
}

const DURATIONS = [
  { label: '3 min', value: 180 },
  { label: '5 min', value: 300 },
  { label: '7 min', value: 420 },
  { label: '10 min', value: 600 },
];

const BODY_DAMAGES = [45, 55, 65, 75];
const HEAD_DAMAGES = [100, 120, 150];
const RESPAWN_DELAYS = [2, 3, 5];

function getScoreLimitsForMode(mode: GameMode): { label: string; value: number }[] {
  switch (mode) {
    case 'elimination':
      return [
        { label: '3 Rounds', value: 3 },
        { label: '5 Rounds', value: 5 },
        { label: '7 Rounds', value: 7 },
      ];
    case 'king_of_vantage':
      return [
        { label: '50 Pts', value: 50 },
        { label: '75 Pts', value: 75 },
        { label: '120 Pts', value: 120 },
      ];
    case 'one_in_chamber':
      return [
        { label: '8 Kills', value: 8 },
        { label: '12 Kills', value: 12 },
        { label: '20 Kills', value: 20 },
      ];
    default:
      return [
        { label: 'Timer Only', value: 0 },
        { label: '15 Kills', value: 15 },
        { label: '25 Kills', value: 25 },
      ];
  }
}

export const LobbyScreen: React.FC<LobbyScreenProps> = ({
  room,
  localPlayerId,
  error,
  onClearError,
  onToggleReady,
  onUpdateSettings,
  onKickPlayer,
  onStartMatch,
  onLeaveRoom,
}) => {
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const isHost = room.hostId === localPlayerId;
  const me = room.players.find((p) => p.id === localPlayerId);
  const allGuestsReady = room.players.every((p) => p.isHost || p.ready);
  const enoughPlayers = room.players.length >= ROOM_LIMITS.minPlayers;
  const canStart = isHost && enoughPlayers && allGuestsReady;

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(room.code);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // Clipboard fallback ignored cleanly
    }
  };

  const copyInviteLink = async () => {
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('room', room.code);
      await navigator.clipboard.writeText(url.toString());
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center p-4 sm:p-6 overflow-y-auto">
      <div
        className="fixed inset-0 -z-10"
        style={{ background: 'rgba(8, 11, 16, 0.84)' }}
      />

      <div className="w-full max-w-5xl rounded-xl bg-[#0D121B]/95 border border-white/10 shadow-2xl overflow-hidden my-auto">
        {/* Top Lobby Header Bar */}
        <div className="px-6 py-5 border-b border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="text-xs text-slate-400">
              Private Sniper Lobby · {room.players.length} / {ROOM_LIMITS.maxPlayers} Operators
            </div>
            <div className="mt-1 flex items-center gap-3 flex-wrap">
              <span className="font-mono-tabular text-2xl sm:text-3xl font-bold tracking-[0.22em] text-[#E5A024]">
                {room.code}
              </span>
              <button
                type="button"
                onClick={copyCode}
                className="h-9 px-3.5 rounded-lg bg-[#182130] hover:bg-[#222F44] border border-white/10 text-xs font-medium text-slate-100 flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedCode ? 'Copied Code' : 'Copy Code'}</span>
              </button>
              <button
                type="button"
                onClick={copyInviteLink}
                className="h-9 px-3.5 rounded-lg bg-transparent hover:bg-white/5 border border-white/10 text-xs font-medium text-slate-300 hover:text-white flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Link2 className="w-3.5 h-3.5" />}
                <span>{copiedLink ? 'Link Copied' : 'Copy Invite Link'}</span>
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={onLeaveRoom}
            className="h-10 px-4 rounded-lg bg-transparent hover:bg-red-950/60 border border-white/10 hover:border-red-500/40 text-xs font-medium text-slate-300 hover:text-red-200 flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Leave Room</span>
          </button>
        </div>

        {error && (
          <div className="mx-6 mt-4 rounded-lg bg-red-950/80 border border-red-500/40 px-4 py-2.5 text-xs text-red-200 flex items-center justify-between gap-4">
            <span>{error}</span>
            <button
              type="button"
              onClick={onClearError}
              className="text-red-300 hover:text-white text-xs cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Two-Column Lobby Body: Players Roster (Left) + Match Settings (Right) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-white/10">
          {/* Player Roster */}
          <div className="lg:col-span-6 p-6 flex flex-col justify-between gap-5">
            <div>
              <div className="flex items-center justify-between mb-3.5">
                <h2 className="font-display text-base font-semibold tracking-wide text-slate-100">
                  Joined Players
                </h2>
                <span className="text-xs text-slate-400">
                  Min {ROOM_LIMITS.minPlayers} · Max {ROOM_LIMITS.maxPlayers}
                </span>
              </div>

              <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
                {room.players.map((p) => {
                  const isMe = p.id === localPlayerId;
                  return (
                    <div
                      key={p.id}
                      className="px-3.5 py-2.5 rounded-lg bg-[#141B26] border border-white/8 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className="w-2.5 h-7 rounded-sm shrink-0"
                          style={{ backgroundColor: p.color }}
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-sm font-medium text-slate-100 truncate">
                            <span className="truncate">{p.name}</span>
                            {isMe && <span className="text-xs text-slate-400">(You)</span>}
                            {p.isHost && (
                              <span
                                title="Room Host"
                                className="inline-flex items-center gap-1 text-xs font-medium text-[#E5A024] shrink-0"
                              >
                                <Crown className="w-3.5 h-3.5" />
                                Host
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-400 font-mono-tabular">
                            {p.pingMs > 0 ? `${p.pingMs} ms` : 'Connected'}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <span
                          className={`text-xs font-semibold ${
                            p.isHost || p.ready ? 'text-emerald-400' : 'text-slate-400'
                          }`}
                        >
                          {p.isHost ? 'Host Ready' : p.ready ? 'Ready' : 'Not Ready'}
                        </span>

                        {isHost && !isMe && (
                          <button
                            type="button"
                            onClick={() => onKickPlayer(p.id)}
                            title={`Remove ${p.name}`}
                            className="p-1.5 rounded-md text-slate-400 hover:text-red-400 hover:bg-red-950/50 transition-colors cursor-pointer"
                          >
                            <UserMinus className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}

                {/* Open slot hint */}
                {room.players.length < ROOM_LIMITS.minPlayers && (
                  <div className="px-4 py-4 rounded-lg border border-dashed border-white/12 text-center text-xs text-slate-400">
                    Share room code <span className="font-mono-tabular text-slate-200 font-semibold">{room.code}</span> with a friend so they can join.
                  </div>
                )}
              </div>
            </div>

            {/* Primary Lobby Footer Action */}
            <div className="pt-4 border-t border-white/8 space-y-2.5">
              {isHost ? (
                <>
                  <button
                    type="button"
                    disabled={!canStart}
                    onClick={onStartMatch}
                    className="w-full h-12 px-5 rounded-lg bg-[#E5A024] hover:bg-[#F2AF32] text-slate-950 font-display font-bold text-base tracking-wider flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>Start Match</span>
                  </button>
                  {!enoughPlayers && (
                    <p className="text-xs text-slate-400 text-center">
                      Waiting for at least 1 more player to join ({room.players.length}/{ROOM_LIMITS.minPlayers}).
                    </p>
                  )}
                  {enoughPlayers && !allGuestsReady && (
                    <p className="text-xs text-amber-300/90 text-center">
                      Waiting for all players to mark Ready.
                    </p>
                  )}
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => onToggleReady(!(me?.ready ?? false))}
                  className={`w-full h-12 px-5 rounded-lg font-display font-bold text-base tracking-wider transition-colors cursor-pointer ${
                    me?.ready
                      ? 'bg-[#182130] hover:bg-[#222F44] border border-emerald-500/40 text-emerald-300'
                      : 'bg-[#E5A024] hover:bg-[#F2AF32] text-slate-950'
                  }`}
                >
                  {me?.ready ? 'Ready — Click to Cancel' : 'Ready Up'}
                </button>
              )}
            </div>
          </div>

          {/* Match Settings Panel */}
          <div className="lg:col-span-6 p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-semibold tracking-wide text-slate-100 flex items-center gap-2">
                <Settings2 className="w-4 h-4 text-[#E5A024]" />
                <span>Match Settings</span>
              </h2>
              <span className="text-xs text-slate-400">
                {isHost ? 'Host Configurable' : 'Controlled by Host'}
              </span>
            </div>

            {/* Sniper Game Mode Selection */}
            <div>
              <div className="text-xs font-medium text-slate-300 mb-2">Sniper Game Mode</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {GAME_MODE_LIST.map((gm) => {
                  const selected = room.settings.gameMode === gm.id;
                  return (
                    <button
                      key={gm.id}
                      type="button"
                      disabled={!isHost}
                      onClick={() =>
                        onUpdateSettings({
                          gameMode: gm.id,
                          scoreLimit: gm.defaultScoreLimit,
                          durationSeconds: gm.defaultDurationSeconds,
                        })
                      }
                      className={`p-2.5 rounded-lg border text-left transition-colors ${
                        selected
                          ? 'bg-[#1C2636] border-[#E5A024] text-white'
                          : 'bg-[#131924] border-white/10 text-slate-300 hover:border-white/25'
                      } ${isHost ? 'cursor-pointer' : 'cursor-default opacity-90'}`}
                    >
                      <div className="font-display text-xs font-bold tracking-wide">{gm.name}</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">{gm.tagline}</div>
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-slate-400 mt-2 leading-relaxed">
                {GAME_MODES[room.settings.gameMode]?.description}
              </p>
            </div>

            {/* Arena Selection */}
            <div>
              <div className="text-xs font-medium text-slate-300 mb-2">Arena Map</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {MAP_LIST.map((m) => {
                  const selected = room.settings.mapId === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      disabled={!isHost}
                      onClick={() => onUpdateSettings({ mapId: m.id as MapId })}
                      className={`p-3 rounded-lg border text-left transition-colors ${
                        selected
                          ? 'bg-[#1C2636] border-[#E5A024] text-white'
                          : 'bg-[#131924] border-white/10 text-slate-300 hover:border-white/25'
                      } ${isHost ? 'cursor-pointer' : 'cursor-default opacity-90'}`}
                    >
                      <div className="font-display text-sm font-semibold">{m.name}</div>
                      <div className="text-xs text-slate-400 mt-0.5">{m.subtitle}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Match Duration */}
            <div>
              <div className="text-xs font-medium text-slate-300 mb-2">Match Duration</div>
              <div className="grid grid-cols-4 gap-2">
                {DURATIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={!isHost}
                    onClick={() => onUpdateSettings({ durationSeconds: opt.value })}
                    className={`h-9 rounded-md text-xs font-mono-tabular font-medium border transition-colors ${
                      room.settings.durationSeconds === opt.value
                        ? 'bg-[#E5A024] border-[#E5A024] text-slate-950 font-semibold'
                        : 'bg-[#131924] border-white/10 text-slate-300 hover:border-white/25'
                    } ${isHost ? 'cursor-pointer' : 'cursor-default'}`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Body & Headshot Damage */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <div className="text-xs font-medium text-slate-300 mb-2">Body Shot Damage</div>
                <div className="grid grid-cols-4 gap-1.5">
                  {BODY_DAMAGES.map((dmg) => (
                    <button
                      key={dmg}
                      type="button"
                      disabled={!isHost}
                      onClick={() => onUpdateSettings({ bodyDamage: dmg })}
                      className={`h-9 rounded-md text-xs font-mono-tabular border transition-colors ${
                        room.settings.bodyDamage === dmg
                          ? 'bg-[#E5A024] border-[#E5A024] text-slate-950 font-semibold'
                          : 'bg-[#131924] border-white/10 text-slate-300'
                      } ${isHost ? 'cursor-pointer' : 'cursor-default'}`}
                    >
                      {dmg}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-xs font-medium text-slate-300 mb-2">Headshot Damage</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {HEAD_DAMAGES.map((dmg) => (
                    <button
                      key={dmg}
                      type="button"
                      disabled={!isHost}
                      onClick={() => onUpdateSettings({ headshotDamage: dmg })}
                      className={`h-9 rounded-md text-xs font-mono-tabular border transition-colors ${
                        room.settings.headshotDamage === dmg
                          ? 'bg-[#E5A024] border-[#E5A024] text-slate-950 font-semibold'
                          : 'bg-[#131924] border-white/10 text-slate-300'
                      } ${isHost ? 'cursor-pointer' : 'cursor-default'}`}
                    >
                      {dmg}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Respawn Delay & Score Limit */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <div className="text-xs font-medium text-slate-300 mb-2">Respawn Delay</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {RESPAWN_DELAYS.map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      disabled={!isHost}
                      onClick={() => onUpdateSettings({ respawnDelaySeconds: sec })}
                      className={`h-9 rounded-md text-xs font-mono-tabular border transition-colors ${
                        room.settings.respawnDelaySeconds === sec
                          ? 'bg-[#E5A024] border-[#E5A024] text-slate-950 font-semibold'
                          : 'bg-[#131924] border-white/10 text-slate-300'
                      } ${isHost ? 'cursor-pointer' : 'cursor-default'}`}
                    >
                      {sec}s
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-xs font-medium text-slate-300 mb-2">
                  {room.settings.gameMode === 'elimination'
                    ? 'Round Win Target'
                    : room.settings.gameMode === 'king_of_vantage'
                      ? 'Vantage Score Target'
                      : 'Elimination Target'}
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {getScoreLimitsForMode(room.settings.gameMode).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      disabled={!isHost}
                      onClick={() => onUpdateSettings({ scoreLimit: opt.value })}
                      className={`h-9 rounded-md text-xs font-medium border transition-colors whitespace-nowrap ${
                        room.settings.scoreLimit === opt.value
                          ? 'bg-[#E5A024] border-[#E5A024] text-slate-950 font-semibold'
                          : 'bg-[#131924] border-white/10 text-slate-300'
                      } ${isHost ? 'cursor-pointer' : 'cursor-default'}`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Mid-Match Join Toggle */}
            <div className="pt-2 border-t border-white/8 flex items-center justify-between gap-4">
              <div>
                <div className="text-xs font-medium text-slate-200">Allow Join In Progress</div>
                <div className="text-xs text-slate-400">
                  Permit players with the code to join after the match starts
                </div>
              </div>
              <button
                type="button"
                disabled={!isHost}
                onClick={() => onUpdateSettings({ allowMidMatchJoin: !room.settings.allowMidMatchJoin })}
                className={`h-8 px-3.5 rounded-md text-xs font-medium border transition-colors whitespace-nowrap ${
                  room.settings.allowMidMatchJoin
                    ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                    : 'bg-[#131924] border-white/12 text-slate-400'
                } ${isHost ? 'cursor-pointer' : 'cursor-default'}`}
              >
                {room.settings.allowMidMatchJoin ? 'Enabled' : 'Disabled'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
