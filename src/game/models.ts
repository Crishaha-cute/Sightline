import * as THREE from 'three';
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
  const localGeos: THREE.BufferGeometry[] = [];
  const localMats: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    localGeos.push(g);
    return g;
  };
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
  const contactShadow = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.45, 18)), shadowMat);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.02;
  root.add(contactShadow);

  // Left & Right articulated legs pivoted at hip (y = 0.78)
  const buildLeg = (sideX: number): THREE.Group => {
    const leg = new THREE.Group();
    leg.position.set(sideX, 0.78, 0);

    const thigh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.18, 0.42, 0.2)), suitMat);
    thigh.position.y = -0.21;
    thigh.castShadow = true;
    leg.add(thigh);

    const kneePad = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.16, 0.12, 0.08)), armorMat);
    kneePad.position.set(0, -0.4, -0.1);
    leg.add(kneePad);

    const shin = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.15, 0.34, 0.17)), suitMat);
    shin.position.y = -0.56;
    shin.castShadow = true;
    leg.add(shin);

    const boot = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.17, 0.14, 0.28)), bootMat);
    boot.position.set(0, -0.71, -0.04);
    boot.castShadow = true;
    leg.add(boot);

    return leg;
  };

  const leftLeg = buildLeg(-0.14);
  const rightLeg = buildLeg(0.14);
  root.add(leftLeg, rightLeg);

  // Pelvis / Tactical Belt
  const pelvis = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.44, 0.18, 0.26)), armorMat);
  pelvis.position.y = 0.84;
  pelvis.castShadow = true;
  root.add(pelvis);

  // Upper body group (rotates slightly with pitch)
  const upperBody = new THREE.Group();
  upperBody.position.set(0, 0.92, 0);
  root.add(upperBody);

  // Torso + Plate Carrier Vest
  const torso = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.48, 0.52, 0.28)), suitMat);
  torso.position.y = 0.26;
  torso.castShadow = true;
  upperBody.add(torso);

  const vest = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.51, 0.42, 0.33)), armorMat);
  vest.position.y = 0.28;
  vest.castShadow = true;
  upperBody.add(vest);

  // Team accent shoulder trim strips & chest patch
  const chestTrim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.28, 0.06, 0.35)), accentMat);
  chestTrim.position.y = 0.4;
  upperBody.add(chestTrim);

  // Tactical backpack
  const pack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 0.38, 0.16)), armorMat);
  pack.position.set(0, 0.28, 0.22);
  pack.castShadow = true;
  upperBody.add(pack);

  // Shoulders & Arms gripping the sniper rifle
  const leftShoulder = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.16, 0.16, 0.18)), accentMat);
  leftShoulder.position.set(-0.31, 0.44, -0.02);
  upperBody.add(leftShoulder);

  const rightShoulder = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.16, 0.16, 0.18)), accentMat);
  rightShoulder.position.set(0.31, 0.44, -0.02);
  upperBody.add(rightShoulder);

  const leftArm = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.13, 0.13, 0.52)), suitMat);
  leftArm.position.set(-0.18, 0.33, -0.26);
  leftArm.rotation.y = -0.35;
  leftArm.castShadow = true;
  upperBody.add(leftArm);

  const rightArm = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.13, 0.13, 0.44)), suitMat);
  rightArm.position.set(0.24, 0.32, -0.18);
  rightArm.rotation.y = 0.14;
  rightArm.castShadow = true;
  upperBody.add(rightArm);

  // Head + Tactical Recon Helmet + Visor
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.64, 0);
  upperBody.add(headGroup);

  const headMesh = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.16, 14, 12)), armorMat);
  headMesh.castShadow = true;
  headGroup.add(headMesh);

  // Helmet dome
  const helmet = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.19, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62)),
    armorMat,
  );
  helmet.position.y = 0.03;
  helmet.castShadow = true;
  headGroup.add(helmet);

  // Glowing tactical optic visor facing -Z
  const visor = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 0.08, 0.09)), visorMat);
  visor.position.set(0, 0.01, -0.14);
  headGroup.add(visor);

  // Helmet accent strip
  const helmetStrip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.05, 0.06, 0.34)), accentMat);
  helmetStrip.position.set(0, 0.19, 0.01);
  headGroup.add(helmetStrip);

  // Composite 9-Part M98 Bolt-Action Sniper Rifle
  const rifleGroup = new THREE.Group();
  rifleGroup.position.set(0.22, 0.35, -0.26);
  upperBody.add(rifleGroup);

  // 1. Main Receiver
  const receiver = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.075, 0.1, 0.54)), mats.gunPolymer);
  receiver.castShadow = true;
  rifleGroup.add(receiver);

  // 2. Buttstock + Cheek Rest
  const stock = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.065, 0.12, 0.34)), mats.gunPolymer);
  stock.position.set(0, -0.02, 0.38);
  rifleGroup.add(stock);

  const cheekRest = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.055, 0.045, 0.18)), accentMat);
  cheekRest.position.set(0, 0.05, 0.34);
  rifleGroup.add(cheekRest);

  // 3. Long Fluted Precision Barrel
  const barrel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.022, 0.028, 0.92, 10)), mats.gunMetal);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.025, -0.68);
  barrel.castShadow = true;
  rifleGroup.add(barrel);

  // 4. Tactical Muzzle Brake
  const muzzleBrake = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.055, 0.048, 0.13)), mats.gunMetal);
  muzzleBrake.position.set(0, 0.025, -1.16);
  rifleGroup.add(muzzleBrake);

  // 5. Detachable 5-Round Box Magazine
  const magazine = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.05, 0.14, 0.12)), mats.gunMetal);
  magazine.position.set(0, -0.1, -0.04);
  magazine.rotation.x = 0.12;
  rifleGroup.add(magazine);

  // 6. Variable-Zoom Optic Scope Tube + Mount Rings
  const scopeTube = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.032, 0.028, 0.38, 12)), mats.gunMetal);
  scopeTube.rotation.x = Math.PI / 2;
  scopeTube.position.set(0, 0.11, -0.06);
  rifleGroup.add(scopeTube);

  const scopeBell = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.042, 0.032, 0.1, 12)), mats.gunMetal);
  scopeBell.rotation.x = Math.PI / 2;
  scopeBell.position.set(0, 0.11, -0.27);
  rifleGroup.add(scopeBell);

  // 7. Reflective Front Objective Lens
  const lensMesh = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.036, 12)), mats.scopeLens);
  lensMesh.position.set(0, 0.11, -0.322);
  lensMesh.rotation.y = Math.PI;
  rifleGroup.add(lensMesh);

  // 8. Folded Bipod
  const bipodL = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.01, 0.01, 0.24, 6)), mats.gunMetal);
  bipodL.rotation.x = Math.PI / 2;
  bipodL.position.set(-0.045, -0.04, -0.58);
  rifleGroup.add(bipodL);
  const bipodR = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.01, 0.01, 0.24, 6)), mats.gunMetal);
  bipodR.rotation.x = Math.PI / 2;
  bipodR.position.set(0.045, -0.04, -0.58);
  rifleGroup.add(bipodR);

  // 9. Bolt Action Handle
  const boltHandle = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.01, 0.01, 0.08, 6)), mats.antennaMetal);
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
  const shieldRing = new THREE.Mesh(trackGeo(new THREE.RingGeometry(0.55, 0.68, 24)), shieldRingMat);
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
  const hpBg = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.92, 0.09)), hpBgMat);
  const hpBarFill = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.88, 0.055)), hpFillMat);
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
    muzzleAnchor,
    scopeGlint,
    shieldRing,
    nameSprite,
    hpBarFill,
    hpBarGroup,
    dispose: () => {
      for (const g of localGeos) g.dispose();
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
  const pushQuad = (a: number[], b: number[], c: number[], d: number[]) => {
    verts.push(...a, ...b, ...c, ...a, ...c, ...d);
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
 */
export function buildMapScene(
  map: MapDefinition,
  mats: MaterialLibrary,
  isSoftwareGl: boolean,
): { group: THREE.Group; dispose: () => void } {
  const group = new THREE.Group();
  const geosToDispose: THREE.BufferGeometry[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geosToDispose.push(g);
    return g;
  };

  // 1. Procedural Sky Dome
  const sky = createSkyDome(map);
  group.add(sky.mesh);

  // 2. Extended Outdoor Terrain Mesh (smoothly rises into natural cliffs/hills outside playable zone)
  const segs = isSoftwareGl ? 64 : 96;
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
  group.add(postInst);

  // 3. Architectural Blocks, Rooftops, Ramps, Containers, Watchtowers, Solar Panels
  for (const block of map.blocks) {
    if (block.kind === 'rock') {
      // Visual rock meshes are handled by the faceted rock InstancedMesh below so rocks look organic!
      continue;
    }

    const blockMat = mats.blocks[block.material] ?? mats.blocks.concrete;

    if (block.kind === 'ramp') {
      const rampGeo = trackGeo(createRampGeometry(block));
      const rampMesh = new THREE.Mesh(rampGeo, blockMat);
      rampMesh.position.set(block.x, block.y, block.z);
      rampMesh.castShadow = !isSoftwareGl;
      rampMesh.receiveShadow = true;
      group.add(rampMesh);
      continue;
    }

    const geo = trackGeo(new THREE.BoxGeometry(block.w, block.h, block.d));
    const mesh = new THREE.Mesh(geo, blockMat);
    mesh.position.set(block.x, block.y + block.h / 2, block.z);
    mesh.castShadow = !isSoftwareGl && block.castShadow !== false;
    mesh.receiveShadow = true;
    group.add(mesh);

    // Add rich architectural secondary & accent details to buildings (windows, cornice trim, comms antenna)
    if (block.kind === 'building') {
      // Dark foundation plinth
      const plinthGeo = trackGeo(new THREE.BoxGeometry(block.w + 0.3, 0.45, block.d + 0.3));
      const plinth = new THREE.Mesh(plinthGeo, mats.blocks.concrete_dark);
      plinth.position.set(block.x, block.y + 0.225, block.z);
      plinth.receiveShadow = true;
      group.add(plinth);

      // Recessed tactical window bands on front & back faces
      const winCount = Math.max(2, Math.floor(block.w / 4.2));
      const winGeo = trackGeo(new THREE.BoxGeometry(1.7, 1.15, 0.14));
      for (let wi = 0; wi < winCount; wi++) {
        const wx = block.x - block.w / 2 + ((wi + 0.5) / winCount) * block.w;
        const wy = block.y + block.h * 0.58;
        const winFront = new THREE.Mesh(winGeo, mats.windowGlass);
        winFront.position.set(wx, wy, block.z + block.d / 2 + 0.02);
        const winBack = new THREE.Mesh(winGeo, mats.windowGlass);
        winBack.position.set(wx, wy, block.z - block.d / 2 - 0.02);
        group.add(winFront, winBack);
      }

      // Rooftop comms antenna mast on corner
      const mastGeo = trackGeo(new THREE.CylinderGeometry(0.05, 0.08, 3.6, 8));
      const mast = new THREE.Mesh(mastGeo, mats.antennaMetal);
      mast.position.set(block.x + block.w / 2 - 0.9, block.y + block.h + 1.8, block.z - block.d / 2 + 0.9);
      group.add(mast);

      const crossbarGeo = trackGeo(new THREE.BoxGeometry(1.1, 0.06, 0.06));
      const crossbar = new THREE.Mesh(crossbarGeo, mats.antennaMetal);
      crossbar.position.set(block.x + block.w / 2 - 0.9, block.y + block.h + 3.1, block.z - block.d / 2 + 0.9);
      group.add(crossbar);
    }

    // Add tilted glossy solar panel frame for Mesa Foundry solar collectors
    if (block.kind === 'solar_panel') {
      const topPlateGeo = trackGeo(new THREE.BoxGeometry(block.w + 0.3, 0.16, block.d + 0.5));
      const topPlate = new THREE.Mesh(topPlateGeo, mats.blocks.solar);
      topPlate.position.set(block.x, block.y + block.h + 0.15, block.z);
      topPlate.rotation.x = 0.24;
      topPlate.castShadow = !isSoftwareGl;
      group.add(topPlate);
    }
  }

  // 4. Instanced Multi-Tier Conifer Pine Trees (trunks + 3 foliage cone layers with tint variation)
  if (map.trees.length > 0) {
    const count = map.trees.length;
    const trunkGeo = trackGeo(new THREE.CylinderGeometry(0.32, 0.48, 3.4, 7));
    const cone1Geo = trackGeo(new THREE.ConeGeometry(2.35, 3.8, 8));
    const cone2Geo = trackGeo(new THREE.ConeGeometry(1.85, 3.4, 8));
    const cone3Geo = trackGeo(new THREE.ConeGeometry(1.2, 2.8, 8));

    const trunkInst = new THREE.InstancedMesh(trunkGeo, mats.treeBark, count);
    const cone1Inst = new THREE.InstancedMesh(cone1Geo, mats.pineFoliage, count);
    const cone2Inst = new THREE.InstancedMesh(cone2Geo, mats.pineFoliage, count);
    const cone3Inst = new THREE.InstancedMesh(cone3Geo, mats.pineFoliage, count);

    trunkInst.castShadow = !isSoftwareGl;
    cone1Inst.castShadow = !isSoftwareGl;
    cone2Inst.castShadow = !isSoftwareGl;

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
      group.add(inst);
    }
  }

  // 5. Instanced Faceted Boulders & Canyon Monoliths
  if (map.rocks.length > 0) {
    const rockGeo = trackGeo(new THREE.DodecahedronGeometry(1.0, 1));
    const rockMat = map.groundType === 'alpine' ? mats.rockAlpine : mats.rockDesert;
    const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, map.rocks.length);
    rockInst.castShadow = !isSoftwareGl;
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

/**
 * Builds armored steel silhouette targets for Solo Practice Range warmup.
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
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  const steelMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.72 });
  const plateMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.4, metalness: 0.55 });
  const bullseyeMat = new THREE.MeshStandardMaterial({
    color: 0xe5a024,
    roughness: 0.3,
    metalness: 0.4,
    emissive: 0xe5a024,
    emissiveIntensity: 0.25,
  });
  const headMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    roughness: 0.35,
    metalness: 0.45,
    emissive: 0xef4444,
    emissiveIntensity: 0.2,
  });
  mats.push(steelMat, plateMat, bullseyeMat, headMat);

  const standGeo = new THREE.BoxGeometry(0.7, 0.14, 0.5);
  const postGeo = new THREE.CylinderGeometry(0.06, 0.06, 0.85, 8);
  const bodyGeo = new THREE.BoxGeometry(0.68, 0.82, 0.12);
  const centerGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.14, 16);
  const headGeo = new THREE.CylinderGeometry(0.19, 0.19, 0.12, 16);
  geos.push(standGeo, postGeo, bodyGeo, centerGeo, headGeo);

  const stand = new THREE.Mesh(standGeo, steelMat);
  stand.position.y = 0.07;
  const post = new THREE.Mesh(postGeo, steelMat);
  post.position.y = 0.45;
  const body = new THREE.Mesh(bodyGeo, plateMat);
  body.position.y = 1.02;
  body.castShadow = true;
  const center = new THREE.Mesh(centerGeo, bullseyeMat);
  center.rotation.x = Math.PI / 2;
  center.position.y = 1.02;
  const head = new THREE.Mesh(headGeo, headMat);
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
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
    },
  };
}
