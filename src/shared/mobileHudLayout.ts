export type MobileHudControlId =
  | 'joystick'
  | 'weaponTab'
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
  weaponTab: 'Weapon Switcher (Swipe)',
  fire: 'Fire / Slash',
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
    topActions: { x: 8, y: 11, scale: 0.95, opacity: 0.92 },
    leanLeft: { x: 8, y: 38, scale: 0.95, opacity: 0.88 },
    leanRight: { x: 17, y: 38, scale: 0.95, opacity: 0.88 },
    joystick: { x: 13, y: 74, scale: 0.95, opacity: 0.85 },
    weaponTab: { x: 50, y: 75, scale: 1, opacity: 0.94 },
    fire: { x: 89, y: 76, scale: 0.95, opacity: 0.95 },
    aim: { x: 75, y: 78, scale: 0.95, opacity: 0.92 },
    jump: { x: 91, y: 49, scale: 0.95, opacity: 0.9 },
    crouch: { x: 81, y: 52, scale: 0.95, opacity: 0.9 },
    reload: { x: 72, y: 54, scale: 0.95, opacity: 0.9 },
    zoom: { x: 88, y: 27, scale: 0.92, opacity: 0.9 },
  },
  claw: {
    topActions: { x: 8, y: 11, scale: 0.9, opacity: 0.88 },
    fire: { x: 13, y: 28, scale: 1.0, opacity: 0.95 },
    leanLeft: { x: 25, y: 26, scale: 0.92, opacity: 0.9 },
    leanRight: { x: 34, y: 26, scale: 0.92, opacity: 0.9 },
    joystick: { x: 13, y: 75, scale: 0.95, opacity: 0.85 },
    weaponTab: { x: 50, y: 75, scale: 1, opacity: 0.94 },
    aim: { x: 87, y: 26, scale: 1.0, opacity: 0.95 },
    zoom: { x: 75, y: 26, scale: 0.92, opacity: 0.9 },
    jump: { x: 90, y: 56, scale: 0.95, opacity: 0.9 },
    crouch: { x: 90, y: 78, scale: 0.95, opacity: 0.9 },
    reload: { x: 78, y: 72, scale: 0.95, opacity: 0.9 },
  },
  leftHanded: {
    topActions: { x: 92, y: 11, scale: 0.95, opacity: 0.92 },
    leanLeft: { x: 83, y: 38, scale: 0.95, opacity: 0.88 },
    leanRight: { x: 92, y: 38, scale: 0.95, opacity: 0.88 },
    joystick: { x: 87, y: 74, scale: 0.95, opacity: 0.85 },
    weaponTab: { x: 50, y: 75, scale: 1, opacity: 0.94 },
    fire: { x: 11, y: 76, scale: 0.95, opacity: 0.95 },
    aim: { x: 25, y: 78, scale: 0.95, opacity: 0.92 },
    jump: { x: 9, y: 49, scale: 0.95, opacity: 0.9 },
    crouch: { x: 19, y: 52, scale: 0.95, opacity: 0.9 },
    reload: { x: 28, y: 54, scale: 0.95, opacity: 0.9 },
    zoom: { x: 12, y: 27, scale: 0.92, opacity: 0.9 },
  },
};

export const DEFAULT_MOBILE_HUD_LAYOUT: MobileHudLayout = MOBILE_HUD_PRESETS.default;

const STORAGE_KEY = 'sightline_mobile_hud_layout_v2';

const ALL_CONTROL_IDS: MobileHudControlId[] = [
  'joystick',
  'weaponTab',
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
