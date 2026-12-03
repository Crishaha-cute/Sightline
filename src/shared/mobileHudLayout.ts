export type MobileHudControlId =
  | 'joystick'
  | 'fire'
  | 'aim'
  | 'zoom'
  | 'reload'
  | 'jump'
  | 'crouch'
  | 'leanLeft'
  | 'leanRight'
  | 'topActions';

export interface MobileHudItemLayout {
  x: number; // viewport % (5..95)
  y: number; // viewport % (8..92)
  scale: number; // 0.65..1.5
  opacity: number; // 0.35..1.0
}

export type MobileHudLayout = Record<MobileHudControlId, MobileHudItemLayout>;

export type MobileHudPresetId = 'default' | 'claw' | 'leftHanded';

export const MOBILE_HUD_LABELS: Record<MobileHudControlId, string> = {
  joystick: 'Move Joystick',
  fire: 'Fire Button',
  aim: 'Scope / Aim',
  zoom: 'Zoom Cycle',
  reload: 'Reload',
  jump: 'Jump',
  crouch: 'Crouch (CRCH)',
  leanLeft: 'Lean Left (Q)',
  leanRight: 'Lean Right (E)',
  topActions: 'Pause & Scores',
};

export const MOBILE_HUD_PRESETS: Record<MobileHudPresetId, MobileHudLayout> = {
  default: {
    topActions: { x: 10, y: 10, scale: 1, opacity: 0.92 },
    joystick: { x: 14, y: 78, scale: 1, opacity: 0.85 },
    fire: { x: 89, y: 80, scale: 1, opacity: 0.95 },
    aim: { x: 75, y: 81, scale: 1, opacity: 0.92 },
    jump: { x: 91, y: 58, scale: 1, opacity: 0.9 },
    reload: { x: 81, y: 58, scale: 1, opacity: 0.9 },
    zoom: { x: 70, y: 58, scale: 1, opacity: 0.9 },
    crouch: { x: 90, y: 40, scale: 1, opacity: 0.9 },
    leanRight: { x: 80, y: 40, scale: 1, opacity: 0.9 },
    leanLeft: { x: 71, y: 40, scale: 1, opacity: 0.9 },
  },
  claw: {
    topActions: { x: 50, y: 12, scale: 0.9, opacity: 0.85 },
    joystick: { x: 14, y: 77, scale: 1, opacity: 0.85 },
    fire: { x: 13, y: 24, scale: 1.05, opacity: 0.95 },
    aim: { x: 87, y: 24, scale: 1.05, opacity: 0.95 },
    leanLeft: { x: 25, y: 24, scale: 0.95, opacity: 0.9 },
    leanRight: { x: 35, y: 24, scale: 0.95, opacity: 0.9 },
    zoom: { x: 75, y: 24, scale: 0.95, opacity: 0.9 },
    jump: { x: 89, y: 66, scale: 1, opacity: 0.9 },
    crouch: { x: 89, y: 83, scale: 1, opacity: 0.9 },
    reload: { x: 77, y: 78, scale: 0.95, opacity: 0.9 },
  },
  leftHanded: {
    topActions: { x: 90, y: 10, scale: 1, opacity: 0.92 },
    joystick: { x: 86, y: 78, scale: 1, opacity: 0.85 },
    fire: { x: 11, y: 80, scale: 1, opacity: 0.95 },
    aim: { x: 25, y: 81, scale: 1, opacity: 0.92 },
    jump: { x: 9, y: 58, scale: 1, opacity: 0.9 },
    reload: { x: 19, y: 58, scale: 1, opacity: 0.9 },
    zoom: { x: 30, y: 58, scale: 1, opacity: 0.9 },
    crouch: { x: 10, y: 40, scale: 1, opacity: 0.9 },
    leanLeft: { x: 20, y: 40, scale: 1, opacity: 0.9 },
    leanRight: { x: 29, y: 40, scale: 1, opacity: 0.9 },
  },
};

export const DEFAULT_MOBILE_HUD_LAYOUT: MobileHudLayout = MOBILE_HUD_PRESETS.default;

const STORAGE_KEY = 'sightline_mobile_hud_layout_v1';

const ALL_CONTROL_IDS: MobileHudControlId[] = [
  'joystick',
  'fire',
  'aim',
  'zoom',
  'reload',
  'jump',
  'crouch',
  'leanLeft',
  'leanRight',
  'topActions',
];

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function cloneMobileHudLayout(layout: MobileHudLayout): MobileHudLayout {
  const out = {} as MobileHudLayout;
  for (const id of ALL_CONTROL_IDS) {
    const item = layout[id] ?? DEFAULT_MOBILE_HUD_LAYOUT[id];
    out[id] = {
      x: clamp(Number.isFinite(item.x) ? item.x : DEFAULT_MOBILE_HUD_LAYOUT[id].x, 5, 95),
      y: clamp(Number.isFinite(item.y) ? item.y : DEFAULT_MOBILE_HUD_LAYOUT[id].y, 8, 92),
      scale: clamp(Number.isFinite(item.scale) ? item.scale : 1, 0.65, 1.5),
      opacity: clamp(Number.isFinite(item.opacity) ? item.opacity : 0.9, 0.35, 1),
    };
  }
  return out;
}

export function loadMobileHudLayout(): MobileHudLayout {
  if (typeof window === 'undefined') return cloneMobileHudLayout(DEFAULT_MOBILE_HUD_LAYOUT);
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return cloneMobileHudLayout(DEFAULT_MOBILE_HUD_LAYOUT);
    const parsed = JSON.parse(raw) as Partial<MobileHudLayout>;
    const merged = {} as MobileHudLayout;
    for (const id of ALL_CONTROL_IDS) {
      const def = DEFAULT_MOBILE_HUD_LAYOUT[id];
      const item = parsed?.[id];
      merged[id] = {
        x: clamp(typeof item?.x === 'number' ? item.x : def.x, 5, 95),
        y: clamp(typeof item?.y === 'number' ? item.y : def.y, 8, 92),
        scale: clamp(typeof item?.scale === 'number' ? item.scale : def.scale, 0.65, 1.5),
        opacity: clamp(typeof item?.opacity === 'number' ? item.opacity : def.opacity, 0.35, 1),
      };
    }
    return merged;
  } catch {
    return cloneMobileHudLayout(DEFAULT_MOBILE_HUD_LAYOUT);
  }
}

export function saveMobileHudLayout(layout: MobileHudLayout): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cloneMobileHudLayout(layout)));
  } catch {
    // Ignore storage quota / private-mode errors gracefully
  }
}
