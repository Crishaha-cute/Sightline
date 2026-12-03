import * as THREE from 'three';
import type { BlockMaterial } from '../shared/maps.ts';

export interface MaterialLibrary {
  blocks: Record<BlockMaterial, THREE.MeshStandardMaterial>;
  windowGlass: THREE.MeshPhysicalMaterial;
  antennaMetal: THREE.MeshStandardMaterial;
  gunMetal: THREE.MeshStandardMaterial;
  gunPolymer: THREE.MeshStandardMaterial;
  scopeLens: THREE.MeshPhysicalMaterial;
  alpineGround: THREE.MeshStandardMaterial;
  desertGround: THREE.MeshStandardMaterial;
  treeBark: THREE.MeshStandardMaterial;
  pineFoliage: THREE.MeshStandardMaterial;
  rockAlpine: THREE.MeshStandardMaterial;
  rockDesert: THREE.MeshStandardMaterial;
  dispose: () => void;
}

function makeCanvasTexture(
  size: number,
  draw: (ctx: CanvasRenderingContext2D, s: number) => void,
  repeatX: number,
  repeatY: number,
  maxAniso: number,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  draw(ctx, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.min(8, maxAniso);
  tex.needsUpdate = true;
  return tex;
}

function createConcreteTexture(baseHex: string, darkHex: string, maxAniso: number): THREE.CanvasTexture {
  return makeCanvasTexture(
    256,
    (ctx, s) => {
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, s, s);

      // Subtle architectural concrete panels & seam lines
      ctx.strokeStyle = darkHex;
      ctx.lineWidth = 2;
      ctx.globalAlpha = 0.35;
      for (let y = 0; y < s; y += 64) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(s, y);
        ctx.stroke();
      }
      for (let x = 0; x < s; x += 128) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, s);
        ctx.stroke();
      }

      // Tie-rod holes & speckle weathering
      for (let i = 0; i < 600; i++) {
        const px = (i * 73) % s;
        const py = (i * 137) % s;
        ctx.fillStyle = i % 2 === 0 ? '#000000' : '#ffffff';
        ctx.globalAlpha = 0.04 + (i % 5) * 0.008;
        ctx.fillRect(px, py, 3, 3);
      }
      ctx.globalAlpha = 1;
    },
    2,
    2,
    maxAniso,
  );
}

function createCorrugatedMetalTexture(baseHex: string, ribHex: string, maxAniso: number): THREE.CanvasTexture {
  return makeCanvasTexture(
    256,
    (ctx, s) => {
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, s, s);

      const stripeW = 16;
      for (let x = 0; x < s; x += stripeW) {
        ctx.fillStyle = ribHex;
        ctx.globalAlpha = 0.32;
        ctx.fillRect(x, 0, 5, s);
        ctx.fillStyle = '#ffffff';
        ctx.globalAlpha = 0.09;
        ctx.fillRect(x + 5, 0, 3, s);
      }

      // Horizontal structural bands & scuffs
      ctx.fillStyle = '#0f172a';
      ctx.globalAlpha = 0.25;
      ctx.fillRect(0, 0, s, 10);
      ctx.fillRect(0, s - 10, s, 10);
      ctx.globalAlpha = 1;
    },
    2,
    1,
    maxAniso,
  );
}

function createSteelDeckTexture(maxAniso: number): THREE.CanvasTexture {
  return makeCanvasTexture(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#38414e';
      ctx.fillRect(0, 0, s, s);
      // Diamond plate tread grid
      ctx.strokeStyle = '#525f72';
      ctx.lineWidth = 2;
      for (let y = 8; y < s; y += 24) {
        for (let x = 8; x < s; x += 24) {
          ctx.beginPath();
          ctx.moveTo(x - 4, y);
          ctx.lineTo(x + 4, y);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(x + 12, y + 8);
          ctx.lineTo(x + 12, y + 16);
          ctx.stroke();
        }
      }
      // Subtle yellow hazard edge line
      ctx.fillStyle = '#d97706';
      ctx.globalAlpha = 0.35;
      ctx.fillRect(0, 0, s, 6);
      ctx.globalAlpha = 1;
    },
    3,
    3,
    maxAniso,
  );
}

function createSandstoneTexture(maxAniso: number): THREE.CanvasTexture {
  return makeCanvasTexture(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#b98962';
      ctx.fillRect(0, 0, s, s);
      // Layered desert strata
      const bands = ['#a87752', '#c89870', '#9b6a46', '#ba8a64'];
      for (let y = 0; y < s; y += 16) {
        ctx.fillStyle = bands[(y / 16) % bands.length];
        ctx.globalAlpha = 0.35;
        ctx.fillRect(0, y, s, 12);
      }
      for (let i = 0; i < 700; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#4e321e' : '#f3d3b1';
        ctx.globalAlpha = 0.07;
        ctx.fillRect((i * 89) % s, (i * 53) % s, 4, 2);
      }
      ctx.globalAlpha = 1;
    },
    2,
    2,
    maxAniso,
  );
}

function createSandbagTexture(maxAniso: number): THREE.CanvasTexture {
  return makeCanvasTexture(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#8b7d65';
      ctx.fillRect(0, 0, s, s);
      const rowH = 32;
      const bagW = 64;
      for (let row = 0; row < s / rowH; row++) {
        const offset = (row % 2) * (bagW / 2);
        for (let col = -1; col <= s / bagW; col++) {
          const bx = col * bagW + offset;
          const by = row * rowH;
          ctx.fillStyle = (row + col) % 2 === 0 ? '#97886e' : '#80725b';
          ctx.fillRect(bx + 2, by + 2, bagW - 4, rowH - 4);
          ctx.strokeStyle = '#4e4435';
          ctx.lineWidth = 2;
          ctx.strokeRect(bx + 2, by + 2, bagW - 4, rowH - 4);
        }
      }
    },
    2,
    1,
    maxAniso,
  );
}

function createSolarTexture(maxAniso: number): THREE.CanvasTexture {
  return makeCanvasTexture(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#152a4a';
      ctx.fillRect(0, 0, s, s);
      ctx.strokeStyle = '#60a5fa';
      ctx.lineWidth = 2;
      ctx.globalAlpha = 0.45;
      for (let x = 0; x <= s; x += 32) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, s);
        ctx.stroke();
      }
      for (let y = 0; y <= s; y += 64) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(s, y);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    },
    2,
    1,
    maxAniso,
  );
}

function createTerrainTexture(baseHex: string, patchHex: string, maxAniso: number): THREE.CanvasTexture {
  return makeCanvasTexture(
    512,
    (ctx, s) => {
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 1800; i++) {
        const x = (i * 197) % s;
        const y = (i * 353) % s;
        const r = 3 + (i % 14);
        ctx.fillStyle = i % 3 === 0 ? patchHex : i % 3 === 1 ? '#1f241f' : '#d6c8b4';
        ctx.globalAlpha = i % 3 === 0 ? 0.14 : 0.05;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    },
    24,
    24,
    maxAniso,
  );
}

export function createMaterialLibrary(renderer: THREE.WebGLRenderer, isSoftwareGl: boolean): MaterialLibrary {
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const textures: THREE.Texture[] = [];

  const track = <T extends THREE.Texture>(t: T): T => {
    textures.push(t);
    return t;
  };

  const concreteTex = track(createConcreteTexture('#939aa3', '#4b5563', maxAniso));
  const concreteDarkTex = track(createConcreteTexture('#535c68', '#2c323b', maxAniso));
  const metalRedTex = track(createCorrugatedMetalTexture('#8f342c', '#4f1b16', maxAniso));
  const metalBlueTex = track(createCorrugatedMetalTexture('#2c4d6e', '#172b3f', maxAniso));
  const metalOliveTex = track(createCorrugatedMetalTexture('#4f5c43', '#2d3625', maxAniso));
  const steelDeckTex = track(createSteelDeckTexture(maxAniso));
  const sandstoneTex = track(createSandstoneTexture(maxAniso));
  const sandbagTex = track(createSandbagTexture(maxAniso));
  const solarTex = track(createSolarTexture(maxAniso));
  const alpineGroundTex = track(createTerrainTexture('#4d5b44', '#635c4b', maxAniso));
  const desertGroundTex = track(createTerrainTexture('#a47450', '#7e5538', maxAniso));

  const blocks: Record<BlockMaterial, THREE.MeshStandardMaterial> = {
    concrete: new THREE.MeshStandardMaterial({ map: concreteTex, roughness: 0.86, metalness: 0.05 }),
    concrete_dark: new THREE.MeshStandardMaterial({ map: concreteDarkTex, roughness: 0.82, metalness: 0.1 }),
    metal_red: new THREE.MeshStandardMaterial({ map: metalRedTex, roughness: 0.45, metalness: 0.55 }),
    metal_blue: new THREE.MeshStandardMaterial({ map: metalBlueTex, roughness: 0.45, metalness: 0.55 }),
    metal_olive: new THREE.MeshStandardMaterial({ map: metalOliveTex, roughness: 0.52, metalness: 0.42 }),
    metal_steel: new THREE.MeshStandardMaterial({ map: steelDeckTex, roughness: 0.36, metalness: 0.72 }),
    wood: new THREE.MeshStandardMaterial({ color: 0x7c5b3e, roughness: 0.88, metalness: 0.04 }),
    sandstone: new THREE.MeshStandardMaterial({ map: sandstoneTex, roughness: 0.88, metalness: 0.04 }),
    rock: new THREE.MeshStandardMaterial({ color: 0x676b70, roughness: 0.92, metalness: 0.05 }),
    sandbag: new THREE.MeshStandardMaterial({ map: sandbagTex, roughness: 0.94, metalness: 0.02 }),
    solar: new THREE.MeshStandardMaterial({ map: solarTex, roughness: 0.18, metalness: 0.78 }),
  };

  const windowGlass = new THREE.MeshPhysicalMaterial({
    color: 0x1b2d42,
    roughness: 0.12,
    metalness: 0.65,
    clearcoat: 1.0,
    reflectivity: 0.9,
  });

  const antennaMetal = new THREE.MeshStandardMaterial({
    color: 0x9aa4b2,
    roughness: 0.32,
    metalness: 0.85,
  });

  const gunMetal = new THREE.MeshStandardMaterial({
    color: 0x262c36,
    roughness: 0.28,
    metalness: 0.86,
  });

  const gunPolymer = new THREE.MeshStandardMaterial({
    color: 0x181c22,
    roughness: 0.78,
    metalness: 0.14,
  });

  const scopeLens = new THREE.MeshPhysicalMaterial({
    color: 0x38bdf8,
    emissive: 0x0b253a,
    emissiveIntensity: 0.5,
    roughness: 0.08,
    metalness: 0.2,
    transmission: isSoftwareGl ? 0 : 0.6,
    transparent: true,
    opacity: isSoftwareGl ? 0.7 : 1,
    ior: 1.6,
    clearcoat: 1.0,
  });

  const alpineGround = new THREE.MeshStandardMaterial({
    map: alpineGroundTex,
    roughness: 0.94,
    metalness: 0.02,
  });

  const desertGround = new THREE.MeshStandardMaterial({
    map: desertGroundTex,
    roughness: 0.93,
    metalness: 0.02,
  });

  const treeBark = new THREE.MeshStandardMaterial({
    color: 0x4b382a,
    roughness: 0.92,
    metalness: 0.02,
  });

  const pineFoliage = new THREE.MeshStandardMaterial({
    color: 0x2f4d35,
    roughness: 0.86,
    metalness: 0.02,
  });

  const rockAlpine = new THREE.MeshStandardMaterial({
    color: 0x6d737a,
    roughness: 0.91,
    metalness: 0.05,
  });

  const rockDesert = new THREE.MeshStandardMaterial({
    color: 0xa66a45,
    roughness: 0.9,
    metalness: 0.04,
  });

  const allMaterials: THREE.Material[] = [
    ...Object.values(blocks),
    windowGlass,
    antennaMetal,
    gunMetal,
    gunPolymer,
    scopeLens,
    alpineGround,
    desertGround,
    treeBark,
    pineFoliage,
    rockAlpine,
    rockDesert,
  ];

  return {
    blocks,
    windowGlass,
    antennaMetal,
    gunMetal,
    gunPolymer,
    scopeLens,
    alpineGround,
    desertGround,
    treeBark,
    pineFoliage,
    rockAlpine,
    rockDesert,
    dispose: () => {
      for (const m of allMaterials) m.dispose();
      for (const t of textures) t.dispose();
    },
  };
}
