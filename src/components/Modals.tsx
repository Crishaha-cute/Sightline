import React from 'react';
import { HelpCircle, LogOut, Move, Play, Settings, Volume2, VolumeX, X } from 'lucide-react';
import type { GraphicsQuality, UserSettings } from '../shared/types.ts';

interface SettingsModalProps {
  settings: UserSettings;
  onChange: (next: UserSettings) => void;
  onCustomizeMobileHud?: () => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  onChange,
  onCustomizeMobileHud,
  onClose,
}) => {
  const update = <K extends keyof UserSettings>(key: K, val: UserSettings[K]) => {
    onChange({ ...settings, [key]: val });
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-4">
      <div
        className="fixed inset-0"
        style={{ background: 'rgba(6, 9, 14, 0.84)' }}
        onClick={onClose}
      />
      <div className="relative w-full max-w-lg rounded-xl bg-[#0D121B] border border-white/12 shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between">
          <h2 className="font-display text-lg font-bold tracking-wide text-white flex items-center gap-2">
            <Settings className="w-4 h-4 text-[#E5A024]" />
            <span>Settings</span>
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Settings"
            className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[75vh] overflow-y-auto">
          {/* Mouse Sensitivity */}
          <div>
            <div className="flex justify-between text-xs mb-1.5">
              <span className="text-slate-300 font-medium">Look Sensitivity</span>
              <span className="font-mono-tabular text-[#E5A024]">{settings.mouseSensitivity.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min="0.2"
              max="2.5"
              step="0.05"
              value={settings.mouseSensitivity}
              onChange={(e) => update('mouseSensitivity', parseFloat(e.target.value))}
              className="w-full accent-[#E5A024]"
            />
          </div>

          {/* Scope Sensitivity */}
          <div>
            <div className="flex justify-between text-xs mb-1.5">
              <span className="text-slate-300 font-medium">Scoped Aim Sensitivity</span>
              <span className="font-mono-tabular text-[#E5A024]">{settings.scopeSensitivity.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min="0.15"
              max="1.5"
              step="0.05"
              value={settings.scopeSensitivity}
              onChange={(e) => update('scopeSensitivity', parseFloat(e.target.value))}
              className="w-full accent-[#E5A024]"
            />
          </div>

          {/* Field of View */}
          <div>
            <div className="flex justify-between text-xs mb-1.5">
              <span className="text-slate-300 font-medium">Field of View (FOV)</span>
              <span className="font-mono-tabular text-[#E5A024]">{settings.fov}°</span>
            </div>
            <input
              type="range"
              min="60"
              max="85"
              step="1"
              value={settings.fov}
              onChange={(e) => update('fov', parseInt(e.target.value, 10))}
              className="w-full accent-[#E5A024]"
            />
          </div>

          {/* Audio Volume & Mute */}
          <div>
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="text-slate-300 font-medium">Master Audio</span>
              <button
                type="button"
                onClick={() => update('muted', !settings.muted)}
                className="flex items-center gap-1.5 text-slate-300 hover:text-white cursor-pointer"
              >
                {settings.muted ? <VolumeX className="w-3.5 h-3.5 text-red-400" /> : <Volume2 className="w-3.5 h-3.5 text-[#E5A024]" />}
                <span className="font-mono-tabular">
                  {settings.muted ? 'Muted' : `${Math.round(settings.masterVolume * 100)}%`}
                </span>
              </button>
            </div>
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={settings.masterVolume}
              onChange={(e) => update('masterVolume', parseFloat(e.target.value))}
              className="w-full accent-[#E5A024]"
            />
          </div>

          {/* Graphics Quality */}
          <div>
            <div className="text-xs font-medium text-slate-300 mb-2">Graphics Quality</div>
            <div className="grid grid-cols-3 gap-2">
              {(['low', 'medium', 'high'] as GraphicsQuality[]).map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => update('graphicsQuality', q)}
                  className={`h-9 rounded-md text-xs font-medium capitalize border transition-colors cursor-pointer ${
                    settings.graphicsQuality === q
                      ? 'bg-[#E5A024] border-[#E5A024] text-slate-950 font-semibold'
                      : 'bg-[#141B26] border-white/10 text-slate-300 hover:border-white/25'
                  }`}
                >
                  {q}
                </button>
              ))}
            </div>
          </div>

          {/* Toggles */}
          <div className="space-y-3 pt-2 border-t border-white/10">
            <div className="flex items-center justify-between">
              <span className="text-xs text-slate-300">Invert Vertical Look (Y-Axis)</span>
              <button
                type="button"
                onClick={() => update('invertY', !settings.invertY)}
                className={`h-8 px-3 rounded-md text-xs font-medium border cursor-pointer ${
                  settings.invertY
                    ? 'bg-[#E5A024] border-[#E5A024] text-slate-950 font-semibold'
                    : 'bg-[#141B26] border-white/10 text-slate-300'
                }`}
              >
                {settings.invertY ? 'Inverted' : 'Normal'}
              </button>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-xs text-slate-300">On-Screen Touch Controls</span>
              <button
                type="button"
                onClick={() => update('showMobileControls', !settings.showMobileControls)}
                className={`h-8 px-3 rounded-md text-xs font-medium border cursor-pointer ${
                  settings.showMobileControls
                    ? 'bg-[#E5A024] border-[#E5A024] text-slate-950 font-semibold'
                    : 'bg-[#141B26] border-white/10 text-slate-300'
                }`}
              >
                {settings.showMobileControls ? 'Shown' : 'Hidden'}
              </button>
            </div>

            {onCustomizeMobileHud && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={onCustomizeMobileHud}
                  className="w-full h-9 px-3 rounded-lg bg-[#161F2D] hover:bg-[#222F44] border border-white/12 text-slate-100 text-xs font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Move className="w-3.5 h-3.5 text-[#E5A024]" />
                  <span>Customize Mobile HUD Placement</span>
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="px-6 py-3.5 bg-[#0A0E15] border-t border-white/10 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-5 rounded-lg bg-[#E5A024] hover:bg-[#F2AF32] text-slate-950 font-display font-bold text-xs tracking-wider cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};

interface HowToPlayModalProps {
  onClose: () => void;
}

export const HowToPlayModal: React.FC<HowToPlayModalProps> = ({ onClose }) => {
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-4">
      <div
        className="fixed inset-0"
        style={{ background: 'rgba(6, 9, 14, 0.84)' }}
        onClick={onClose}
      />
      <div className="relative w-full max-w-2xl rounded-xl bg-[#0D121B] border border-white/12 shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between">
          <h2 className="font-display text-lg font-bold tracking-wide text-white flex items-center gap-2">
            <HelpCircle className="w-4 h-4 text-[#E5A024]" />
            <span>How to Play</span>
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close How to Play"
            className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[75vh] overflow-y-auto text-xs sm:text-sm text-slate-300 leading-relaxed">
          <div>
            <h3 className="font-display text-sm font-semibold text-[#E5A024] mb-1.5">Objective</h3>
            <p>
              Every operator carries the M98 Bolt-Action Sniper Rifle (Slot 1) and the K-Bar Tactical Knife (Slot 2) for fast sprints (+18% speed) and close-quarters combat. Climb ramps to elevated rooftops, watch for enemy scope glint, and score the highest eliminations before the match timer runs out.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="p-4 rounded-lg bg-[#141B26] border border-white/8">
              <h3 className="font-display text-sm font-semibold text-white mb-2.5">Desktop Controls</h3>
              <ul className="space-y-1.5 text-xs text-slate-300">
                <li className="flex justify-between"><span>Move</span><span className="font-mono-tabular text-slate-100">W A S D</span></li>
                <li className="flex justify-between"><span>Equip Sniper / Knife</span><span className="font-mono-tabular text-slate-100">1 / 2</span></li>
                <li className="flex justify-between"><span>Crouch (Steadier Aim)</span><span className="font-mono-tabular text-slate-100">C (Toggle)</span></li>
                <li className="flex justify-between"><span>Lean Left / Right</span><span className="font-mono-tabular text-slate-100">Q / E (Toggle)</span></li>
                <li className="flex justify-between"><span>Fire Sniper / Slash Knife</span><span className="font-mono-tabular text-slate-100">Left Click</span></li>
                <li className="flex justify-between"><span>Aim Down Sights</span><span className="font-mono-tabular text-slate-100">Right Click (Toggle)</span></li>
                <li className="flex justify-between"><span>Cycle Zoom (2x/4x/8x)</span><span className="font-mono-tabular text-slate-100">Scroll / F</span></li>
                <li className="flex justify-between"><span>Reload</span><span className="font-mono-tabular text-slate-100">R</span></li>
                <li className="flex justify-between"><span>Jump / Sprint</span><span className="font-mono-tabular text-slate-100">Space / Shift</span></li>
                <li className="flex justify-between"><span>Scoreboard / Pause</span><span className="font-mono-tabular text-slate-100">Tab / Esc</span></li>
              </ul>
            </div>

            <div className="p-4 rounded-lg bg-[#141B26] border border-white/8">
              <h3 className="font-display text-sm font-semibold text-white mb-2.5">Mobile &amp; Rooms</h3>
              <ul className="space-y-2 text-xs text-slate-300">
                <li>Use the left thumbstick to walk or push past the outer ring to sprint.</li>
                <li>Swipe left or right on the bottom-center Weapon Tab (or tap slot 1 / 2) to swap between Sniper and Knife.</li>
                <li>Drag empty screen space to aim smoothly; tap AIM, CRCH, and Q/E to toggle scope, crouch, and lean.</li>
                <li>Open Settings → Customize Mobile HUD to drag any control (including the Weapon Tab), resize them, or switch presets.</li>
                <li>All hits, melee slashes, and eliminations are validated authoritatively on the server.</li>
              </ul>
            </div>
          </div>
        </div>

        <div className="px-6 py-3.5 bg-[#0A0E15] border-t border-white/10 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-5 rounded-lg bg-[#E5A024] hover:bg-[#F2AF32] text-slate-950 font-display font-bold text-xs tracking-wider cursor-pointer"
          >
            Got It
          </button>
        </div>
      </div>
    </div>
  );
};

interface PauseModalProps {
  mode: 'multiplayer' | 'practice';
  roomCode?: string;
  showMobileControls?: boolean;
  onResume: () => void;
  onOpenSettings: () => void;
  onCustomizeMobileHud?: () => void;
  onOpenHowToPlay: () => void;
  onLeave: () => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({
  mode,
  roomCode,
  showMobileControls,
  onResume,
  onOpenSettings,
  onCustomizeMobileHud,
  onOpenHowToPlay,
  onLeave,
}) => {
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4">
      <div className="fixed inset-0" style={{ background: 'rgba(6, 9, 14, 0.78)' }} />
      <div className="relative w-full max-w-sm rounded-xl bg-[#0D121B] border border-white/12 p-6 shadow-2xl space-y-4">
        <div>
          <h2 className="font-display text-xl font-bold tracking-wide text-white">Paused</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            {mode === 'multiplayer' ? `Multiplayer Match · Room ${roomCode}` : 'Solo Firing Range'}
          </p>
        </div>

        <div className="space-y-2.5 pt-1">
          <button
            type="button"
            onClick={onResume}
            className="w-full h-11 rounded-lg bg-[#E5A024] hover:bg-[#F2AF32] text-slate-950 font-display font-bold text-sm tracking-wider flex items-center justify-center gap-2 cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>Resume</span>
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="w-full h-10 rounded-lg bg-[#182130] hover:bg-[#222F44] border border-white/10 text-slate-100 text-xs font-medium flex items-center justify-center gap-2 cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5" />
            <span>Settings</span>
          </button>
          {showMobileControls && onCustomizeMobileHud && (
            <button
              type="button"
              onClick={onCustomizeMobileHud}
              className="w-full h-10 rounded-lg bg-[#182130] hover:bg-[#222F44] border border-white/10 text-slate-100 text-xs font-medium flex items-center justify-center gap-2 cursor-pointer"
            >
              <Move className="w-3.5 h-3.5 text-[#E5A024]" />
              <span>Customize Mobile HUD</span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenHowToPlay}
            className="w-full h-10 rounded-lg bg-[#182130] hover:bg-[#222F44] border border-white/10 text-slate-100 text-xs font-medium flex items-center justify-center gap-2 cursor-pointer"
          >
            <HelpCircle className="w-3.5 h-3.5" />
            <span>Controls Guide</span>
          </button>
          <button
            type="button"
            onClick={onLeave}
            className="w-full h-10 rounded-lg bg-transparent hover:bg-red-950/60 border border-white/10 hover:border-red-500/40 text-slate-300 hover:text-red-200 text-xs font-medium flex items-center justify-center gap-2 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{mode === 'multiplayer' ? 'Leave Match' : 'Exit to Main Menu'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
