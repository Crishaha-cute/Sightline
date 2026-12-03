import React, { memo, useRef } from 'react';
import { ArrowUp, Crosshair, ListOrdered, Pause, RotateCw, ZoomIn } from 'lucide-react';
import type { MobileHudItemLayout, MobileHudLayout } from '../shared/mobileHudLayout.ts';
import type { WeaponId, ZoomLevel } from '../shared/types.ts';

interface MobileControlsProps {
  layout: MobileHudLayout;
  activeWeapon: WeaponId;
  ammo: number;
  maxAmmo: number;
  reloading: boolean;
  reloadProgress: number;
  aiming: boolean;
  zoomLevel: ZoomLevel;
  crouching: boolean;
  lean: -1 | 0 | 1;
  onMove: (x: number, y: number, sprint: boolean) => void;
  onLookDelta: (dx: number, dy: number) => void;
  onShoot: () => void;
  onAimToggle: () => void;
  onZoomCycle: () => void;
  onReload: () => void;
  onJump: () => void;
  onCrouchToggle: () => void;
  onLeanToggle: (dir: -1 | 1) => void;
  onSelectWeapon: (weapon: WeaponId) => void;
  onCycleWeapon: () => void;
  onPause: () => void;
  onScoreboardToggle: () => void;
}

function posStyle(item: MobileHudItemLayout): React.CSSProperties {
  return {
    left: `${item.x}%`,
    top: `${item.y}%`,
    transform: `translate(-50%, -50%) scale(${item.scale})`,
    opacity: item.opacity,
  };
}

const KnifeSvg: React.FC<{ className?: string }> = ({ className }) => (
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

export const MobileControls: React.FC<MobileControlsProps> = memo(({
  layout,
  activeWeapon,
  ammo,
  maxAmmo,
  reloading,
  reloadProgress,
  aiming,
  zoomLevel,
  crouching,
  lean,
  onMove,
  onLookDelta,
  onShoot,
  onAimToggle,
  onZoomCycle,
  onReload,
  onJump,
  onCrouchToggle,
  onLeanToggle,
  onSelectWeapon,
  onCycleWeapon,
  onPause,
  onScoreboardToggle,
}) => {
  const joyRef = useRef<HTMLDivElement | null>(null);
  const knobRef = useRef<HTMLDivElement | null>(null);
  const joyRectRef = useRef<DOMRect | null>(null);
  const joyTouchId = useRef<number | null>(null);
  const lookTouchId = useRef<number | null>(null);
  const lastLookPos = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const crouchingRef = useRef(crouching);
  crouchingRef.current = crouching;

  const weaponSwipeRef = useRef<{
    touchId: number;
    startX: number;
    swiped: boolean;
  } | null>(null);

  const setKnobTransform = (x: number, y: number) => {
    const knob = knobRef.current;
    if (knob) {
      knob.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    }
  };

  const updateJoystick = (clientX: number, clientY: number) => {
    const rect = joyRectRef.current ?? joyRef.current?.getBoundingClientRect();
    if (!rect) return;
    const scale = Math.max(0.5, layout.joystick.scale || 1);
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = rect.width * 0.42;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    // Direct GPU-composited DOM transform — zero React re-renders during touch drag
    setKnobTransform(dx / scale, dy / scale);
    const normX = dx / maxR;
    const normY = -dy / maxR; // up is forward (+1)
    const sprint = !crouchingRef.current && dist > maxR * 0.85 && normY > 0.45;
    onMove(normX, normY, sprint);
  };

  const handleJoyStart = (e: React.TouchEvent) => {
    e.stopPropagation();
    if (joyTouchId.current !== null) return;
    const t = e.changedTouches[0];
    joyTouchId.current = t.identifier;
    joyRectRef.current = joyRef.current?.getBoundingClientRect() ?? null;
    updateJoystick(t.clientX, t.clientY);
  };

  const handleJoyMove = (e: React.TouchEvent) => {
    e.stopPropagation();
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === joyTouchId.current) {
        updateJoystick(t.clientX, t.clientY);
        break;
      }
    }
  };

  const handleJoyEnd = (e: React.TouchEvent) => {
    e.stopPropagation();
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === joyTouchId.current) {
        joyTouchId.current = null;
        joyRectRef.current = null;
        setKnobTransform(0, 0);
        onMove(0, 0, false);
        break;
      }
    }
  };

  const handleLookStart = (e: React.TouchEvent) => {
    if (lookTouchId.current !== null) return;
    const t = e.changedTouches[0];
    lookTouchId.current = t.identifier;
    lastLookPos.current = { x: t.clientX, y: t.clientY };
  };

  const handleLookMove = (e: React.TouchEvent) => {
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === lookTouchId.current) {
        const dx = (t.clientX - lastLookPos.current.x) * 1.45;
        const dy = (t.clientY - lastLookPos.current.y) * 1.45;
        lastLookPos.current = { x: t.clientX, y: t.clientY };
        onLookDelta(dx, dy);
        break;
      }
    }
  };

  const handleLookEnd = (e: React.TouchEvent) => {
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === lookTouchId.current) {
        lookTouchId.current = null;
        break;
      }
    }
  };

  // Horizontal swipe anywhere on the weapon tab switches between Slot 1 (Sniper) & Slot 2 (Knife);
  // direct tap on left half selects Sniper, tap on right half selects Knife.
  const handleWeaponTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (weaponSwipeRef.current) return;
    const t = e.changedTouches[0];
    weaponSwipeRef.current = {
      touchId: t.identifier,
      startX: t.clientX,
      swiped: false,
    };
  };

  const handleWeaponTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const state = weaponSwipeRef.current;
    if (!state || state.swiped) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === state.touchId) {
        const dx = t.clientX - state.startX;
        if (Math.abs(dx) >= 22) {
          state.swiped = true;
          onCycleWeapon();
        }
        break;
      }
    }
  };

  const handleWeaponTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const state = weaponSwipeRef.current;
    if (!state) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === state.touchId) {
        if (!state.swiped) {
          const rect = e.currentTarget.getBoundingClientRect();
          const relX = t.clientX - rect.left;
          onSelectWeapon(relX < rect.width / 2 ? 'sniper' : 'knife');
        }
        weaponSwipeRef.current = null;
        break;
      }
    }
  };

  const handleWeaponTouchCancel = (e: React.TouchEvent<HTMLDivElement>) => {
    e.stopPropagation();
    weaponSwipeRef.current = null;
  };

  const stopTouch = (e: React.TouchEvent) => {
    e.stopPropagation();
  };

  const isKnife = activeWeapon === 'knife';
  const zoomText = zoomLevel === 1 ? '2X' : zoomLevel === 2 ? '4X' : zoomLevel === 3 ? '8X' : 'Zoom';

  return (
    <div className="fixed inset-0 z-15 pointer-events-none select-none">
      {/* Full-screen background look-drag zone (works with any custom / left-handed HUD placement) */}
      <div
        className="fixed inset-0 pointer-events-auto touch-none"
        onTouchStart={handleLookStart}
        onTouchMove={handleLookMove}
        onTouchEnd={handleLookEnd}
        onTouchCancel={handleLookEnd}
      />

      {/* Pause & Scoreboard Cluster */}
      <div
        style={posStyle(layout.topActions)}
        onTouchStart={stopTouch}
        className="fixed flex items-center gap-2 pointer-events-auto"
      >
        <button
          type="button"
          onTouchStart={stopTouch}
          onPointerDown={(e) => {
            e.stopPropagation();
            e.preventDefault();
            onPause();
          }}
          aria-label="Pause"
          className="w-10 h-10 rounded-lg bg-[#0B0F17]/88 border border-white/15 flex items-center justify-center text-slate-100 active:scale-95 touch-manipulation"
        >
          <Pause className="w-4 h-4" />
        </button>
        <button
          type="button"
          onTouchStart={stopTouch}
          onPointerDown={(e) => {
            e.stopPropagation();
            e.preventDefault();
            onScoreboardToggle();
          }}
          aria-label="Scoreboard"
          className="w-10 h-10 rounded-lg bg-[#0B0F17]/88 border border-white/15 flex items-center justify-center text-slate-100 active:scale-95 touch-manipulation"
        >
          <ListOrdered className="w-4 h-4" />
        </button>
      </div>

      {/* Virtual Movement Joystick */}
      <div
        ref={joyRef}
        style={posStyle(layout.joystick)}
        onTouchStart={handleJoyStart}
        onTouchMove={handleJoyMove}
        onTouchEnd={handleJoyEnd}
        onTouchCancel={handleJoyEnd}
        className="fixed w-32 h-32 rounded-full bg-[#0B0F17]/65 border-2 border-white/18 flex items-center justify-center pointer-events-auto touch-none"
      >
        <div
          ref={knobRef}
          className="w-12 h-12 rounded-full bg-[#E5A024]/85 border border-white/30 shadow-lg will-change-transform"
          style={{
            transform: 'translate3d(0px, 0px, 0)',
          }}
        />
      </div>

      {/* Swipeable Weapon Switcher Tab (Slot 1 Sniper <-> Slot 2 Knife) */}
      <div
        style={posStyle(layout.weaponTab)}
        onTouchStart={handleWeaponTouchStart}
        onTouchMove={handleWeaponTouchMove}
        onTouchEnd={handleWeaponTouchEnd}
        onTouchCancel={handleWeaponTouchCancel}
        onClick={(e) => {
          // Mouse/desktop fallback when testing touch HUD on desktop
          if ('ontouchstart' in window) return;
          e.stopPropagation();
          const rect = e.currentTarget.getBoundingClientRect();
          onSelectWeapon(e.clientX - rect.left < rect.width / 2 ? 'sniper' : 'knife');
        }}
        role="group"
        aria-label="Weapon Switcher — Swipe or tap to switch between Sniper and Knife"
        className="fixed w-[206px] rounded-xl bg-[#0B0F17]/90 border border-white/16 p-1 shadow-xl pointer-events-auto touch-none"
      >
        <div className="grid grid-cols-2 gap-1">
          {/* Slot 1: M98 Sniper */}
          <div
            className={`relative rounded-lg px-2 py-1.5 border transition-colors ${
              !isKnife
                ? 'bg-[#E5A024]/20 border-[#E5A024] text-white'
                : 'bg-white/[0.03] border-transparent text-slate-400'
            }`}
          >
            <div className="flex items-center justify-between text-[10px] font-mono-tabular leading-none">
              <span
                className={`font-bold ${!isKnife ? 'text-[#E5A024]' : 'text-slate-500'}`}
              >
                1
              </span>
              <span className="font-bold text-slate-100">
                {reloading ? 'RLD' : `${ammo}/${maxAmmo}`}
              </span>
            </div>
            <div className="mt-1 flex items-center gap-1">
              <Crosshair className={`w-3.5 h-3.5 shrink-0 ${!isKnife ? 'text-[#E5A024]' : 'text-slate-500'}`} />
              <span className="font-display text-[11px] font-bold tracking-wider truncate">
                SNIPER
              </span>
            </div>
            {reloading && (
              <div className="mt-1 h-1 w-full rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-sky-400 transition-all duration-75"
                  style={{ width: `${Math.round(reloadProgress * 100)}%` }}
                />
              </div>
            )}
          </div>

          {/* Slot 2: K-Bar Knife */}
          <div
            className={`relative rounded-lg px-2 py-1.5 border transition-colors ${
              isKnife
                ? 'bg-[#E5A024]/20 border-[#E5A024] text-white'
                : 'bg-white/[0.03] border-transparent text-slate-400'
            }`}
          >
            <div className="flex items-center justify-between text-[10px] font-mono-tabular leading-none">
              <span
                className={`font-bold ${isKnife ? 'text-[#E5A024]' : 'text-slate-500'}`}
              >
                2
              </span>
              <span className={isKnife ? 'text-emerald-300 font-semibold' : 'text-slate-500'}>
                +18%
              </span>
            </div>
            <div className="mt-1 flex items-center gap-1">
              <KnifeSvg className={`w-3.5 h-3.5 shrink-0 ${isKnife ? 'text-[#E5A024]' : 'text-slate-500'}`} />
              <span className="font-display text-[11px] font-bold tracking-wider truncate">
                KNIFE
              </span>
            </div>
          </div>
        </div>
        <div className="mt-0.5 text-center text-[9px] font-mono-tabular tracking-[0.2em] text-slate-400/85 uppercase leading-none">
          ‹ SWIPE TO SWITCH ›
        </div>
      </div>

      {/* Lean Left (Q) */}
      <button
        type="button"
        style={posStyle(layout.leanLeft)}
        onTouchStart={stopTouch}
        onPointerDown={(e) => {
          e.stopPropagation();
          e.preventDefault();
          onLeanToggle(-1);
        }}
        aria-label="Lean Left"
        className={`fixed w-11 h-11 rounded-full border text-xs font-mono-tabular font-bold flex items-center justify-center active:scale-95 pointer-events-auto touch-manipulation ${
          lean === -1
            ? 'bg-[#E5A024] border-white text-slate-950'
            : 'bg-[#0B0F17]/85 border-white/18 text-slate-100'
        }`}
      >
        Q
      </button>

      {/* Lean Right (E) */}
      <button
        type="button"
        style={posStyle(layout.leanRight)}
        onTouchStart={stopTouch}
        onPointerDown={(e) => {
          e.stopPropagation();
          e.preventDefault();
          onLeanToggle(1);
        }}
        aria-label="Lean Right"
        className={`fixed w-11 h-11 rounded-full border text-xs font-mono-tabular font-bold flex items-center justify-center active:scale-95 pointer-events-auto touch-manipulation ${
          lean === 1
            ? 'bg-[#E5A024] border-white text-slate-950'
            : 'bg-[#0B0F17]/85 border-white/18 text-slate-100'
        }`}
      >
        E
      </button>

      {/* Crouch (CRCH) */}
      <button
        type="button"
        style={posStyle(layout.crouch)}
        onTouchStart={stopTouch}
        onPointerDown={(e) => {
          e.stopPropagation();
          e.preventDefault();
          onCrouchToggle();
        }}
        aria-label="Crouch"
        className={`fixed h-11 px-3 rounded-full border text-xs font-mono-tabular font-bold flex items-center justify-center active:scale-95 pointer-events-auto touch-manipulation ${
          crouching
            ? 'bg-[#E5A024] border-white text-slate-950'
            : 'bg-[#0B0F17]/85 border-white/18 text-slate-100'
        }`}
      >
        CRCH
      </button>

      {/* Zoom Cycle */}
      <button
        type="button"
        style={{
          ...posStyle(layout.zoom),
          opacity: isKnife ? layout.zoom.opacity * 0.38 : layout.zoom.opacity,
        }}
        onTouchStart={stopTouch}
        onPointerDown={(e) => {
          e.stopPropagation();
          e.preventDefault();
          if (!isKnife) onZoomCycle();
        }}
        className="fixed min-w-12 h-11 px-3 rounded-full bg-[#0B0F17]/85 border border-white/18 text-xs font-mono-tabular font-bold text-slate-100 flex items-center justify-center gap-1 active:scale-95 pointer-events-auto touch-manipulation"
      >
        <ZoomIn className="w-3.5 h-3.5 text-[#E5A024]" />
        <span>{zoomText}</span>
      </button>

      {/* Reload */}
      <button
        type="button"
        style={{
          ...posStyle(layout.reload),
          opacity: isKnife ? layout.reload.opacity * 0.38 : layout.reload.opacity,
        }}
        onTouchStart={stopTouch}
        onPointerDown={(e) => {
          e.stopPropagation();
          e.preventDefault();
          if (!isKnife) onReload();
        }}
        aria-label="Reload"
        className="fixed w-12 h-12 rounded-full bg-[#0B0F17]/85 border border-white/18 text-slate-100 flex items-center justify-center active:scale-95 pointer-events-auto touch-manipulation"
      >
        <RotateCw className={`w-4 h-4 ${reloading ? 'animate-spin text-sky-400' : ''}`} />
      </button>

      {/* Jump */}
      <button
        type="button"
        style={posStyle(layout.jump)}
        onTouchStart={stopTouch}
        onPointerDown={(e) => {
          e.stopPropagation();
          e.preventDefault();
          onJump();
        }}
        aria-label="Jump"
        className="fixed w-12 h-12 rounded-full bg-[#0B0F17]/85 border border-white/18 text-slate-100 flex items-center justify-center active:scale-95 pointer-events-auto touch-manipulation"
      >
        <ArrowUp className="w-4 h-4" />
      </button>

      {/* Scope / Aim Toggle */}
      <button
        type="button"
        style={{
          ...posStyle(layout.aim),
          opacity: isKnife ? layout.aim.opacity * 0.38 : layout.aim.opacity,
        }}
        onTouchStart={stopTouch}
        onPointerDown={(e) => {
          e.stopPropagation();
          e.preventDefault();
          if (!isKnife) onAimToggle();
        }}
        className={`fixed w-16 h-16 rounded-full border-2 flex flex-col items-center justify-center text-[11px] font-display font-bold active:scale-95 pointer-events-auto touch-manipulation ${
          aiming && !isKnife
            ? 'bg-[#E5A024] border-white text-slate-950'
            : 'bg-[#0B0F17]/88 border-white/22 text-slate-100'
        }`}
      >
        <Crosshair className="w-5 h-5" />
        <span>AIM</span>
      </button>

      {/* Fire / Slash Action Button */}
      <button
        type="button"
        style={posStyle(layout.fire)}
        onTouchStart={stopTouch}
        onPointerDown={(e) => {
          e.stopPropagation();
          e.preventDefault();
          onShoot();
        }}
        className={`fixed w-20 h-20 rounded-full border-2 font-display font-bold text-sm tracking-wider flex flex-col items-center justify-center shadow-xl active:scale-95 pointer-events-auto touch-manipulation ${
          isKnife
            ? 'bg-[#E5A024]/95 active:bg-[#F2AF32] border-amber-100/80 text-slate-950'
            : 'bg-red-600/92 active:bg-red-500 border-red-300/70 text-white'
        }`}
      >
        {isKnife ? (
          <>
            <KnifeSvg className="w-5 h-5 mb-0.5" />
            <span className="text-xs leading-none">SLASH</span>
          </>
        ) : (
          <span>FIRE</span>
        )}
      </button>
    </div>
  );
});
