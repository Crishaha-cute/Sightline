import React, { memo, useRef } from 'react';
import { ArrowUp, Crosshair, ListOrdered, Pause, RotateCw, ZoomIn } from 'lucide-react';
import type { MobileHudItemLayout, MobileHudLayout } from '../shared/mobileHudLayout.ts';
import type { ZoomLevel } from '../shared/types.ts';

interface MobileControlsProps {
  layout: MobileHudLayout;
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

export const MobileControls: React.FC<MobileControlsProps> = memo(({
  layout,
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

  const stopTouch = (e: React.TouchEvent) => {
    e.stopPropagation();
  };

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
          className="w-11 h-11 rounded-lg bg-[#0B0F17]/88 border border-white/15 flex items-center justify-center text-slate-100 active:scale-95 touch-manipulation"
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
          className="w-11 h-11 rounded-lg bg-[#0B0F17]/88 border border-white/15 flex items-center justify-center text-slate-100 active:scale-95 touch-manipulation"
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
        style={posStyle(layout.zoom)}
        onTouchStart={stopTouch}
        onPointerDown={(e) => {
          e.stopPropagation();
          e.preventDefault();
          onZoomCycle();
        }}
        className="fixed min-w-12 h-12 px-3 rounded-full bg-[#0B0F17]/85 border border-white/18 text-xs font-mono-tabular font-bold text-slate-100 flex items-center justify-center gap-1 active:scale-95 pointer-events-auto touch-manipulation"
      >
        <ZoomIn className="w-3.5 h-3.5 text-[#E5A024]" />
        <span>{zoomText}</span>
      </button>

      {/* Reload */}
      <button
        type="button"
        style={posStyle(layout.reload)}
        onTouchStart={stopTouch}
        onPointerDown={(e) => {
          e.stopPropagation();
          e.preventDefault();
          onReload();
        }}
        aria-label="Reload"
        className="fixed w-12 h-12 rounded-full bg-[#0B0F17]/85 border border-white/18 text-slate-100 flex items-center justify-center active:scale-95 pointer-events-auto touch-manipulation"
      >
        <RotateCw className="w-4 h-4" />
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
        style={posStyle(layout.aim)}
        onTouchStart={stopTouch}
        onPointerDown={(e) => {
          e.stopPropagation();
          e.preventDefault();
          onAimToggle();
        }}
        className={`fixed w-16 h-16 rounded-full border-2 flex flex-col items-center justify-center text-[11px] font-display font-bold active:scale-95 pointer-events-auto touch-manipulation ${
          aiming
            ? 'bg-[#E5A024] border-white text-slate-950'
            : 'bg-[#0B0F17]/88 border-white/22 text-slate-100'
        }`}
      >
        <Crosshair className="w-5 h-5" />
        <span>AIM</span>
      </button>

      {/* Shoot Button */}
      <button
        type="button"
        style={posStyle(layout.fire)}
        onTouchStart={stopTouch}
        onPointerDown={(e) => {
          e.stopPropagation();
          e.preventDefault();
          onShoot();
        }}
        className="fixed w-20 h-20 rounded-full bg-red-600/92 active:bg-red-500 border-2 border-red-300/70 text-white font-display font-bold text-sm tracking-wider flex items-center justify-center shadow-xl active:scale-95 pointer-events-auto touch-manipulation"
      >
        FIRE
      </button>
    </div>
  );
});
