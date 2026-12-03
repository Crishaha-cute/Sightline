import React, { useRef, useState } from 'react';
import {
  ArrowDownUp,
  ArrowUp,
  Check,
  Crosshair,
  ListOrdered,
  Move,
  Pause,
  RotateCcw,
  RotateCw,
  X,
  ZoomIn,
} from 'lucide-react';
import {
  cloneMobileHudLayout,
  MOBILE_HUD_LABELS,
  MOBILE_HUD_PRESETS,
  type MobileHudControlId,
  type MobileHudLayout,
  type MobileHudPresetId,
} from '../shared/mobileHudLayout.ts';

interface MobileHudEditorProps {
  layout: MobileHudLayout;
  onSave: (next: MobileHudLayout) => void;
  onClose: () => void;
}

const CONTROL_IDS: MobileHudControlId[] = [
  'topActions',
  'joystick',
  'weaponTab',
  'leanLeft',
  'leanRight',
  'crouch',
  'zoom',
  'reload',
  'jump',
  'aim',
  'fire',
];

export const MobileHudEditor: React.FC<MobileHudEditorProps> = ({ layout, onSave, onClose }) => {
  const [draft, setDraft] = useState<MobileHudLayout>(() => cloneMobileHudLayout(layout));
  const [selected, setSelected] = useState<MobileHudControlId>('fire');
  const [toolbarBottom, setToolbarBottom] = useState(false);

  const dragState = useRef<{
    id: MobileHudControlId;
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startX: number;
    startY: number;
  } | null>(null);

  const activeItem = draft[selected];

  const updateSelected = (patch: Partial<{ x: number; y: number; scale: number; opacity: number }>) => {
    setDraft((prev) => ({
      ...prev,
      [selected]: {
        ...prev[selected],
        ...patch,
      },
    }));
  };

  const applyPreset = (presetId: MobileHudPresetId) => {
    setDraft(cloneMobileHudLayout(MOBILE_HUD_PRESETS[presetId]));
  };

  const handleControlPointerDown = (id: MobileHudControlId, e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.preventDefault();
    setSelected(id);
    e.currentTarget.setPointerCapture(e.pointerId);
    dragState.current = {
      id,
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startX: draft[id].x,
      startY: draft[id].y,
    };
  };

  const handleControlPointerMove = (id: MobileHudControlId, e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragState.current;
    if (!drag || drag.id !== id || drag.pointerId !== e.pointerId) return;
    e.stopPropagation();
    const vw = Math.max(1, window.innerWidth);
    const vh = Math.max(1, window.innerHeight);
    const dxPct = ((e.clientX - drag.startClientX) / vw) * 100;
    const dyPct = ((e.clientY - drag.startClientY) / vh) * 100;
    const nextX = Math.max(5, Math.min(95, Math.round((drag.startX + dxPct) * 2) / 2));
    const nextY = Math.max(8, Math.min(92, Math.round((drag.startY + dyPct) * 2) / 2));
    setDraft((prev) => ({
      ...prev,
      [id]: {
        ...prev[id],
        x: nextX,
        y: nextY,
      },
    }));
  };

  const handleControlPointerUp = (id: MobileHudControlId, e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragState.current;
    if (!drag || drag.id !== id || drag.pointerId !== e.pointerId) return;
    e.stopPropagation();
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    dragState.current = null;
  };

  const renderControlVisual = (id: MobileHudControlId) => {
    switch (id) {
      case 'joystick':
        return (
          <div className="w-32 h-32 rounded-full bg-[#0B0F17]/75 border-2 border-white/25 flex items-center justify-center">
            <div className="w-12 h-12 rounded-full bg-[#E5A024]/85 border border-white/40 shadow-lg" />
          </div>
        );
      case 'topActions':
        return (
          <div className="flex items-center gap-2">
            <div className="w-10 h-10 rounded-lg bg-[#0B0F17]/90 border border-white/20 flex items-center justify-center text-slate-100">
              <Pause className="w-4 h-4" />
            </div>
            <div className="w-10 h-10 rounded-lg bg-[#0B0F17]/90 border border-white/20 flex items-center justify-center text-slate-100">
              <ListOrdered className="w-4 h-4" />
            </div>
          </div>
        );
      case 'weaponTab':
        return (
          <div className="w-[206px] rounded-xl bg-[#0B0F17]/92 border border-white/20 p-1">
            <div className="grid grid-cols-2 gap-1">
              <div className="rounded-lg px-2 py-1.5 bg-[#E5A024]/20 border border-[#E5A024] text-white">
                <div className="flex items-center justify-between text-[10px] font-mono-tabular leading-none">
                  <span className="text-[#E5A024] font-bold">1</span>
                  <span className="font-bold">5/5</span>
                </div>
                <div className="mt-1 flex items-center gap-1">
                  <Crosshair className="w-3.5 h-3.5 text-[#E5A024]" />
                  <span className="font-display text-[11px] font-bold tracking-wider">SNIPER</span>
                </div>
              </div>
              <div className="rounded-lg px-2 py-1.5 bg-white/[0.04] text-slate-300">
                <div className="flex items-center justify-between text-[10px] font-mono-tabular leading-none">
                  <span className="text-slate-500 font-bold">2</span>
                  <span className="text-slate-400">+18%</span>
                </div>
                <div className="mt-1 font-display text-[11px] font-bold tracking-wider">KNIFE</div>
              </div>
            </div>
            <div className="mt-0.5 text-center text-[9px] font-mono-tabular tracking-[0.2em] text-slate-400 uppercase leading-none">
              ‹ SWIPE TO SWITCH ›
            </div>
          </div>
        );
      case 'leanLeft':
        return (
          <div className="w-11 h-11 rounded-full bg-[#0B0F17]/90 border border-white/22 text-xs font-mono-tabular font-bold text-slate-100 flex items-center justify-center">
            Q
          </div>
        );
      case 'leanRight':
        return (
          <div className="w-11 h-11 rounded-full bg-[#0B0F17]/90 border border-white/22 text-xs font-mono-tabular font-bold text-slate-100 flex items-center justify-center">
            E
          </div>
        );
      case 'crouch':
        return (
          <div className="h-11 px-3 rounded-full bg-[#0B0F17]/90 border border-white/22 text-xs font-mono-tabular font-bold text-slate-100 flex items-center justify-center">
            CRCH
          </div>
        );
      case 'zoom':
        return (
          <div className="min-w-12 h-12 px-3 rounded-full bg-[#0B0F17]/90 border border-white/22 text-xs font-mono-tabular font-bold text-slate-100 flex items-center justify-center gap-1">
            <ZoomIn className="w-3.5 h-3.5 text-[#E5A024]" />
            <span>Zoom</span>
          </div>
        );
      case 'reload':
        return (
          <div className="w-12 h-12 rounded-full bg-[#0B0F17]/90 border border-white/22 text-slate-100 flex items-center justify-center">
            <RotateCw className="w-4 h-4" />
          </div>
        );
      case 'jump':
        return (
          <div className="w-12 h-12 rounded-full bg-[#0B0F17]/90 border border-white/22 text-slate-100 flex items-center justify-center">
            <ArrowUp className="w-4 h-4" />
          </div>
        );
      case 'aim':
        return (
          <div className="w-16 h-16 rounded-full bg-[#0B0F17]/90 border-2 border-white/25 text-slate-100 flex flex-col items-center justify-center text-[11px] font-display font-bold">
            <Crosshair className="w-5 h-5" />
            <span>AIM</span>
          </div>
        );
      case 'fire':
        return (
          <div className="w-20 h-20 rounded-full bg-red-600/92 border-2 border-red-300/80 text-white font-display font-bold text-sm tracking-wider flex items-center justify-center shadow-xl">
            FIRE
          </div>
        );
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 select-none overflow-hidden touch-none"
      style={{
        backgroundColor: 'rgba(6, 9, 14, 0.72)',
        backgroundImage:
          'linear-gradient(to right, rgba(255,255,255,0.05) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.05) 1px, transparent 1px)',
        backgroundSize: '32px 32px',
      }}
    >
      {/* Subtle Center Crosshair Reference */}
      <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none opacity-45">
        <div className="w-6 h-px bg-white/60 absolute -left-3 top-0" />
        <div className="h-6 w-px bg-white/60 absolute left-0 -top-3" />
      </div>

      {/* Draggable Mobile Controls */}
      {CONTROL_IDS.map((id) => {
        const item = draft[id];
        const isSelected = selected === id;
        return (
          <div
            key={id}
            onPointerDown={(e) => handleControlPointerDown(id, e)}
            onPointerMove={(e) => handleControlPointerMove(id, e)}
            onPointerUp={(e) => handleControlPointerUp(id, e)}
            onPointerCancel={(e) => handleControlPointerUp(id, e)}
            style={{
              left: `${item.x}%`,
              top: `${item.y}%`,
              transform: `translate(-50%, -50%) scale(${item.scale})`,
              opacity: item.opacity,
            }}
            className={`fixed cursor-grab active:cursor-grabbing rounded-2xl p-1 transition-shadow ${
              isSelected
                ? 'ring-2 ring-[#E5A024] ring-offset-2 ring-offset-[#06090E] z-20'
                : 'ring-1 ring-white/15 z-10'
            }`}
          >
            {renderControlVisual(id)}
          </div>
        );
      })}

      {/* Floating Inspector Toolbar (can dock Top or Bottom so every screen corner is reachable) */}
      <div
        className={`fixed left-1/2 -translate-x-1/2 z-30 w-[calc(100%-1.5rem)] max-w-xl rounded-xl bg-[#0D121B]/95 border border-white/15 shadow-2xl p-3 sm:p-4 space-y-3 ${
          toolbarBottom ? 'bottom-3' : 'top-3'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Move className="w-4 h-4 text-[#E5A024] shrink-0" />
            <span className="font-display text-sm font-bold tracking-wide text-white truncate">
              Customize Mobile HUD
            </span>
            <span className="hidden sm:inline text-[11px] font-mono-tabular text-slate-400">
              · {MOBILE_HUD_LABELS[selected]} ({activeItem.x.toFixed(0)}%, {activeItem.y.toFixed(0)}%)
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setToolbarBottom((v) => !v)}
              title="Move toolbar to top or bottom"
              className="h-8 px-2.5 rounded-md bg-[#161F2D] hover:bg-[#222F44] border border-white/10 text-slate-200 text-xs flex items-center gap-1 cursor-pointer"
            >
              <ArrowDownUp className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{toolbarBottom ? 'Dock Top' : 'Dock Bottom'}</span>
            </button>
            <button
              type="button"
              onClick={() => applyPreset('default')}
              title="Reset to Default"
              className="h-8 px-2.5 rounded-md bg-[#161F2D] hover:bg-[#222F44] border border-white/10 text-slate-200 text-xs flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="h-8 px-2.5 rounded-md bg-[#161F2D] hover:bg-[#222F44] border border-white/10 text-slate-300 text-xs flex items-center gap-1 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Cancel</span>
            </button>
            <button
              type="button"
              onClick={() => onSave(cloneMobileHudLayout(draft))}
              className="h-8 px-3 rounded-md bg-[#E5A024] hover:bg-[#F2AF32] text-slate-950 font-display font-bold text-xs tracking-wider flex items-center gap-1 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Save</span>
            </button>
          </div>
        </div>

        {/* Presets Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex items-center gap-1.5">
            <span className="text-slate-400 mr-1">Presets:</span>
            {(
              [
                ['default', 'Default'],
                ['claw', '4-Finger Claw'],
                ['leftHanded', 'Left-Handed'],
              ] as [MobileHudPresetId, string][]
            ).map(([presetId, label]) => (
              <button
                key={presetId}
                type="button"
                onClick={() => applyPreset(presetId)}
                className="h-7 px-2.5 rounded bg-[#141B26] hover:bg-[#1E293B] border border-white/10 text-slate-200 text-[11px] font-medium cursor-pointer"
              >
                {label}
              </button>
            ))}
          </div>
          <span className="sm:hidden font-mono-tabular text-[#E5A024]">
            {MOBILE_HUD_LABELS[selected]} ({activeItem.x.toFixed(0)}%, {activeItem.y.toFixed(0)}%)
          </span>
        </div>

        {/* Selected Control Sliders: Size & Opacity */}
        <div className="grid grid-cols-2 gap-4 pt-1 border-t border-white/10">
          <div>
            <div className="flex justify-between text-[11px] mb-1">
              <span className="text-slate-300">Button Size</span>
              <span className="font-mono-tabular text-[#E5A024]">{Math.round(activeItem.scale * 100)}%</span>
            </div>
            <input
              type="range"
              min="0.65"
              max="1.5"
              step="0.05"
              value={activeItem.scale}
              onChange={(e) => updateSelected({ scale: parseFloat(e.target.value) })}
              className="w-full accent-[#E5A024]"
            />
          </div>

          <div>
            <div className="flex justify-between text-[11px] mb-1">
              <span className="text-slate-300">Opacity</span>
              <span className="font-mono-tabular text-[#E5A024]">{Math.round(activeItem.opacity * 100)}%</span>
            </div>
            <input
              type="range"
              min="0.35"
              max="1"
              step="0.05"
              value={activeItem.opacity}
              onChange={(e) => updateSelected({ opacity: parseFloat(e.target.value) })}
              className="w-full accent-[#E5A024]"
            />
          </div>
        </div>
      </div>
    </div>
  );
};
