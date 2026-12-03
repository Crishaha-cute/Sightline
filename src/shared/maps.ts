import type { MapId, Vec3 } from './types.ts';

export type BlockMaterial =
  | 'concrete'
  | 'concrete_dark'
  | 'metal_red'
  | 'metal_blue'
  | 'metal_olive'
  | 'metal_steel'
  | 'wood'
  | 'sandstone'
  | 'rock'
  | 'sandbag'
  | 'solar';

export type RampDirection = '+x' | '-x' | '+z' | '-z';

export interface MapBlock {
  id: string;
  x: number;
  y: number; // bottom Y coordinate
  z: number;
  w: number; // width along X
  h: number; // height along Y
  d: number; // depth along Z
  material: BlockMaterial;
  kind: 'building' | 'parapet' | 'wall' | 'container' | 'pillar' | 'ramp' | 'rock' | 'bridge' | 'deck' | 'solar_panel';
  rampDir?: RampDirection;
  castShadow?: boolean;
}

export interface MapTree {
  x: number;
  z: number;
  scale: number;
  trunkRadius: number;
  trunkHeight: number;
  tint: number;
}

export interface MapRockProp {
  x: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  rotY: number;
  tint: number;
  solid: boolean;
}

export interface SpawnPoint {
  x: number;
  y: number;
  z: number;
  yaw: number;
  label: string;
}

export interface VantageZonePoint {
  x: number;
  y: number;
  z: number;
  radius: number;
  label: string;
}

export interface MapDefinition {
  id: MapId;
  name: string;
  subtitle: string;
  description: string;
  playableHalfSize: number;
  worldHalfSize: number;
  skyTopColor: number;
  skyHorizonColor: number;
  fogColor: number;
  fogNear: number;
  fogFar: number;
  sunColor: number;
  sunIntensity: number;
  sunPosition: Vec3;
  hemiSkyColor: number;
  hemiGroundColor: number;
  hemiIntensity: number;
  groundBaseColor: string;
  groundAccentColor: string;
  groundType: 'alpine' | 'desert';
  blocks: MapBlock[];
  trees: MapTree[];
  rocks: MapRockProp[];
  spawns: SpawnPoint[];
  vantageZones: VantageZonePoint[];
  menuCameraOrbit: {
    center: Vec3;
    radius: number;
    height: number;
    speed: number;
  };
}

/**
 * Deterministic terrain elevation function shared between server physics and client mesh.
 * Architectural zones remain level near y = 0 so buildings and ramps sit seamlessly flush.
 */
export function groundHeightAt(mapId: MapId, x: number, z: number): number {
  const distFromCenter = Math.hypot(x, z);

  // Keep central arena plateau smooth for precise footsteps & building foundations
  if (distFromCenter < 56) {
    if (mapId === 'outpost_ridge') {
      const gentle =
        Math.sin(x * 0.045) * Math.cos(z * 0.045) * 0.35 * Math.max(0, (distFromCenter - 28) / 28);
      return Math.max(0, gentle);
    }
    return 0;
  }

  // Smoothly rise into natural perimeter hills / canyon cliffs outside playable border
  const rimT = Math.min(1, (distFromCenter - 56) / 48);
  const smoothRim = rimT * rimT * (3 - 2 * rimT);

  if (mapId === 'outpost_ridge') {
    const ridgeNoise =
      Math.sin(x * 0.06 + 0.7) * Math.cos(z * 0.055) * 6.5 +
      Math.sin((x + z) * 0.09) * 3.2 +
      Math.cos((x - z) * 0.04) * 4.0;
    return smoothRim * 22 + Math.max(0, ridgeNoise) * smoothRim;
  }

  // Mesa Foundry: stepped canyon cliffs around perimeter
  const canyonNoise =
    Math.sin(x * 0.05) * Math.cos(z * 0.05 + 1.2) * 5.0 +
    Math.cos(x * 0.11 - z * 0.08) * 2.5;
  const raw = smoothRim * 25 + canyonNoise * smoothRim;
  // Subtle mesa terracing
  return Math.max(0, Math.floor(raw / 3.5) * 3.5 + (raw % 3.5) * 0.45);
}

// Helper to build a multi-part sniper building with rooftop parapets and access ramp
function makeBuildingWithRooftop(opts: {
  id: string;
  x: number;
  z: number;
  w: number;
  h: number;
  d: number;
  material: BlockMaterial;
  trimMaterial: BlockMaterial;
  rampSide: 'north' | 'south' | 'east' | 'west';
  rampLength?: number;
  hasCoverBox?: boolean;
}): MapBlock[] {
  const { id, x, z, w, h, d, material, trimMaterial, rampSide } = opts;
  const rampLen = opts.rampLength ?? Math.max(8, h * 2.1);
  const rampWidth = 3.2;
  const blocks: MapBlock[] = [];

  // Main structure body
  blocks.push({
    id: `${id}_body`,
    x,
    y: 0,
    z,
    w,
    h,
    d,
    material,
    kind: 'building',
    castShadow: true,
  });

  // Rooftop low parapet walls (waist-high sniper cover with gap at ramp entry)
  const pH = 1.05;
  const pT = 0.45;
  const gap = rampWidth + 0.6;

  // North parapet (-z)
  if (rampSide !== 'north') {
    blocks.push({
      id: `${id}_p_n`,
      x,
      y: h,
      z: z - d / 2 + pT / 2,
      w,
      h: pH,
      d: pT,
      material: trimMaterial,
      kind: 'parapet',
    });
  } else {
    const segW = (w - gap) / 2;
    if (segW > 0.6) {
      blocks.push({
        id: `${id}_p_nl`,
        x: x - w / 2 + segW / 2,
        y: h,
        z: z - d / 2 + pT / 2,
        w: segW,
        h: pH,
        d: pT,
        material: trimMaterial,
        kind: 'parapet',
      });
      blocks.push({
        id: `${id}_p_nr`,
        x: x + w / 2 - segW / 2,
        y: h,
        z: z - d / 2 + pT / 2,
        w: segW,
        h: pH,
        d: pT,
        material: trimMaterial,
        kind: 'parapet',
      });
    }
  }

  // South parapet (+z)
  if (rampSide !== 'south') {
    blocks.push({
      id: `${id}_p_s`,
      x,
      y: h,
      z: z + d / 2 - pT / 2,
      w,
      h: pH,
      d: pT,
      material: trimMaterial,
      kind: 'parapet',
    });
  } else {
    const segW = (w - gap) / 2;
    if (segW > 0.6) {
      blocks.push({
        id: `${id}_p_sl`,
        x: x - w / 2 + segW / 2,
        y: h,
        z: z + d / 2 - pT / 2,
        w: segW,
        h: pH,
        d: pT,
        material: trimMaterial,
        kind: 'parapet',
      });
      blocks.push({
        id: `${id}_p_sr`,
        x: x + w / 2 - segW / 2,
        y: h,
        z: z + d / 2 - pT / 2,
        w: segW,
        h: pH,
        d: pT,
        material: trimMaterial,
        kind: 'parapet',
      });
    }
  }

  // West parapet (-x)
  if (rampSide !== 'west') {
    blocks.push({
      id: `${id}_p_w`,
      x: x - w / 2 + pT / 2,
      y: h,
      z,
      w: pT,
      h: pH,
      d: d - pT * 2,
      material: trimMaterial,
      kind: 'parapet',
    });
  } else {
    const segD = (d - gap) / 2;
    if (segD > 0.6) {
      blocks.push({
        id: `${id}_p_wn`,
        x: x - w / 2 + pT / 2,
        y: h,
        z: z - d / 2 + segD / 2,
        w: pT,
        h: pH,
        d: segD,
        material: trimMaterial,
        kind: 'parapet',
      });
      blocks.push({
        id: `${id}_p_ws`,
        x: x - w / 2 + pT / 2,
        y: h,
        z: z + d / 2 - segD / 2,
        w: pT,
        h: pH,
        d: segD,
        material: trimMaterial,
        kind: 'parapet',
      });
    }
  }

  // East parapet (+x)
  if (rampSide !== 'east') {
    blocks.push({
      id: `${id}_p_e`,
      x: x + w / 2 - pT / 2,
      y: h,
      z,
      w: pT,
      h: pH,
      d: d - pT * 2,
      material: trimMaterial,
      kind: 'parapet',
    });
  } else {
    const segD = (d - gap) / 2;
    if (segD > 0.6) {
      blocks.push({
        id: `${id}_p_en`,
        x: x + w / 2 - pT / 2,
        y: h,
        z: z - d / 2 + segD / 2,
        w: pT,
        h: pH,
        d: segD,
        material: trimMaterial,
        kind: 'parapet',
      });
      blocks.push({
        id: `${id}_p_es`,
        x: x + w / 2 - pT / 2,
        y: h,
        z: z + d / 2 - segD / 2,
        w: pT,
        h: pH,
        d: segD,
        material: trimMaterial,
        kind: 'parapet',
      });
    }
  }

  // Rooftop HVAC / sniper cover box
  if (opts.hasCoverBox !== false) {
    blocks.push({
      id: `${id}_hvac`,
      x: x + (rampSide === 'east' ? -w * 0.22 : w * 0.22),
      y: h,
      z: z + (rampSide === 'south' ? -d * 0.22 : d * 0.22),
      w: 2.2,
      h: 1.55,
      d: 2.0,
      material: 'metal_steel',
      kind: 'wall',
    });
  }

  // Accessible ramp leading up to rooftop
  if (rampSide === 'south') {
    blocks.push({
      id: `${id}_ramp`,
      x,
      y: 0,
      z: z + d / 2 + rampLen / 2,
      w: rampWidth,
      h,
      d: rampLen,
      material: 'metal_steel',
      kind: 'ramp',
      rampDir: '-z', // climbs as Z decreases toward building
    });
  } else if (rampSide === 'north') {
    blocks.push({
      id: `${id}_ramp`,
      x,
      y: 0,
      z: z - d / 2 - rampLen / 2,
      w: rampWidth,
      h,
      d: rampLen,
      material: 'metal_steel',
      kind: 'ramp',
      rampDir: '+z', // climbs as Z increases toward building
    });
  } else if (rampSide === 'east') {
    blocks.push({
      id: `${id}_ramp`,
      x: x + w / 2 + rampLen / 2,
      y: 0,
      z,
      w: rampLen,
      h,
      d: rampWidth,
      material: 'metal_steel',
      kind: 'ramp',
      rampDir: '-x',
    });
  } else {
    blocks.push({
      id: `${id}_ramp`,
      x: x - w / 2 - rampLen / 2,
      y: 0,
      z,
      w: rampLen,
      h,
      d: rampWidth,
      material: 'metal_steel',
      kind: 'ramp',
      rampDir: '+x',
    });
  }

  return blocks;
}

// Deterministic pseudo-random helper for placing natural trees & boulders cleanly
function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function overlapsAnyBlock(x: number, z: number, pad: number, blocks: MapBlock[]): boolean {
  for (const b of blocks) {
    if (
      x > b.x - b.w / 2 - pad &&
      x < b.x + b.w / 2 + pad &&
      z > b.z - b.d / 2 - pad &&
      z < b.z + b.d / 2 + pad
    ) {
      return true;
    }
  }
  return false;
}

function buildAlpineRidge(): MapDefinition {
  const blocks: MapBlock[] = [];

  // 1. Central Overwatch Comms Tower (elevated two-tier perch with dual access ramps)
  blocks.push(
    // Support pillars
    { id: 'tower_p1', x: -4.2, y: 0, z: -4.2, w: 1.4, h: 6.2, d: 1.4, material: 'concrete_dark', kind: 'pillar' },
    { id: 'tower_p2', x: 4.2, y: 0, z: -4.2, w: 1.4, h: 6.2, d: 1.4, material: 'concrete_dark', kind: 'pillar' },
    { id: 'tower_p3', x: -4.2, y: 0, z: 4.2, w: 1.4, h: 6.2, d: 1.4, material: 'concrete_dark', kind: 'pillar' },
    { id: 'tower_p4', x: 4.2, y: 0, z: 4.2, w: 1.4, h: 6.2, d: 1.4, material: 'concrete_dark', kind: 'pillar' },
    // Lower bunker core under tower
    { id: 'tower_core', x: 0, y: 0, z: 0, w: 3.6, h: 2.8, d: 3.6, material: 'concrete', kind: 'wall' },
    // Elevated deck
    { id: 'tower_deck', x: 0, y: 5.5, z: 0, w: 10.6, h: 0.7, d: 10.6, material: 'metal_steel', kind: 'deck' },
    // Tower deck cover walls (leaving gaps on East/West for ramps)
    { id: 'tower_rail_n', x: 0, y: 6.2, z: -5.05, w: 10.2, h: 1.1, d: 0.4, material: 'concrete_dark', kind: 'parapet' },
    { id: 'tower_rail_s', x: 0, y: 6.2, z: 5.05, w: 10.2, h: 1.1, d: 0.4, material: 'concrete_dark', kind: 'parapet' },
    { id: 'tower_cover_c', x: 0, y: 6.2, z: 0, w: 2.0, h: 2.0, d: 2.0, material: 'metal_olive', kind: 'wall' },
    // Two long steel ramps up to the central tower (East and West)
    { id: 'tower_ramp_e', x: 11.8, y: 0, z: 0, w: 13.0, h: 6.2, d: 3.0, material: 'metal_steel', kind: 'ramp', rampDir: '-x' },
    { id: 'tower_ramp_w', x: -11.8, y: 0, z: 0, w: 13.0, h: 6.2, d: 3.0, material: 'metal_steel', kind: 'ramp', rampDir: '+x' },
  );

  // 2. Four corner multi-story Sniper Outpost Buildings with accessible rooftops
  blocks.push(
    ...makeBuildingWithRooftop({
      id: 'bldg_nw',
      x: -34,
      z: -32,
      w: 14,
      h: 5.0,
      d: 12,
      material: 'concrete',
      trimMaterial: 'concrete_dark',
      rampSide: 'south',
    }),
    ...makeBuildingWithRooftop({
      id: 'bldg_ne',
      x: 34,
      z: -32,
      w: 12,
      h: 5.6,
      d: 14,
      material: 'concrete',
      trimMaterial: 'concrete_dark',
      rampSide: 'west',
    }),
    ...makeBuildingWithRooftop({
      id: 'bldg_sw',
      x: -34,
      z: 32,
      w: 12,
      h: 5.6,
      d: 14,
      material: 'concrete',
      trimMaterial: 'concrete_dark',
      rampSide: 'east',
    }),
    ...makeBuildingWithRooftop({
      id: 'bldg_se',
      x: 34,
      z: 32,
      w: 14,
      h: 5.0,
      d: 12,
      material: 'concrete',
      trimMaterial: 'concrete_dark',
      rampSide: 'north',
    }),
  );

  // 3. Two mid-flank Radar Bunkers (North and South) with accessible low rooftops
  blocks.push(
    ...makeBuildingWithRooftop({
      id: 'bunker_n',
      x: 0,
      z: -42,
      w: 14,
      h: 3.8,
      d: 8,
      material: 'concrete_dark',
      trimMaterial: 'metal_olive',
      rampSide: 'east',
    }),
    ...makeBuildingWithRooftop({
      id: 'bunker_s',
      x: 0,
      z: 42,
      w: 14,
      h: 3.8,
      d: 8,
      material: 'concrete_dark',
      trimMaterial: 'metal_olive',
      rampSide: 'west',
    }),
  );

  // 4. Shipping containers & tactical sightline breakers across mid-field
  blocks.push(
    { id: 'cont_1', x: -20, y: 0, z: -15, w: 7.4, h: 3.1, d: 3.0, material: 'metal_red', kind: 'container' },
    { id: 'cont_2', x: 20, y: 0, z: 15, w: 7.4, h: 3.1, d: 3.0, material: 'metal_blue', kind: 'container' },
    { id: 'cont_3', x: -21, y: 0, z: 16, w: 3.0, h: 3.1, d: 7.4, material: 'metal_olive', kind: 'container' },
    { id: 'cont_4', x: 21, y: 0, z: -16, w: 3.0, h: 3.1, d: 7.4, material: 'metal_red', kind: 'container' },
    { id: 'cont_5', x: -46, y: 0, z: 0, w: 3.2, h: 3.1, d: 8.0, material: 'metal_blue', kind: 'container' },
    { id: 'cont_6', x: 46, y: 0, z: 0, w: 3.2, h: 3.1, d: 8.0, material: 'metal_olive', kind: 'container' },
  );

  // 5. Concrete tactical walls & sandbag cover barriers
  blocks.push(
    { id: 'wall_n1', x: -12, y: 0, z: -26, w: 8.5, h: 2.3, d: 0.9, material: 'concrete', kind: 'wall' },
    { id: 'wall_n2', x: 12, y: 0, z: -26, w: 8.5, h: 2.3, d: 0.9, material: 'concrete', kind: 'wall' },
    { id: 'wall_s1', x: -12, y: 0, z: 26, w: 8.5, h: 2.3, d: 0.9, material: 'concrete', kind: 'wall' },
    { id: 'wall_s2', x: 12, y: 0, z: 26, w: 8.5, h: 2.3, d: 0.9, material: 'concrete', kind: 'wall' },
    { id: 'wall_w1', x: -34, y: 0, z: -8, w: 0.9, h: 2.2, d: 7.5, material: 'sandbag', kind: 'wall' },
    { id: 'wall_w2', x: -34, y: 0, z: 8, w: 0.9, h: 2.2, d: 7.5, material: 'sandbag', kind: 'wall' },
    { id: 'wall_e1', x: 34, y: 0, z: -8, w: 0.9, h: 2.2, d: 7.5, material: 'sandbag', kind: 'wall' },
    { id: 'wall_e2', x: 34, y: 0, z: 8, w: 0.9, h: 2.2, d: 7.5, material: 'sandbag', kind: 'wall' },
    // Low sniper cover barricades near center lanes
    { id: 'bar_1', x: 0, y: 0, z: -17, w: 6.0, h: 1.4, d: 1.0, material: 'sandbag', kind: 'wall' },
    { id: 'bar_2', x: 0, y: 0, z: 17, w: 6.0, h: 1.4, d: 1.0, material: 'sandbag', kind: 'wall' },
  );

  // 6. Generate pine trees (inside arena cover groves + dense surrounding perimeter forest)
  const rng = seededRandom(42071);
  const trees: MapTree[] = [];

  // Tactical interior tree clusters (breaking sightlines without blocking ramps)
  const interiorSpots: Array<[number, number]> = [
    [-14, -46], [15, -46], [-15, 46], [14, 46],
    [-48, -16], [-48, 16], [48, -16], [48, 16],
    [-25, -2], [25, 2], [-8, -32], [8, 32],
    [-44, -44], [44, -44], [-44, 44], [44, 44],
    [-24, -44], [24, 44], [26, -44], [-26, 44],
  ];

  for (const [tx, tz] of interiorSpots) {
    if (!overlapsAnyBlock(tx, tz, 3.0, blocks)) {
      trees.push({
        x: tx,
        z: tz,
        scale: 0.92 + rng() * 0.35,
        trunkRadius: 0.45,
        trunkHeight: 5.5,
        tint: 0.85 + rng() * 0.3,
      });
    }
  }

  // Dense natural forest ring outside playable perimeter (r = 62..118)
  for (let i = 0; i < 110; i++) {
    const angle = (i / 110) * Math.PI * 2 + (rng() - 0.5) * 0.08;
    const radius = 61 + rng() * 54;
    const tx = Math.cos(angle) * radius;
    const tz = Math.sin(angle) * radius;
    trees.push({
      x: tx,
      z: tz,
      scale: 1.0 + rng() * 0.65,
      trunkRadius: 0.55,
      trunkHeight: 6.5,
      tint: 0.78 + rng() * 0.35,
    });
  }

  // 7. Natural boulders inside & around perimeter
  const rocks: MapRockProp[] = [];
  const rockCoords: Array<[number, number, number]> = [
    [-10, 12, 2.2], [10, -12, 2.2], [-28, -20, 2.5], [28, 20, 2.5],
    [-40, -14, 2.4], [40, 14, 2.4], [-18, 38, 2.3], [18, -38, 2.3],
  ];
  for (const [rx, rz, sc] of rockCoords) {
    if (!overlapsAnyBlock(rx, rz, 2.5, blocks)) {
      rocks.push({
        x: rx,
        z: rz,
        sx: sc * (0.9 + rng() * 0.35),
        sy: sc * (0.72 + rng() * 0.3),
        sz: sc * (0.85 + rng() * 0.35),
        rotY: rng() * Math.PI * 2,
        tint: 0.85 + rng() * 0.25,
        solid: true,
      });
      // Add matching collision block for tactical rock cover
      blocks.push({
        id: `rock_col_${rocks.length}`,
        x: rx,
        y: 0,
        z: rz,
        w: sc * 1.45,
        h: sc * 1.15,
        d: sc * 1.45,
        material: 'rock',
        kind: 'rock',
      });
    }
  }

  // Perimeter boulders
  for (let i = 0; i < 42; i++) {
    const angle = (i / 42) * Math.PI * 2 + (rng() - 0.5) * 0.1;
    const radius = 59 + rng() * 26;
    const sc = 2.6 + rng() * 3.8;
    rocks.push({
      x: Math.cos(angle) * radius,
      z: Math.sin(angle) * radius,
      sx: sc * (0.9 + rng() * 0.4),
      sy: sc * (0.65 + rng() * 0.45),
      sz: sc * (0.9 + rng() * 0.4),
      rotY: rng() * Math.PI * 2,
      tint: 0.8 + rng() * 0.3,
      solid: false,
    });
  }

  const spawns: SpawnPoint[] = [
    { x: -48, y: 0, z: -48, yaw: Math.PI * 0.25, label: 'NW Ridge' },
    { x: 48, y: 0, z: -48, yaw: -Math.PI * 0.25, label: 'NE Ridge' },
    { x: -48, y: 0, z: 48, yaw: Math.PI * 0.75, label: 'SW Timber' },
    { x: 48, y: 0, z: 48, yaw: -Math.PI * 0.75, label: 'SE Timber' },
    { x: -34, y: 5.05, z: -32, yaw: Math.PI * 0.25, label: 'NW Rooftop' },
    { x: 34, y: 5.65, z: -32, yaw: -Math.PI * 0.25, label: 'NE Rooftop' },
    { x: -34, y: 5.65, z: 32, yaw: Math.PI * 0.75, label: 'SW Rooftop' },
    { x: 34, y: 5.05, z: 32, yaw: -Math.PI * 0.75, label: 'SE Rooftop' },
    { x: 0, y: 3.85, z: -42, yaw: 0, label: 'North Bunker' },
    { x: 0, y: 3.85, z: 42, yaw: Math.PI, label: 'South Bunker' },
    { x: -50, y: 0, z: 10, yaw: Math.PI * 0.5, label: 'West Flank' },
    { x: 50, y: 0, z: -10, yaw: -Math.PI * 0.5, label: 'East Flank' },
  ];

  return {
    id: 'outpost_ridge',
    name: 'Alpine Ridge',
    subtitle: 'Mountain Radar Outpost',
    description:
      'Elevated watchtower perch surrounded by four concrete radar roofs, cargo corridors, and alpine timber.',
    playableHalfSize: 56,
    worldHalfSize: 155,
    skyTopColor: 0x26446b,
    skyHorizonColor: 0x9bb7ce,
    fogColor: 0x8da9c0,
    fogNear: 55,
    fogFar: 220,
    sunColor: 0xffe4b8,
    sunIntensity: 2.35,
    sunPosition: { x: 68, y: 84, z: 42 },
    hemiSkyColor: 0x8db6e0,
    hemiGroundColor: 0x3a4838,
    hemiIntensity: 0.95,
    groundBaseColor: '#4a5743',
    groundAccentColor: '#666353',
    groundType: 'alpine',
    blocks,
    trees,
    rocks,
    spawns,
    vantageZones: [
      { x: 0, y: 6.2, z: 0, radius: 6.2, label: 'Central Comms Tower' },
      { x: 0, y: 3.8, z: -42, radius: 6.2, label: 'North Radar Bunker' },
      { x: 0, y: 3.8, z: 42, radius: 6.2, label: 'South Radar Bunker' },
      { x: -34, y: 5.0, z: -32, radius: 6.5, label: 'NW Outpost Roof' },
      { x: 34, y: 5.0, z: 32, radius: 6.5, label: 'SE Outpost Roof' },
    ],
    menuCameraOrbit: {
      center: { x: 0, y: 5, z: 0 },
      radius: 44,
      height: 19,
      speed: 0.085,
    },
  };
}

function buildMesaFoundry(): MapDefinition {
  const blocks: MapBlock[] = [];

  // 1. Twin Central Overwatch Silos connected by an elevated Steel Catwalk Bridge
  blocks.push(
    // West Silo Deck & Base
    { id: 'silo_w', x: -15, y: 0, z: 0, w: 10, h: 6.0, d: 10, material: 'sandstone', kind: 'building' },
    { id: 'silo_w_pn', x: -15, y: 6.0, z: -4.75, w: 10, h: 1.05, d: 0.5, material: 'concrete_dark', kind: 'parapet' },
    { id: 'silo_w_ps', x: -15, y: 6.0, z: 4.75, w: 10, h: 1.05, d: 0.5, material: 'concrete_dark', kind: 'parapet' },
    { id: 'silo_w_ramp', x: -26.5, y: 0, z: 0, w: 13.0, h: 6.0, d: 3.2, material: 'metal_steel', kind: 'ramp', rampDir: '+x' },

    // East Silo Deck & Base
    { id: 'silo_e', x: 15, y: 0, z: 0, w: 10, h: 6.0, d: 10, material: 'sandstone', kind: 'building' },
    { id: 'silo_e_pn', x: 15, y: 6.0, z: -4.75, w: 10, h: 1.05, d: 0.5, material: 'concrete_dark', kind: 'parapet' },
    { id: 'silo_e_ps', x: 15, y: 6.0, z: 4.75, w: 10, h: 1.05, d: 0.5, material: 'concrete_dark', kind: 'parapet' },
    { id: 'silo_e_ramp', x: 26.5, y: 0, z: 0, w: 13.0, h: 6.0, d: 3.2, material: 'metal_steel', kind: 'ramp', rampDir: '-x' },

    // Connecting Skybridge between Twin Silos
    { id: 'skybridge', x: 0, y: 5.4, z: 0, w: 20.4, h: 0.6, d: 4.0, material: 'metal_steel', kind: 'bridge' },
    { id: 'bridge_rail_n', x: 0, y: 6.0, z: -1.8, w: 19.6, h: 0.95, d: 0.3, material: 'concrete_dark', kind: 'parapet' },
    { id: 'bridge_rail_s', x: 0, y: 6.0, z: 1.8, w: 19.6, h: 0.95, d: 0.3, material: 'concrete_dark', kind: 'parapet' },
    // Center bridge cover pillar
    { id: 'bridge_cover', x: 0, y: 6.0, z: 0, w: 1.8, h: 1.9, d: 1.4, material: 'metal_red', kind: 'wall' },
  );

  // 2. North & South Solar Refinery Warehouses (large elevated perches)
  blocks.push(
    ...makeBuildingWithRooftop({
      id: 'foundry_n',
      x: 0,
      z: -36,
      w: 22,
      h: 4.8,
      d: 12,
      material: 'sandstone',
      trimMaterial: 'metal_steel',
      rampSide: 'south',
    }),
    ...makeBuildingWithRooftop({
      id: 'foundry_s',
      x: 0,
      z: 36,
      w: 22,
      h: 4.8,
      d: 12,
      material: 'sandstone',
      trimMaterial: 'metal_steel',
      rampSide: 'north',
    }),
  );

  // 3. Corner Outpost Towers (Northwest, Northeast, Southwest, Southeast)
  blocks.push(
    ...makeBuildingWithRooftop({
      id: 'mesa_nw',
      x: -38,
      z: -30,
      w: 11,
      h: 4.4,
      d: 11,
      material: 'concrete',
      trimMaterial: 'sandstone',
      rampSide: 'east',
    }),
    ...makeBuildingWithRooftop({
      id: 'mesa_ne',
      x: 38,
      z: -30,
      w: 11,
      h: 4.4,
      d: 11,
      material: 'concrete',
      trimMaterial: 'sandstone',
      rampSide: 'west',
    }),
    ...makeBuildingWithRooftop({
      id: 'mesa_sw',
      x: -38,
      z: 30,
      w: 11,
      h: 4.4,
      d: 11,
      material: 'concrete',
      trimMaterial: 'sandstone',
      rampSide: 'east',
    }),
    ...makeBuildingWithRooftop({
      id: 'mesa_se',
      x: 38,
      z: 30,
      w: 11,
      h: 4.4,
      d: 11,
      material: 'concrete',
      trimMaterial: 'sandstone',
      rampSide: 'west',
    }),
  );

  // 4. Solar Collector Arrays & Canyon Cover Walls
  blocks.push(
    { id: 'solar_1', x: -20, y: 0, z: -18, w: 8.0, h: 2.5, d: 2.4, material: 'solar', kind: 'solar_panel' },
    { id: 'solar_2', x: 20, y: 0, z: -18, w: 8.0, h: 2.5, d: 2.4, material: 'solar', kind: 'solar_panel' },
    { id: 'solar_3', x: -20, y: 0, z: 18, w: 8.0, h: 2.5, d: 2.4, material: 'solar', kind: 'solar_panel' },
    { id: 'solar_4', x: 20, y: 0, z: 18, w: 8.0, h: 2.5, d: 2.4, material: 'solar', kind: 'solar_panel' },

    { id: 'mwall_1', x: 0, y: 0, z: -14, w: 9.0, h: 2.2, d: 1.0, material: 'sandstone', kind: 'wall' },
    { id: 'mwall_2', x: 0, y: 0, z: 14, w: 9.0, h: 2.2, d: 1.0, material: 'sandstone', kind: 'wall' },
    { id: 'mcont_1', x: -42, y: 0, z: 0, w: 3.2, h: 3.1, d: 8.5, material: 'metal_red', kind: 'container' },
    { id: 'mcont_2', x: 42, y: 0, z: 0, w: 3.2, h: 3.1, d: 8.5, material: 'metal_blue', kind: 'container' },
    { id: 'mwall_w1', x: -34, y: 0, z: -14, w: 6.0, h: 1.8, d: 1.0, material: 'sandbag', kind: 'wall' },
    { id: 'mwall_e1', x: 34, y: 0, z: 14, w: 6.0, h: 1.8, d: 1.0, material: 'sandbag', kind: 'wall' },
  );

  const rng = seededRandom(98123);
  const trees: MapTree[] = []; // Arid canyon relies on monolithic sandstone rocks rather than pine trees
  const rocks: MapRockProp[] = [];

  const interiorRocks: Array<[number, number, number]> = [
    [-12, -24, 2.4], [12, 24, 2.4], [-30, 14, 2.6], [30, -14, 2.6],
    [-46, -15, 2.7], [46, 15, 2.7], [-24, -42, 2.5], [24, 42, 2.5],
    [-24, 42, 2.5], [24, -42, 2.5],
  ];

  for (const [rx, rz, sc] of interiorRocks) {
    if (!overlapsAnyBlock(rx, rz, 2.5, blocks)) {
      rocks.push({
        x: rx,
        z: rz,
        sx: sc * (0.95 + rng() * 0.4),
        sy: sc * (0.95 + rng() * 0.45),
        sz: sc * (0.9 + rng() * 0.35),
        rotY: rng() * Math.PI * 2,
        tint: 0.85 + rng() * 0.25,
        solid: true,
      });
      blocks.push({
        id: `mrock_col_${rocks.length}`,
        x: rx,
        y: 0,
        z: rz,
        w: sc * 1.5,
        h: sc * 1.4,
        d: sc * 1.5,
        material: 'sandstone',
        kind: 'rock',
      });
    }
  }

  // Canyon cliff rim monoliths
  for (let i = 0; i < 64; i++) {
    const angle = (i / 64) * Math.PI * 2 + (rng() - 0.5) * 0.08;
    const radius = 60 + rng() * 36;
    const sc = 3.5 + rng() * 5.2;
    rocks.push({
      x: Math.cos(angle) * radius,
      z: Math.sin(angle) * radius,
      sx: sc * (0.9 + rng() * 0.5),
      sy: sc * (1.1 + rng() * 0.8),
      sz: sc * (0.9 + rng() * 0.5),
      rotY: rng() * Math.PI * 2,
      tint: 0.78 + rng() * 0.3,
      solid: false,
    });
  }

  const spawns: SpawnPoint[] = [
    { x: -48, y: 0, z: -44, yaw: Math.PI * 0.25, label: 'NW Canyon' },
    { x: 48, y: 0, z: -44, yaw: -Math.PI * 0.25, label: 'NE Canyon' },
    { x: -48, y: 0, z: 44, yaw: Math.PI * 0.75, label: 'SW Basin' },
    { x: 48, y: 0, z: 44, yaw: -Math.PI * 0.75, label: 'SE Basin' },
    { x: 0, y: 4.85, z: -36, yaw: 0, label: 'North Foundry Roof' },
    { x: 0, y: 4.85, z: 36, yaw: Math.PI, label: 'South Foundry Roof' },
    { x: -38, y: 4.45, z: -30, yaw: Math.PI * 0.3, label: 'NW Watch Deck' },
    { x: 38, y: 4.45, z: 30, yaw: -Math.PI * 0.7, label: 'SE Watch Deck' },
    { x: -38, y: 4.45, z: 30, yaw: Math.PI * 0.7, label: 'SW Watch Deck' },
    { x: 38, y: 4.45, z: -30, yaw: -Math.PI * 0.3, label: 'NE Watch Deck' },
    { x: -15, y: 6.05, z: 0, yaw: Math.PI * 0.5, label: 'West Silo' },
    { x: 15, y: 6.05, z: 0, yaw: -Math.PI * 0.5, label: 'East Silo' },
  ];

  return {
    id: 'canyon_foundry',
    name: 'Mesa Foundry',
    subtitle: 'Arid Solar Outpost',
    description:
      'Twin elevated silos linked by a high-exposure steel skybridge amidst sun-baked solar collectors and canyon monoliths.',
    playableHalfSize: 56,
    worldHalfSize: 155,
    skyTopColor: 0x3b4966,
    skyHorizonColor: 0xdca574,
    fogColor: 0xc99a72,
    fogNear: 52,
    fogFar: 215,
    sunColor: 0xffc685,
    sunIntensity: 2.5,
    sunPosition: { x: -72, y: 64, z: 54 },
    hemiSkyColor: 0xdfb28b,
    hemiGroundColor: 0x6b452d,
    hemiIntensity: 0.9,
    groundBaseColor: '#9c6e4b',
    groundAccentColor: '#7a5236',
    groundType: 'desert',
    blocks,
    trees,
    rocks,
    spawns,
    vantageZones: [
      { x: 0, y: 6.0, z: 0, radius: 6.8, label: 'Central Skybridge' },
      { x: 0, y: 4.8, z: -36, radius: 6.8, label: 'North Foundry Roof' },
      { x: 0, y: 4.8, z: 36, radius: 6.8, label: 'South Foundry Roof' },
      { x: -15, y: 6.0, z: 0, radius: 5.6, label: 'West Silo Deck' },
      { x: 15, y: 6.0, z: 0, radius: 5.6, label: 'East Silo Deck' },
    ],
    menuCameraOrbit: {
      center: { x: 0, y: 6, z: 0 },
      radius: 46,
      height: 18,
      speed: 0.08,
    },
  };
}

export const MAPS: Record<MapId, MapDefinition> = {
  outpost_ridge: buildAlpineRidge(),
  canyon_foundry: buildMesaFoundry(),
};

export const MAP_LIST: MapDefinition[] = [MAPS.outpost_ridge, MAPS.canyon_foundry];

export function getMapById(mapId: MapId): MapDefinition {
  return MAPS[mapId] ?? MAPS.outpost_ridge;
}
