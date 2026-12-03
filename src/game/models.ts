import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { groundHeightAt, type MapBlock, type MapDefinition } from '../shared/maps.ts';
import type { MaterialLibrary } from './materials.ts';

export interface OperatorRig {
  root: THREE.Group;
  pelvis: THREE.Mesh;
  upperBody: THREE.Group;
  headGroup: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  rifleGroup: THREE.Group;
  knifeGroup: THREE.Group;
  muzzleAnchor: THREE.Object3D;
  scopeGlint: THREE.Sprite;
  shieldRing: THREE.Mesh;
  nameSprite: THREE.Sprite;
  hpBarFill: THREE.Mesh;
  hpBarGroup: THREE.Group;
  dispose: () => void;
}

export interface PracticeTargetRig {
  id: string;
  root: THREE.Group;
  baseX: number;
  baseY: number;
  baseZ: number;
  moveAxis: 'x' | 'z' | 'none';
  moveAmp: number;
  moveSpeed: number;
  phase: number;
  hp: number;
  alive: boolean;
  respawnAt: number;
  dispose: () => void;
}

function createGlintTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  grad.addColorStop(0, 'rgba(255, 252, 230, 1)');
  grad.addColorStop(0.22, 'rgba(255, 224, 150, 0.85)');
  grad.addColorStop(0.55, 'rgba(255, 190, 90, 0.25)');
  grad.addColorStop(1, 'rgba(255, 180, 80, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  // Crisp cross flare rays
  ctx.strokeStyle = 'rgba(255, 250, 230, 0.75)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(8, 64);
  ctx.lineTo(120, 64);
  ctx.moveTo(64, 8);
  ctx.lineTo(64, 120);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

let sharedGlintTex: THREE.CanvasTexture | null = null;
function getGlintTexture(): THREE.CanvasTexture {
  if (!sharedGlintTex) sharedGlintTex = createGlintTexture();
  return sharedGlintTex;
}

function createNameplateSprite(name: string, accentColor: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 72;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, 320, 72);
  ctx.fillStyle = 'rgba(10, 13, 18, 0.78)';
  ctx.beginPath();
  ctx.roundRect(12, 12, 296, 48, 8);
  ctx.fill();

  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.font = '700 26px "Chakra Petch", sans-serif';
  ctx.fillStyle = '#F8FAFC';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(name.slice(0, 16), 160, 37);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(1.9, 0.43, 1);
  sprite.renderOrder = 20;
  return sprite;
}

interface SharedOperatorGeos {
  contactShadow: THREE.CircleGeometry;
  thigh: THREE.BoxGeometry;
  kneePad: THREE.BoxGeometry;
  shin: THREE.BoxGeometry;
  boot: THREE.BoxGeometry;
  pelvis: THREE.BoxGeometry;
  torso: THREE.BoxGeometry;
  vest: THREE.BoxGeometry;
  chestTrim: THREE.BoxGeometry;
  pack: THREE.BoxGeometry;
  shoulder: THREE.BoxGeometry;
  leftArm: THREE.BoxGeometry;
  rightArm: THREE.BoxGeometry;
  head: THREE.SphereGeometry;
  helmet: THREE.SphereGeometry;
  visor: THREE.BoxGeometry;
  helmetStrip: THREE.BoxGeometry;
  receiver: THREE.BoxGeometry;
  stock: THREE.BoxGeometry;
  cheekRest: THREE.BoxGeometry;
  barrel: THREE.CylinderGeometry;
  muzzleBrake: THREE.BoxGeometry;
  magazine: THREE.BoxGeometry;
  scopeTube: THREE.CylinderGeometry;
  scopeBell: THREE.CylinderGeometry;
  lens: THREE.CircleGeometry;
  bipod: THREE.CylinderGeometry;
  boltHandle: THREE.CylinderGeometry;
  knifeHandle: THREE.BoxGeometry;
  knifeGuard: THREE.BoxGeometry;
  knifeBlade: THREE.BoxGeometry;
  knifeEdge: THREE.ConeGeometry;
  shieldRing: THREE.RingGeometry;
  hpBg: THREE.PlaneGeometry;
  hpFill: THREE.PlaneGeometry;
}

let sharedOpGeos: SharedOperatorGeos | null = null;
function getOperatorGeos(): SharedOperatorGeos {
  if (!sharedOpGeos) {
    sharedOpGeos = {
      contactShadow: new THREE.CircleGeometry(0.45, 14),
      thigh: new THREE.BoxGeometry(0.18, 0.42, 0.2),
      kneePad: new THREE.BoxGeometry(0.16, 0.12, 0.08),
      shin: new THREE.BoxGeometry(0.15, 0.34, 0.17),
      boot: new THREE.BoxGeometry(0.17, 0.14, 0.28),
      pelvis: new THREE.BoxGeometry(0.44, 0.18, 0.26),
      torso: new THREE.BoxGeometry(0.48, 0.52, 0.28),
      vest: new THREE.BoxGeometry(0.51, 0.42, 0.33),
      chestTrim: new THREE.BoxGeometry(0.28, 0.06, 0.35),
      pack: new THREE.BoxGeometry(0.32, 0.38, 0.16),
      shoulder: new THREE.BoxGeometry(0.16, 0.16, 0.18),
      leftArm: new THREE.BoxGeometry(0.13, 0.13, 0.52),
      rightArm: new THREE.BoxGeometry(0.13, 0.13, 0.44),
      head: new THREE.SphereGeometry(0.16, 10, 8),
      helmet: new THREE.SphereGeometry(0.19, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.62),
      visor: new THREE.BoxGeometry(0.24, 0.08, 0.09),
      helmetStrip: new THREE.BoxGeometry(0.05, 0.06, 0.34),
      receiver: new THREE.BoxGeometry(0.075, 0.1, 0.54),
      stock: new THREE.BoxGeometry(0.065, 0.12, 0.34),
      cheekRest: new THREE.BoxGeometry(0.055, 0.045, 0.18),
      barrel: new THREE.CylinderGeometry(0.022, 0.028, 0.92, 8),
      muzzleBrake: new THREE.BoxGeometry(0.055, 0.048, 0.13),
      magazine: new THREE.BoxGeometry(0.05, 0.14, 0.12),
      scopeTube: new THREE.CylinderGeometry(0.032, 0.028, 0.38, 8),
      scopeBell: new THREE.CylinderGeometry(0.042, 0.032, 0.1, 8),
      lens: new THREE.CircleGeometry(0.036, 8),
      bipod: new THREE.CylinderGeometry(0.01, 0.01, 0.24, 5),
      boltHandle: new THREE.CylinderGeometry(0.01, 0.01, 0.08, 5),
      knifeHandle: new THREE.BoxGeometry(0.032, 0.036, 0.14),
      knifeGuard: new THREE.BoxGeometry(0.055, 0.085, 0.022),
      knifeBlade: new THREE.BoxGeometry(0.016, 0.052, 0.28),
      knifeEdge: new THREE.ConeGeometry(0.032, 0.1, 4),
      shieldRing: new THREE.RingGeometry(0.55, 0.68, 20),
      hpBg: new THREE.PlaneGeometry(0.92, 0.09),
      hpFill: new THREE.PlaneGeometry(0.88, 0.055),
    };
  }
  return sharedOpGeos;
}

/**
 * Builds a composite multi-part Tactical Sniper Operator + M98 Bolt-Action Sniper Rifle.
 * Grounded at bottom-center pivot (y = 0 at boot soles).
 */
export function createOperatorRig(
  name: string,
  accentColor: string,
  mats: MaterialLibrary,
): OperatorRig {
  const root = new THREE.Group();
  const geos = getOperatorGeos();
  const localMats: THREE.Material[] = [];

  const trackMat = <T extends THREE.Material>(m: T): T => {
    localMats.push(m);
    return m;
  };

  const suitMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x262e38,
      roughness: 0.82,
      metalness: 0.08,
    }),
  );
  const armorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1b2129,
      roughness: 0.56,
      metalness: 0.35,
    }),
  );
  const accentMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(accentColor),
      roughness: 0.38,
      metalness: 0.45,
      emissive: new THREE.Color(accentColor),
      emissiveIntensity: 0.16,
    }),
  );
  const visorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(accentColor),
      roughness: 0.12,
      metalness: 0.9,
      emissive: new THREE.Color(accentColor),
      emissiveIntensity: 0.35,
    }),
  );
  const bootMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x13161b,
      roughness: 0.9,
      metalness: 0.05,
    }),
  );

  // Subtle contact shadow disk grounded at y = 0.02
  const shadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
    }),
  );
  const contactShadow = new THREE.Mesh(geos.contactShadow, shadowMat);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.02;
  root.add(contactShadow);

  // Left & Right articulated legs pivoted at hip (y = 0.78)
  const buildLeg = (sideX: number): THREE.Group => {
    const leg = new THREE.Group();
    leg.position.set(sideX, 0.78, 0);

    const thigh = new THREE.Mesh(geos.thigh, suitMat);
    thigh.position.y = -0.21;
    leg.add(thigh);

    const kneePad = new THREE.Mesh(geos.kneePad, armorMat);
    kneePad.position.set(0, -0.4, -0.1);
    leg.add(kneePad);

    const shin = new THREE.Mesh(geos.shin, suitMat);
    shin.position.y = -0.56;
    leg.add(shin);

    const boot = new THREE.Mesh(geos.boot, bootMat);
    boot.position.set(0, -0.71, -0.04);
    leg.add(boot);

    return leg;
  };

  const leftLeg = buildLeg(-0.14);
  const rightLeg = buildLeg(0.14);
  root.add(leftLeg, rightLeg);

  // Pelvis / Tactical Belt
  const pelvis = new THREE.Mesh(geos.pelvis, armorMat);
  pelvis.position.y = 0.84;
  root.add(pelvis);

  // Upper body group (rotates slightly with pitch)
  const upperBody = new THREE.Group();
  upperBody.position.set(0, 0.92, 0);
  root.add(upperBody);

  // Torso + Plate Carrier Vest (primary shadow silhouette)
  const torso = new THREE.Mesh(geos.torso, suitMat);
  torso.position.y = 0.26;
  torso.castShadow = true;
  upperBody.add(torso);

  const vest = new THREE.Mesh(geos.vest, armorMat);
  vest.position.y = 0.28;
  upperBody.add(vest);

  // Team accent shoulder trim strips & chest patch
  const chestTrim = new THREE.Mesh(geos.chestTrim, accentMat);
  chestTrim.position.y = 0.4;
  upperBody.add(chestTrim);

  // Tactical backpack
  const pack = new THREE.Mesh(geos.pack, armorMat);
  pack.position.set(0, 0.28, 0.22);
  upperBody.add(pack);

  // Shoulders & Arms gripping the sniper rifle
  const leftShoulder = new THREE.Mesh(geos.shoulder, accentMat);
  leftShoulder.position.set(-0.31, 0.44, -0.02);
  upperBody.add(leftShoulder);

  const rightShoulder = new THREE.Mesh(geos.shoulder, accentMat);
  rightShoulder.position.set(0.31, 0.44, -0.02);
  upperBody.add(rightShoulder);

  const leftArm = new THREE.Mesh(geos.leftArm, suitMat);
  leftArm.position.set(-0.18, 0.33, -0.26);
  leftArm.rotation.y = -0.35;
  upperBody.add(leftArm);

  const rightArm = new THREE.Mesh(geos.rightArm, suitMat);
  rightArm.position.set(0.24, 0.32, -0.18);
  rightArm.rotation.y = 0.14;
  upperBody.add(rightArm);

  // Head + Tactical Recon Helmet + Visor
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.64, 0);
  upperBody.add(headGroup);

  const headMesh = new THREE.Mesh(geos.head, armorMat);
  headMesh.castShadow = true;
  headGroup.add(headMesh);

  // Helmet dome
  const helmet = new THREE.Mesh(geos.helmet, armorMat);
  helmet.position.y = 0.03;
  headGroup.add(helmet);

  // Glowing tactical optic visor facing -Z
  const visor = new THREE.Mesh(geos.visor, visorMat);
  visor.position.set(0, 0.01, -0.14);
  headGroup.add(visor);

  // Helmet accent strip
  const helmetStrip = new THREE.Mesh(geos.helmetStrip, accentMat);
  helmetStrip.position.set(0, 0.19, 0.01);
  headGroup.add(helmetStrip);

  // Composite 9-Part M98 Bolt-Action Sniper Rifle
  const rifleGroup = new THREE.Group();
  rifleGroup.position.set(0.22, 0.35, -0.26);
  upperBody.add(rifleGroup);

  // 1. Main Receiver
  const receiver = new THREE.Mesh(geos.receiver, mats.gunPolymer);
  rifleGroup.add(receiver);

  // 2. Buttstock + Cheek Rest
  const stock = new THREE.Mesh(geos.stock, mats.gunPolymer);
  stock.position.set(0, -0.02, 0.38);
  rifleGroup.add(stock);

  const cheekRest = new THREE.Mesh(geos.cheekRest, accentMat);
  cheekRest.position.set(0, 0.05, 0.34);
  rifleGroup.add(cheekRest);

  // 3. Long Fluted Precision Barrel
  const barrel = new THREE.Mesh(geos.barrel, mats.gunMetal);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.025, -0.68);
  barrel.castShadow = true;
  rifleGroup.add(barrel);

  // 4. Tactical Muzzle Brake
  const muzzleBrake = new THREE.Mesh(geos.muzzleBrake, mats.gunMetal);
  muzzleBrake.position.set(0, 0.025, -1.16);
  rifleGroup.add(muzzleBrake);

  // 5. Detachable 5-Round Box Magazine
  const magazine = new THREE.Mesh(geos.magazine, mats.gunMetal);
  magazine.position.set(0, -0.1, -0.04);
  magazine.rotation.x = 0.12;
  rifleGroup.add(magazine);

  // 6. Variable-Zoom Optic Scope Tube + Mount Rings
  const scopeTube = new THREE.Mesh(geos.scopeTube, mats.gunMetal);
  scopeTube.rotation.x = Math.PI / 2;
  scopeTube.position.set(0, 0.11, -0.06);
  rifleGroup.add(scopeTube);

  const scopeBell = new THREE.Mesh(geos.scopeBell, mats.gunMetal);
  scopeBell.rotation.x = Math.PI / 2;
  scopeBell.position.set(0, 0.11, -0.27);
  rifleGroup.add(scopeBell);

  // 7. Reflective Front Objective Lens
  const lensMesh = new THREE.Mesh(geos.lens, mats.scopeLens);
  lensMesh.position.set(0, 0.11, -0.322);
  lensMesh.rotation.y = Math.PI;
  rifleGroup.add(lensMesh);

  // 8. Folded Bipod
  const bipodL = new THREE.Mesh(geos.bipod, mats.gunMetal);
  bipodL.rotation.x = Math.PI / 2;
  bipodL.position.set(-0.045, -0.04, -0.58);
  rifleGroup.add(bipodL);
  const bipodR = new THREE.Mesh(geos.bipod, mats.gunMetal);
  bipodR.rotation.x = Math.PI / 2;
  bipodR.position.set(0.045, -0.04, -0.58);
  rifleGroup.add(bipodR);

  // 9. Bolt Action Handle
  const boltHandle = new THREE.Mesh(geos.boltHandle, mats.antennaMetal);
  boltHandle.rotation.z = Math.PI / 2;
  boltHandle.position.set(0.06, 0.02, 0.08);
  rifleGroup.add(boltHandle);

  // Muzzle world anchor for tracers & muzzle flash
  const muzzleAnchor = new THREE.Object3D();
  muzzleAnchor.position.set(0, 0.025, -1.24);
  rifleGroup.add(muzzleAnchor);

  // Tactical Scope Glint (visible when remote player is zoomed down sights!)
  const glintMat = trackMat(
    new THREE.SpriteMaterial({
      map: getGlintTexture(),
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const scopeGlint = new THREE.Sprite(glintMat);
  scopeGlint.position.set(0, 0.11, -0.36);
  scopeGlint.scale.set(0.85, 0.85, 1);
  scopeGlint.visible = false;
  rifleGroup.add(scopeGlint);

  // Tactical K-Bar Combat Knife (equipped in Slot 2)
  const knifeGroup = new THREE.Group();
  knifeGroup.position.set(0.27, 0.28, -0.34);
  knifeGroup.visible = false;
  upperBody.add(knifeGroup);

  const knifeHandle = new THREE.Mesh(geos.knifeHandle, mats.gunPolymer);
  knifeHandle.position.set(0, 0, 0.04);
  knifeGroup.add(knifeHandle);

  const knifeGuard = new THREE.Mesh(geos.knifeGuard, mats.gunMetal);
  knifeGuard.position.set(0, 0.005, -0.04);
  knifeGroup.add(knifeGuard);

  const knifeBlade = new THREE.Mesh(geos.knifeBlade, mats.antennaMetal);
  knifeBlade.position.set(0, 0.006, -0.19);
  knifeGroup.add(knifeBlade);

  const knifeTip = new THREE.Mesh(geos.knifeEdge, mats.antennaMetal);
  knifeTip.rotation.x = -Math.PI / 2;
  knifeTip.rotation.z = Math.PI / 4;
  knifeTip.scale.set(0.5, 1, 1.1);
  knifeTip.position.set(0, 0.006, -0.37);
  knifeGroup.add(knifeTip);

  // Spawn protection subtle ring around feet
  const shieldRingMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  const shieldRing = new THREE.Mesh(geos.shieldRing, shieldRingMat);
  shieldRing.rotation.x = -Math.PI / 2;
  shieldRing.position.y = 0.06;
  shieldRing.visible = false;
  root.add(shieldRing);

  // Floating Nameplate & Mini Health Bar for remote opponents
  const nameSprite = createNameplateSprite(name, accentColor);
  nameSprite.position.set(0, 2.24, 0);
  root.add(nameSprite);

  const hpBarGroup = new THREE.Group();
  hpBarGroup.position.set(0, 1.98, 0);
  const hpBgMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x0f172a, side: THREE.DoubleSide }));
  const hpFillMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x22c55e, side: THREE.DoubleSide }));
  const hpBg = new THREE.Mesh(geos.hpBg, hpBgMat);
  const hpBarFill = new THREE.Mesh(geos.hpFill, hpFillMat);
  hpBarFill.position.z = 0.004;
  hpBarGroup.add(hpBg, hpBarFill);
  root.add(hpBarGroup);

  return {
    root,
    pelvis,
    upperBody,
    headGroup,
    leftLeg,
    rightLeg,
    rifleGroup,
    knifeGroup,
    muzzleAnchor,
    scopeGlint,
    shieldRing,
    nameSprite,
    hpBarFill,
    hpBarGroup,
    dispose: () => {
      for (const m of localMats) m.dispose();
      (nameSprite.material as THREE.SpriteMaterial).map?.dispose();
      nameSprite.material.dispose();
    },
  };
}

/**
 * Builds a sloped wedge BufferGeometry for accessible rooftop ramps.
 */
function createRampGeometry(block: MapBlock): THREE.BufferGeometry {
  const hw = block.w / 2;
  const hd = block.d / 2;
  const h = block.h;

  // Define corners at bottom (y=0) and top (y=h) depending on rampDir
  // Base quad corners:
  // A(-hw, 0, -hd), B(hw, 0, -hd), C(hw, 0, hd), D(-hw, 0, hd)
  const highY = (xSign: number, zSign: number): number => {
    switch (block.rampDir) {
      case '+x':
        return xSign > 0 ? h : 0;
      case '-x':
        return xSign < 0 ? h : 0;
      case '+z':
        return zSign > 0 ? h : 0;
      case '-z':
        return zSign < 0 ? h : 0;
      default:
        return h;
    }
  };

  const b0 = [-hw, 0, -hd];
  const b1 = [hw, 0, -hd];
  const b2 = [hw, 0, hd];
  const b3 = [-hw, 0, hd];

  const t0 = [-hw, highY(-1, -1), -hd];
  const t1 = [hw, highY(1, -1), -hd];
  const t2 = [hw, highY(1, 1), hd];
  const t3 = [-hw, highY(-1, 1), hd];

  const verts: number[] = [];
  const uvs: number[] = [];
  const pushQuad = (a: number[], b: number[], c: number[], d: number[]) => {
    verts.push(...a, ...b, ...c, ...a, ...c, ...d);
    uvs.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
  };

  // Top sloped surface (winding upward)
  pushQuad(t0, t3, t2, t1);
  // Four side faces (degenerate triangles along the zero-height edge safely collapse)
  pushQuad(b0, t0, t1, b1); // north (-z)
  pushQuad(b1, t1, t2, b2); // east (+x)
  pushQuad(b2, t2, t3, b3); // south (+z)
  pushQuad(b3, t3, t0, b0); // west (-x)

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds procedural gradient sky dome with solar glow so the outdoor horizon feels vast and natural.
 */
function createSkyDome(map: MapDefinition): { mesh: THREE.Mesh; dispose: () => void } {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const topColor = `#${map.skyTopColor.toString(16).padStart(6, '0')}`;
  const horizonColor = `#${map.skyHorizonColor.toString(16).padStart(6, '0')}`;

  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, topColor);
  grad.addColorStop(0.48, horizonColor);
  grad.addColorStop(0.56, horizonColor);
  grad.addColorStop(1, '#1e242b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  // Wispy high-altitude cirrus cloud streaks
  ctx.fillStyle = 'rgba(255, 250, 242, 0.16)';
  for (let i = 0; i < 36; i++) {
    const cx = (i * 97) % 512;
    const cy = 38 + (i * 29) % 72;
    const cw = 36 + (i % 5) * 18;
    const ch = 4 + (i % 3) * 3;
    ctx.beginPath();
    ctx.ellipse(cx, cy, cw, ch, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Warm sun glow halo
  const sunGrad = ctx.createRadialGradient(340, 82, 4, 340, 82, 54);
  sunGrad.addColorStop(0, 'rgba(255, 250, 228, 0.95)');
  sunGrad.addColorStop(0.28, 'rgba(255, 222, 165, 0.45)');
  sunGrad.addColorStop(1, 'rgba(255, 210, 150, 0)');
  ctx.fillStyle = sunGrad;
  ctx.fillRect(260, 15, 160, 140);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const geo = new THREE.SphereGeometry(260, 24, 16);
  const mat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, fog: false, depthWrite: false });
  const mesh = new THREE.Mesh(geo, mat);

  return {
    mesh,
    dispose: () => {
      geo.dispose();
      mat.dispose();
      tex.dispose();
    },
  };
}

/**
 * Builds the entire 3D sniper arena from the shared MapDefinition so visuals and server colliders align 1:1.
 * Static architectural meshes are merged by material to minimize GPU draw calls for silky-smooth 60fps.
 */
export function buildMapScene(
  map: MapDefinition,
  mats: MaterialLibrary,
  isSoftwareGl: boolean,
  isMobile = false,
): { group: THREE.Group; dispose: () => void } {
  const group = new THREE.Group();
  const geosToDispose: THREE.BufferGeometry[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geosToDispose.push(g);
    return g;
  };
  const freezeStatic = (obj: THREE.Object3D) => {
    obj.matrixAutoUpdate = false;
    obj.updateMatrix();
  };

  // 1. Procedural Sky Dome
  const sky = createSkyDome(map);
  freezeStatic(sky.mesh);
  group.add(sky.mesh);

  // 2. Extended Outdoor Terrain Mesh (smoothly rises into natural cliffs/hills outside playable zone)
  const segs = isSoftwareGl || isMobile ? 48 : 64;
  const terrainSize = map.worldHalfSize * 2;
  const terrainGeo = trackGeo(new THREE.PlaneGeometry(terrainSize, terrainSize, segs, segs));
  terrainGeo.rotateX(-Math.PI / 2);
  const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vz = posAttr.getZ(i);
    posAttr.setY(i, groundHeightAt(map.id, vx, vz));
  }
  terrainGeo.computeVertexNormals();
  const terrainMesh = new THREE.Mesh(
    terrainGeo,
    map.groundType === 'alpine' ? mats.alpineGround : mats.desertGround,
  );
  terrainMesh.receiveShadow = true;
  freezeStatic(terrainMesh);
  group.add(terrainMesh);

  // Subtle tactical perimeter boundary markers (low weathered concrete bollards along playable edge)
  const postGeo = trackGeo(new THREE.BoxGeometry(0.4, 1.0, 0.4));
  const postCoords: Array<[number, number]> = [];
  const pLim = map.playableHalfSize + 0.6;
  for (let k = -pLim; k <= pLim; k += 14) {
    postCoords.push([k, -pLim], [k, pLim], [-pLim, k], [pLim, k]);
  }
  const postInst = new THREE.InstancedMesh(postGeo, mats.blocks.concrete_dark, postCoords.length);
  const dummy = new THREE.Object3D();
  postCoords.forEach(([px, pz], idx) => {
    const gy = groundHeightAt(map.id, px, pz);
    dummy.position.set(px, gy + 0.5, pz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    postInst.setMatrixAt(idx, dummy.matrix);
  });
  postInst.instanceMatrix.needsUpdate = true;
  postInst.computeBoundingSphere();
  freezeStatic(postInst);
  group.add(postInst);

  // 3. Batch-Merged Architectural Blocks, Rooftops, Ramps, Windows, Antennas & Solar Panels
  // Collapses ~100+ individual building/detail draw calls into ~10 batched GPU draws!
  const batchMap = new Map<
    string,
    { material: THREE.Material; castShadow: boolean; receiveShadow: boolean; geos: THREE.BufferGeometry[] }
  >();
  const tempMat4 = new THREE.Matrix4();
  const tempEuler = new THREE.Euler();
  const tempQuat = new THREE.Quaternion();
  const tempPos = new THREE.Vector3();
  const tempScale = new THREE.Vector3(1, 1, 1);

  const pushStaticGeo = (
    key: string,
    material: THREE.Material,
    rawGeo: THREE.BufferGeometry,
    px: number,
    py: number,
    pz: number,
    castShadow: boolean,
    receiveShadow: boolean,
    rotX = 0,
  ) => {
    const bucketKey = `${key}_${castShadow ? 1 : 0}_${receiveShadow ? 1 : 0}`;
    let bucket = batchMap.get(bucketKey);
    if (!bucket) {
      bucket = { material, castShadow, receiveShadow, geos: [] };
      batchMap.set(bucketKey, bucket);
    }
    const nonIndexed = rawGeo.index ? rawGeo.toNonIndexed() : rawGeo.clone();
    if (rawGeo.index) rawGeo.dispose();
    else rawGeo.dispose();
    tempPos.set(px, py, pz);
    tempEuler.set(rotX, 0, 0);
    tempQuat.setFromEuler(tempEuler);
    tempMat4.compose(tempPos, tempQuat, tempScale);
    nonIndexed.applyMatrix4(tempMat4);
    bucket.geos.push(nonIndexed);
  };

  for (const block of map.blocks) {
    if (block.kind === 'rock') {
      continue;
    }

    const blockMatKey = mats.blocks[block.material] ? block.material : 'concrete';
    const blockMat = mats.blocks[blockMatKey];
    const casts = !isSoftwareGl && block.castShadow !== false;

    if (block.kind === 'ramp') {
      pushStaticGeo(
        `blk_${blockMatKey}`,
        blockMat,
        createRampGeometry(block),
        block.x,
        block.y,
        block.z,
        !isSoftwareGl,
        true,
      );
      continue;
    }

    pushStaticGeo(
      `blk_${blockMatKey}`,
      blockMat,
      new THREE.BoxGeometry(block.w, block.h, block.d),
      block.x,
      block.y + block.h / 2,
      block.z,
      casts,
      true,
    );

    // Rich architectural secondary & accent details merged directly into material batches
    if (block.kind === 'building') {
      // Dark foundation plinth
      pushStaticGeo(
        'blk_concrete_dark',
        mats.blocks.concrete_dark,
        new THREE.BoxGeometry(block.w + 0.3, 0.45, block.d + 0.3),
        block.x,
        block.y + 0.225,
        block.z,
        false,
        true,
      );

      // Recessed tactical window bands on front & back faces
      const winCount = Math.max(2, Math.floor(block.w / 4.2));
      for (let wi = 0; wi < winCount; wi++) {
        const wx = block.x - block.w / 2 + ((wi + 0.5) / winCount) * block.w;
        const wy = block.y + block.h * 0.58;
        pushStaticGeo(
          'windowGlass',
          mats.windowGlass,
          new THREE.BoxGeometry(1.7, 1.15, 0.14),
          wx,
          wy,
          block.z + block.d / 2 + 0.02,
          false,
          false,
        );
        pushStaticGeo(
          'windowGlass',
          mats.windowGlass,
          new THREE.BoxGeometry(1.7, 1.15, 0.14),
          wx,
          wy,
          block.z - block.d / 2 - 0.02,
          false,
          false,
        );
      }

      // Rooftop comms antenna mast on corner
      pushStaticGeo(
        'antennaMetal',
        mats.antennaMetal,
        new THREE.CylinderGeometry(0.05, 0.08, 3.6, 6),
        block.x + block.w / 2 - 0.9,
        block.y + block.h + 1.8,
        block.z - block.d / 2 + 0.9,
        false,
        false,
      );
      pushStaticGeo(
        'antennaMetal',
        mats.antennaMetal,
        new THREE.BoxGeometry(1.1, 0.06, 0.06),
        block.x + block.w / 2 - 0.9,
        block.y + block.h + 3.1,
        block.z - block.d / 2 + 0.9,
        false,
        false,
      );
    }

    // Tilted glossy solar panel frame for Mesa Foundry solar collectors
    if (block.kind === 'solar_panel') {
      pushStaticGeo(
        'blk_solar',
        mats.blocks.solar,
        new THREE.BoxGeometry(block.w + 0.3, 0.16, block.d + 0.5),
        block.x,
        block.y + block.h + 0.15,
        block.z,
        !isSoftwareGl && !isMobile,
        true,
        0.24,
      );
    }
  }

  for (const bucket of batchMap.values()) {
    if (bucket.geos.length === 0) continue;
    const merged = mergeGeometries(bucket.geos, false);
    for (const g of bucket.geos) g.dispose();
    if (!merged) continue;
    trackGeo(merged);
    const batchMesh = new THREE.Mesh(merged, bucket.material);
    batchMesh.castShadow = bucket.castShadow;
    batchMesh.receiveShadow = bucket.receiveShadow;
    freezeStatic(batchMesh);
    group.add(batchMesh);
  }

  // 4. Instanced Multi-Tier Conifer Pine Trees (trunks + 3 foliage cone layers with tint variation)
  if (map.trees.length > 0) {
    const count = map.trees.length;
    const trunkGeo = trackGeo(new THREE.CylinderGeometry(0.32, 0.48, 3.4, 6));
    const cone1Geo = trackGeo(new THREE.ConeGeometry(2.35, 3.8, 7));
    const cone2Geo = trackGeo(new THREE.ConeGeometry(1.85, 3.4, 7));
    const cone3Geo = trackGeo(new THREE.ConeGeometry(1.2, 2.8, 7));

    const trunkInst = new THREE.InstancedMesh(trunkGeo, mats.treeBark, count);
    const cone1Inst = new THREE.InstancedMesh(cone1Geo, mats.pineFoliage, count);
    const cone2Inst = new THREE.InstancedMesh(cone2Geo, mats.pineFoliage, count);
    const cone3Inst = new THREE.InstancedMesh(cone3Geo, mats.pineFoliage, count);

    const castFoliageShadow = !isSoftwareGl && !isMobile;
    trunkInst.castShadow = castFoliageShadow;
    cone1Inst.castShadow = castFoliageShadow;
    cone2Inst.castShadow = false;

    const tintColor = new THREE.Color();
    map.trees.forEach((tree, i) => {
      const gy = groundHeightAt(map.id, tree.x, tree.z);
      const sc = tree.scale;

      // Trunk grounded flush
      dummy.position.set(tree.x, gy + 1.65 * sc, tree.z);
      dummy.rotation.set(0, i * 1.1, 0);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(i, dummy.matrix);

      // Lower canopy tier
      dummy.position.set(tree.x, gy + 4.1 * sc, tree.z);
      dummy.updateMatrix();
      cone1Inst.setMatrixAt(i, dummy.matrix);

      // Mid canopy tier
      dummy.position.set(tree.x, gy + 6.1 * sc, tree.z);
      dummy.updateMatrix();
      cone2Inst.setMatrixAt(i, dummy.matrix);

      // Top spire tier
      dummy.position.set(tree.x, gy + 7.8 * sc, tree.z);
      dummy.updateMatrix();
      cone3Inst.setMatrixAt(i, dummy.matrix);

      tintColor.setRGB(0.2 * tree.tint, 0.34 * tree.tint, 0.22 * tree.tint);
      cone1Inst.setColorAt(i, tintColor);
      cone2Inst.setColorAt(i, tintColor);
      cone3Inst.setColorAt(i, tintColor);
    });

    for (const inst of [trunkInst, cone1Inst, cone2Inst, cone3Inst]) {
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      inst.computeBoundingSphere();
      freezeStatic(inst);
      group.add(inst);
    }
  }

  // 5. Instanced Faceted Boulders & Canyon Monoliths (crisp low-poly detail=0 cuts vertex load 75%)
  if (map.rocks.length > 0) {
    const rockGeo = trackGeo(new THREE.DodecahedronGeometry(1.0, 0));
    const rockMat = map.groundType === 'alpine' ? mats.rockAlpine : mats.rockDesert;
    const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, map.rocks.length);
    rockInst.castShadow = !isSoftwareGl && !isMobile;
    rockInst.receiveShadow = true;

    const tintColor = new THREE.Color();
    map.rocks.forEach((rk, i) => {
      const gy = groundHeightAt(map.id, rk.x, rk.z);
      dummy.position.set(rk.x, gy + rk.sy * 0.45, rk.z);
      dummy.rotation.set(0.15 * (i % 3), rk.rotY, 0.1 * (i % 2));
      dummy.scale.set(rk.sx, rk.sy, rk.sz);
      dummy.updateMatrix();
      rockInst.setMatrixAt(i, dummy.matrix);

      if (map.groundType === 'alpine') {
        tintColor.setRGB(0.44 * rk.tint, 0.46 * rk.tint, 0.49 * rk.tint);
      } else {
        tintColor.setRGB(0.68 * rk.tint, 0.43 * rk.tint, 0.28 * rk.tint);
      }
      rockInst.setColorAt(i, tintColor);
    });

    rockInst.instanceMatrix.needsUpdate = true;
    if (rockInst.instanceColor) rockInst.instanceColor.needsUpdate = true;
    rockInst.computeBoundingSphere();
    freezeStatic(rockInst);
    group.add(rockInst);
  }

  return {
    group,
    dispose: () => {
      sky.dispose();
      for (const g of geosToDispose) g.dispose();
    },
  };
}

interface SharedPracticeAssets {
  steelMat: THREE.MeshStandardMaterial;
  plateMat: THREE.MeshStandardMaterial;
  bullseyeMat: THREE.MeshStandardMaterial;
  headMat: THREE.MeshStandardMaterial;
  standGeo: THREE.BoxGeometry;
  postGeo: THREE.CylinderGeometry;
  bodyGeo: THREE.BoxGeometry;
  centerGeo: THREE.CylinderGeometry;
  headGeo: THREE.CylinderGeometry;
}

let sharedPracticeAssets: SharedPracticeAssets | null = null;
function getPracticeAssets(): SharedPracticeAssets {
  if (!sharedPracticeAssets) {
    sharedPracticeAssets = {
      steelMat: new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.72 }),
      plateMat: new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.4, metalness: 0.55 }),
      bullseyeMat: new THREE.MeshStandardMaterial({
        color: 0xe5a024,
        roughness: 0.3,
        metalness: 0.4,
        emissive: 0xe5a024,
        emissiveIntensity: 0.25,
      }),
      headMat: new THREE.MeshStandardMaterial({
        color: 0xef4444,
        roughness: 0.35,
        metalness: 0.45,
        emissive: 0xef4444,
        emissiveIntensity: 0.2,
      }),
      standGeo: new THREE.BoxGeometry(0.7, 0.14, 0.5),
      postGeo: new THREE.CylinderGeometry(0.06, 0.06, 0.85, 6),
      bodyGeo: new THREE.BoxGeometry(0.68, 0.82, 0.12),
      centerGeo: new THREE.CylinderGeometry(0.14, 0.14, 0.14, 12),
      headGeo: new THREE.CylinderGeometry(0.19, 0.19, 0.12, 12),
    };
  }
  return sharedPracticeAssets;
}

/**
 * Builds armored steel silhouette targets for Solo Practice Range warmup (shared GPU buffers).
 */
export function createPracticeTarget(
  id: string,
  baseX: number,
  baseY: number,
  baseZ: number,
  moveAxis: 'x' | 'z' | 'none',
  moveAmp: number,
  moveSpeed: number,
  phase: number,
): PracticeTargetRig {
  const root = new THREE.Group();
  const a = getPracticeAssets();

  const stand = new THREE.Mesh(a.standGeo, a.steelMat);
  stand.position.y = 0.07;
  const post = new THREE.Mesh(a.postGeo, a.steelMat);
  post.position.y = 0.45;
  const body = new THREE.Mesh(a.bodyGeo, a.plateMat);
  body.position.y = 1.02;
  body.castShadow = true;
  const center = new THREE.Mesh(a.centerGeo, a.bullseyeMat);
  center.rotation.x = Math.PI / 2;
  center.position.y = 1.02;
  const head = new THREE.Mesh(a.headGeo, a.headMat);
  head.rotation.x = Math.PI / 2;
  head.position.y = 1.58;
  head.castShadow = true;

  root.add(stand, post, body, center, head);
  root.position.set(baseX, baseY, baseZ);

  return {
    id,
    root,
    baseX,
    baseY,
    baseZ,
    moveAxis,
    moveAmp,
    moveSpeed,
    phase,
    hp: 100,
    alive: true,
    respawnAt: 0,
    dispose: () => {
      // Shared GPU geometries & materials persist cleanly across target respawns
    },
  };
}
