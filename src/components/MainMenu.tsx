import React, { useState } from 'react';
import {
  Check,
  Crosshair,
  HelpCircle,
  LogIn,
  LogOut,
  Play,
  Plus,
  Settings,
  ShieldCheck,
  Target,
  User,
  Users,
} from 'lucide-react';
import { MAP_LIST } from '../shared/maps.ts';
import type { AuthUser, MapId } from '../shared/types.ts';

interface MainMenuProps {
  nickname: string;
  onNicknameChange: (value: string) => void;
  authUser: AuthUser | null;
  onOpenAuth: () => void;
  onLogout: () => void;
  onSaveCallsign: (callsign: string) => Promise<void>;
  initialJoinCode: string;
  connected: boolean;
  previewMapId: MapId;
  onPreviewMapChange: (mapId: MapId) => void;
  busy: boolean;
  error: string | null;
  onClearError: () => void;
  onCreateRoom: () => void;
  onJoinRoom: (code: string) => void;
  onStartPractice: () => void;
  onOpenHowToPlay: () => void;
  onOpenSettings: () => void;
}

export const MainMenu: React.FC<MainMenuProps> = ({
  nickname,
  onNicknameChange,
  authUser,
  onOpenAuth,
  onLogout,
  onSaveCallsign,
  initialJoinCode,
  connected,
  previewMapId,
  onPreviewMapChange,
  busy,
  error,
  onClearError,
  onCreateRoom,
  onJoinRoom,
  onStartPractice,
  onOpenHowToPlay,
  onOpenSettings,
}) => {
  const [joinCode, setJoinCode] = useState(initialJoinCode);
  const [modeView, setModeView] = useState<'main' | 'play' | 'join'>(initialJoinCode ? 'join' : 'main');
  const [savingCallsign, setSavingCallsign] = useState(false);

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onJoinRoom(joinCode);
  };

  const callsignDirty =
    authUser !== null && nickname.trim().length >= 2 && nickname.trim() !== authUser.callsign;

  const kdDisplay = authUser
    ? authUser.stats.deaths > 0
      ? (authUser.stats.kills / authUser.stats.deaths).toFixed(2)
      : authUser.stats.kills.toFixed(2)
    : '0.00';

  const handleSaveCallsignClick = async () => {
    if (!callsignDirty || savingCallsign) return;
    setSavingCallsign(true);
    try {
      await onSaveCallsign(nickname.trim());
    } finally {
      setSavingCallsign(false);
    }
  };

  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between p-4 sm:p-8 lg:p-12 overflow-y-auto pointer-events-none">
      {/* Subtle left-side contrast gradient scrim so typography stays razor sharp over 3D arena */}
      <div
        className="fixed inset-0 -z-10 pointer-events-none"
        style={{
          background:
            'linear-gradient(95deg, rgba(8,11,16,0.92) 0%, rgba(8,11,16,0.72) 38%, rgba(8,11,16,0.18) 72%, rgba(8,11,16,0.35) 100%)',
        }}
      />

      {/* Top Row: Bespoke Tactical SVG Brand Lockup + Map Preview Switcher */}
      <div className="flex items-start justify-between gap-4 pointer-events-auto">
        <div className="flex items-center gap-3.5">
          <svg
            width="44"
            height="44"
            viewBox="0 0 44 44"
            fill="none"
            aria-hidden="true"
            className="shrink-0"
          >
            <circle cx="22" cy="22" r="18" stroke="#E5A024" strokeWidth="2" />
            <circle cx="22" cy="22" r="8" stroke="#F1F5F9" strokeWidth="1.25" strokeOpacity="0.55" />
            <line x1="22" y1="2" x2="22" y2="11" stroke="#E5A024" strokeWidth="2" />
            <line x1="22" y1="33" x2="22" y2="42" stroke="#E5A024" strokeWidth="2" />
            <line x1="2" y1="22" x2="11" y2="22" stroke="#E5A024" strokeWidth="2" />
            <line x1="33" y1="22" x2="42" y2="22" stroke="#E5A024" strokeWidth="2" />
            <circle cx="22" cy="22" r="2.2" fill="#EF4444" />
          </svg>
          <div>
            <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-[0.14em] text-slate-50 leading-none">
              SIGHTLINE
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-slate-400 tracking-wide">
              Third-Person Multiplayer Sniper Arena
            </p>
          </div>
        </div>

        {/* Clean segmented arena preview selector */}
        <div className="hidden sm:flex items-center gap-1 p-1 rounded-lg bg-[#0D121B]/90 border border-white/10">
          {MAP_LIST.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => onPreviewMapChange(m.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                previewMapId === m.id
                  ? 'bg-[#E5A024] text-slate-950 font-semibold'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              {m.name}
            </button>
          ))}
        </div>
      </div>

      {/* Main Left-Aligned Tactical Control Stack */}
      <div className="w-full max-w-md my-auto py-3 pointer-events-auto">
        <div className="rounded-xl bg-[#0D121B]/92 border border-white/10 p-5 sm:p-6 shadow-2xl space-y-4">
          {/* Operator Account Status Bar */}
          {authUser ? (
            <div className="rounded-lg bg-[#131A26] border border-emerald-500/25 px-3.5 py-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span className="text-xs font-semibold text-white truncate">
                    @{authUser.username}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onLogout}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
                >
                  <LogOut className="w-3 h-3" />
                  <span>Sign Out</span>
                </button>
              </div>
              <div className="grid grid-cols-4 gap-1.5 pt-1.5 border-t border-white/8 text-center font-mono-tabular">
                <div>
                  <div className="text-[10px] text-slate-400 uppercase">Wins</div>
                  <div className="text-xs font-bold text-[#E5A024]">{authUser.stats.wins}</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-400 uppercase">Kills</div>
                  <div className="text-xs font-bold text-slate-100">{authUser.stats.kills}</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-400 uppercase">HS</div>
                  <div className="text-xs font-bold text-sky-300">{authUser.stats.headshots}</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-400 uppercase">K/D</div>
                  <div className="text-xs font-bold text-emerald-300">{kdDisplay}</div>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-3 rounded-lg bg-[#131A26] border border-white/8 px-3.5 py-2">
              <div className="flex items-center gap-2 min-w-0">
                <User className="w-4 h-4 text-slate-400 shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-medium text-slate-200 leading-tight">Guest Operator</div>
                  <div className="text-[11px] text-slate-400 leading-tight truncate">
                    Sign in to save career stats
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={onOpenAuth}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#E5A024]/15 hover:bg-[#E5A024]/25 border border-[#E5A024]/40 text-[#E5A024] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Sign In</span>
              </button>
            </div>
          )}

          {/* Callsign / Nickname Field */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="player-nickname"
                className="block text-xs font-medium text-slate-300"
              >
                Player Nickname
              </label>
              {callsignDirty && (
                <button
                  type="button"
                  disabled={savingCallsign}
                  onClick={() => void handleSaveCallsignClick()}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#E5A024] hover:text-[#F2AF32] cursor-pointer disabled:opacity-50"
                >
                  <Check className="w-3 h-3" />
                  <span>{savingCallsign ? 'Saving...' : 'Save to Account'}</span>
                </button>
              )}
            </div>
            <input
              id="player-nickname"
              type="text"
              value={nickname}
              maxLength={16}
              placeholder="Enter callsign (e.g. Ghost)"
              onChange={(e) => {
                onClearError();
                onNicknameChange(e.target.value);
              }}
              className="w-full h-11 px-3.5 rounded-lg bg-[#151C28] border border-white/12 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#E5A024] transition-colors"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-lg bg-red-950/80 border border-red-500/40 px-3.5 py-2.5 text-xs text-red-200 leading-relaxed"
            >
              {error}
            </div>
          )}

          {modeView === 'main' && (
            <div className="space-y-2.5">
              {/* Primary CTA: Play */}
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  onClearError();
                  setModeView('play');
                }}
                className="w-full h-12 px-5 rounded-lg bg-[#E5A024] hover:bg-[#F2AF32] active:scale-[0.99] text-slate-950 font-display font-bold text-base tracking-wider flex items-center justify-center gap-2.5 transition-all cursor-pointer disabled:opacity-50"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>Play</span>
              </button>

              {/* Create Room & Join Room row */}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={busy || !connected}
                  onClick={onCreateRoom}
                  className="h-11 px-4 rounded-lg bg-[#182130] hover:bg-[#222F44] border border-white/10 text-slate-100 text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  <Plus className="w-4 h-4 text-[#E5A024]" />
                  <span>Create Room</span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    onClearError();
                    setModeView('join');
                  }}
                  className="h-11 px-4 rounded-lg bg-[#182130] hover:bg-[#222F44] border border-white/10 text-slate-100 text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  <Users className="w-4 h-4 text-[#E5A024]" />
                  <span>Join Room</span>
                </button>
              </div>

              {/* Secondary utilities: How to Play & Settings */}
              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={onOpenHowToPlay}
                  className="h-10 px-3.5 rounded-lg bg-transparent hover:bg-white/5 border border-white/10 text-slate-300 hover:text-white text-xs font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <HelpCircle className="w-3.5 h-3.5" />
                  <span>How to Play</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="h-10 px-3.5 rounded-lg bg-transparent hover:bg-white/5 border border-white/10 text-slate-300 hover:text-white text-xs font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Settings className="w-3.5 h-3.5" />
                  <span>Settings</span>
                </button>
              </div>
            </div>
          )}

          {modeView === 'play' && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span className="font-medium text-slate-200">Select Mode</span>
                <button
                  type="button"
                  onClick={() => setModeView('main')}
                  className="text-slate-400 hover:text-white cursor-pointer"
                >
                  Back
                </button>
              </div>

              <button
                type="button"
                disabled={busy || !connected}
                onClick={onCreateRoom}
                className="w-full p-3.5 rounded-lg bg-[#E5A024] hover:bg-[#F2AF32] text-slate-950 text-left flex items-center justify-between transition-colors cursor-pointer disabled:opacity-50"
              >
                <div>
                  <div className="font-display font-bold text-sm tracking-wide">Create Private Room</div>
                  <div className="text-xs text-slate-900/80 mt-0.5">
                    Host a 2–8 player sniper match with a 6-character code
                  </div>
                </div>
                <Plus className="w-5 h-5 shrink-0" />
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  onClearError();
                  setModeView('join');
                }}
                className="w-full p-3.5 rounded-lg bg-[#182130] hover:bg-[#222F44] border border-white/10 text-left flex items-center justify-between transition-colors cursor-pointer"
              >
                <div>
                  <div className="font-semibold text-sm text-slate-100">Join with Room Code</div>
                  <div className="text-xs text-slate-400 mt-0.5">
                    Enter a friend&apos;s 6-character room code to join their lobby
                  </div>
                </div>
                <Users className="w-5 h-5 text-[#E5A024] shrink-0" />
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={onStartPractice}
                className="w-full p-3.5 rounded-lg bg-[#141B26] hover:bg-[#1E293B] border border-white/10 text-left flex items-center justify-between transition-colors cursor-pointer"
              >
                <div>
                  <div className="font-semibold text-sm text-slate-100">Solo Firing Range</div>
                  <div className="text-xs text-slate-400 mt-0.5">
                    Warm up scope aim, movement, and rooftops on steel targets
                  </div>
                </div>
                <Target className="w-5 h-5 text-slate-300 shrink-0" />
              </button>
            </div>
          )}

          {modeView === 'join' && (
            <form onSubmit={handleJoinSubmit} className="space-y-3">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span className="font-medium text-slate-200">Join Private Room</span>
                <button
                  type="button"
                  onClick={() => {
                    onClearError();
                    setModeView('main');
                  }}
                  className="text-slate-400 hover:text-white cursor-pointer"
                >
                  Back
                </button>
              </div>
              <div>
                <label htmlFor="room-code-input" className="block text-xs text-slate-400 mb-1.5">
                  6-Character Room Code
                </label>
                <input
                  id="room-code-input"
                  type="text"
                  value={joinCode}
                  maxLength={6}
                  autoFocus
                  placeholder="e.g. K7M4PX"
                  onChange={(e) => {
                    onClearError();
                    setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''));
                  }}
                  className="w-full h-12 px-4 rounded-lg bg-[#151C28] border border-white/12 font-mono-tabular text-lg tracking-[0.28em] text-center text-white placeholder-slate-600 focus:outline-none focus:border-[#E5A024]"
                />
              </div>
              <button
                type="submit"
                disabled={busy || !connected || joinCode.length !== 6}
                className="w-full h-11 px-4 rounded-lg bg-[#E5A024] hover:bg-[#F2AF32] text-slate-950 font-display font-bold text-sm tracking-wider flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-45"
              >
                <Crosshair className="w-4 h-4" />
                <span>{busy ? 'Joining...' : 'Join Room'}</span>
              </button>
            </form>
          )}

          {/* Clean unboxed room metadata line */}
          <div className="pt-2 border-t border-white/8 flex items-center justify-between text-xs text-slate-400">
            <span>M98 Sniper &amp; K-Bar · 2–8 Players</span>
            <span className={connected ? 'text-emerald-400' : 'text-amber-400'}>
              {connected ? 'Server Ready' : 'Connecting...'}
            </span>
          </div>
        </div>
      </div>

      {/* Bottom Control Hint & Developer Credit */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-400 pointer-events-auto">
        <p className="tracking-wide">
          WASD Move · 1/2 Weapon · C Crouch · Q/E Lean · LMB Shoot · RMB Scope · Scroll/F Zoom · R Reload · Esc Pause
        </p>
        <p className="text-slate-400/90 whitespace-nowrap shrink-0">
          Developed by <span className="text-slate-200 font-medium">Cris Manzano</span>
        </p>
      </div>
    </div>
  );
};
