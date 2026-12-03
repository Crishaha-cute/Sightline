import { groundHeightAt, type MapBlock, type MapDefinition } from './maps.ts';
import { KNIFE_CONFIG, SNIPER_CONFIG, type PlayerInputState, type Vec3, type WeaponId } from './types.ts';

export interface PhysicsBody {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  grounded: boolean;
}

export interface RayHitResult {
  distance: number;
  point: Vec3;
  normal: Vec3;
  blockId?: string;
}

export interface PlayerHitTarget {
  id: string;
  x: number;
  y: number;
  z: number;
  yaw?: number;
  crouching?: boolean;
  lean?: number;
  alive: boolean;
  spawnProtected?: boolean;
}

/**
 * Computes authoritative eye/head world offset accounting for crouch stance and Q/E lateral lean.
 */
export function getPlayerEyePosition(p: {
  x: number;
  y: number;
  z: number;
  yaw?: number;
  crouching?: boolean;
  lean?: number;
}): Vec3 {
  const yaw = p.yaw ?? 0;
  const lean = Math.max(-1, Math.min(1, p.lean ?? 0));
  const baseEye = p.crouching ? SNIPER_CONFIG.crouchEyeHeight : SNIPER_CONFIG.eyeHeight;
  // Local right vector for yaw (forward is (-sinY, 0, -cosY), right is (cosY, 0, -sinY))
  const rightX = Math.cos(yaw);
  const rightZ = -Math.sin(yaw);
  const sideShift = lean * SNIPER_CONFIG.leanOffset;
  const leanDrop = Math.abs(lean) * 0.08;
  return {
    x: p.x + rightX * sideShift,
    y: p.y + baseEye - leanDrop,
    z: p.z + rightZ * sideShift,
  };
}

export interface PlayerRayHit {
  targetId: string;
  hitPart: 'head' | 'body';
  distance: number;
  point: Vec3;
}

/**
 * Computes surface height of a sloped ramp block at (x, z), or null if outside footprint.
 */
export function getRampSurfaceY(block: MapBlock, x: number, z: number, pad = 0): number | null {
  const minX = block.x - block.w / 2 - pad;
  const maxX = block.x + block.w / 2 + pad;
  const minZ = block.z - block.d / 2 - pad;
  const maxZ = block.z + block.d / 2 + pad;

  if (x < minX || x > maxX || z < minZ || z > maxZ) return null;

  let t = 0;
  switch (block.rampDir) {
    case '+x':
      t = (x - (block.x - block.w / 2)) / block.w;
      break;
    case '-x':
      t = (block.x + block.w / 2 - x) / block.w;
      break;
    case '+z':
      t = (z - (block.z - block.d / 2)) / block.d;
      break;
    case '-z':
      t = (block.z + block.d / 2 - z) / block.d;
      break;
    default:
      t = 1;
  }

  const clamped = Math.max(0, Math.min(1, t));
  return block.y + clamped * block.h;
}

/**
 * Shared deterministic player movement + collision solver (used identically on server and client).
 */
export function stepPlayerPhysics(
  body: PhysicsBody,
  input: Pick<PlayerInputState, 'forward' | 'right' | 'jump' | 'sprint' | 'aiming' | 'yaw'> & {
    crouching?: boolean;
    weapon?: WeaponId;
  },
  map: MapDefinition,
  rawDt: number,
): void {
  const dt = Math.max(0.001, Math.min(rawDt, 0.05));
  const r = SNIPER_CONFIG.playerRadius;
  const h = input.crouching ? SNIPER_CONFIG.crouchHeight : SNIPER_CONFIG.playerHeight;

  // Clamp directional input length to 1
  let fwd = Math.max(-1, Math.min(1, input.forward));
  let strafe = Math.max(-1, Math.min(1, input.right));
  const len = Math.hypot(fwd, strafe);
  if (len > 1) {
    fwd /= len;
    strafe /= len;
  }

  // Compute movement speed based on stance & equipped weapon
  const isKnife = input.weapon === 'knife';
  let moveSpeed: number = SNIPER_CONFIG.walkSpeed;
  if (input.crouching) {
    moveSpeed = input.aiming && !isKnife ? SNIPER_CONFIG.crouchSpeed * 0.78 : SNIPER_CONFIG.crouchSpeed;
  } else if (input.aiming && !isKnife) {
    moveSpeed = SNIPER_CONFIG.aimSpeed;
  } else if (input.sprint && fwd > 0.25) {
    moveSpeed = SNIPER_CONFIG.sprintSpeed;
  }
  if (isKnife) {
    moveSpeed *= KNIFE_CONFIG.speedMultiplier;
  }

  // Forward direction from yaw (yaw = 0 faces -Z)
  const sinY = Math.sin(input.yaw);
  const cosY = Math.cos(input.yaw);
  const forwardX = -sinY;
  const forwardZ = -cosY;
  const rightX = cosY;
  const rightZ = -sinY;

  const targetVx = (forwardX * fwd + rightX * strafe) * moveSpeed;
  const targetVz = (forwardZ * fwd + rightZ * strafe) * moveSpeed;

  // Snappy ground accel, slight air control
  const accel = body.grounded ? 18 : 6.5;
  const blend = 1 - Math.exp(-accel * dt);
  body.vx += (targetVx - body.vx) * blend;
  body.vz += (targetVz - body.vz) * blend;

  // Jump
  if (input.jump && body.grounded) {
    body.vy = SNIPER_CONFIG.jumpVelocity;
    body.grounded = false;
  }

  // Gravity
  body.vy -= SNIPER_CONFIG.gravity * dt;
  if (body.vy < -32) body.vy = -32;

  // Integrate horizontal movement
  let nextX = body.x + body.vx * dt;
  let nextZ = body.z + body.vz * dt;
  let nextY = body.y + body.vy * dt;

  // Clamp inside playable arena perimeter
  const limit = map.playableHalfSize - r;
  if (nextX < -limit) {
    nextX = -limit;
    body.vx = 0;
  } else if (nextX > limit) {
    nextX = limit;
    body.vx = 0;
  }
  if (nextZ < -limit) {
    nextZ = -limit;
    body.vz = 0;
  } else if (nextZ > limit) {
    nextZ = limit;
    body.vz = 0;
  }

  // 1. Evaluate highest walkable support under player (terrain + ramps + solid block tops)
  const stepUpAllowance = 0.65;
  let supportY = groundHeightAt(map.id, nextX, nextZ);

  for (const block of map.blocks) {
    if (block.kind === 'ramp') {
      const rampY = getRampSurfaceY(block, nextX, nextZ, r * 0.35);
      if (rampY !== null && body.y + stepUpAllowance >= rampY - 0.35) {
        if (rampY > supportY) supportY = rampY;
      }
    } else {
      const minX = block.x - block.w / 2 - r * 0.72;
      const maxX = block.x + block.w / 2 + r * 0.72;
      const minZ = block.z - block.d / 2 - r * 0.72;
      const maxZ = block.z + block.d / 2 + r * 0.72;
      const topY = block.y + block.h;
      if (nextX >= minX && nextX <= maxX && nextZ >= minZ && nextZ <= maxZ) {
        if (body.y + stepUpAllowance >= topY && nextY <= topY + 0.15) {
          if (topY > supportY) supportY = topY;
        }
      }
    }
  }

  // Resolve vertical landing / ceiling
  if (nextY <= supportY) {
    nextY = supportY;
    body.vy = 0;
    body.grounded = true;
  } else {
    body.grounded = false;
  }

  // 2. Resolve horizontal collisions against solid AABB blocks & tree trunks
  for (let pass = 0; pass < 2; pass++) {
    for (const block of map.blocks) {
      if (block.kind === 'ramp') {
        // Only block from sides of a ramp if player is well below the ramp surface
        const rampY = getRampSurfaceY(block, nextX, nextZ, r);
        if (rampY !== null && nextY + stepUpAllowance >= rampY - 0.15) {
          continue;
        }
      }

      const bMinY = block.y;
      const bMaxY = block.y + block.h;

      // Skip if player is above top surface or below bottom (e.g. walking under skybridge or tower deck)
      if (nextY >= bMaxY - 0.25 || nextY + h <= bMinY + 0.1) continue;

      const halfW = block.w / 2 + r;
      const halfD = block.d / 2 + r;
      const dx = nextX - block.x;
      const dz = nextZ - block.z;

      if (Math.abs(dx) < halfW && Math.abs(dz) < halfD) {
        // Check ceiling hit if jumping into underside of bridge/deck
        if (body.vy > 0 && body.y + h <= bMinY + 0.3) {
          nextY = bMinY - h;
          body.vy = 0;
          continue;
        }

        const penX = halfW - Math.abs(dx);
        const penZ = halfD - Math.abs(dz);
        if (penX < penZ) {
          nextX += dx >= 0 ? penX : -penX;
          body.vx = 0;
        } else {
          nextZ += dz >= 0 ? penZ : -penZ;
          body.vz = 0;
        }
      }
    }

    // Tree trunk circle collisions
    for (const tree of map.trees) {
      if (Math.abs(tree.x) > map.playableHalfSize + 2 || Math.abs(tree.z) > map.playableHalfSize + 2) {
        continue;
      }
      const tr = tree.trunkRadius * tree.scale + r;
      const dx = nextX - tree.x;
      const dz = nextZ - tree.z;
      const distSq = dx * dx + dz * dz;
      if (distSq < tr * tr && distSq > 1e-6) {
        const dist = Math.sqrt(distSq);
        const push = tr - dist;
        nextX += (dx / dist) * push;
        nextZ += (dz / dist) * push;
      }
    }
  }

  // Re-evaluate ramp height smoothly after horizontal adjustment
  for (const block of map.blocks) {
    if (block.kind === 'ramp') {
      const rampY = getRampSurfaceY(block, nextX, nextZ, r * 0.25);
      if (rampY !== null && nextY <= rampY + 0.28 && nextY + stepUpAllowance >= rampY - 0.15) {
        if (body.vy <= 0.1) {
          nextY = rampY;
          body.vy = 0;
          body.grounded = true;
        }
      }
    }
  }

  body.x = nextX;
  body.y = nextY;
  body.z = nextZ;
}

/**
 * Slab-method Ray vs AABB intersection. Returns hit distance or null.
 */
function intersectRayAABB(
  origin: Vec3,
  dir: Vec3,
  minX: number,
  minY: number,
  minZ: number,
  maxX: number,
  maxY: number,
  maxZ: number,
  maxDist: number,
): { dist: number; normal: Vec3 } | null {
  let tmin = 0.001;
  let tmax = maxDist;
  let nx = 0;
  let ny = 0;
  let nz = 0;

  // X slab
  if (Math.abs(dir.x) < 1e-8) {
    if (origin.x < minX || origin.x > maxX) return null;
  } else {
    const inv = 1 / dir.x;
    let t1 = (minX - origin.x) * inv;
    let t2 = (maxX - origin.x) * inv;
    let sign = -1;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
      sign = 1;
    }
    if (t1 > tmin) {
      tmin = t1;
      nx = sign;
      ny = 0;
      nz = 0;
    }
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }

  // Y slab
  if (Math.abs(dir.y) < 1e-8) {
    if (origin.y < minY || origin.y > maxY) return null;
  } else {
    const inv = 1 / dir.y;
    let t1 = (minY - origin.y) * inv;
    let t2 = (maxY - origin.y) * inv;
    let sign = -1;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
      sign = 1;
    }
    if (t1 > tmin) {
      tmin = t1;
      nx = 0;
      ny = sign;
      nz = 0;
    }
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }

  // Z slab
  if (Math.abs(dir.z) < 1e-8) {
    if (origin.z < minZ || origin.z > maxZ) return null;
  } else {
    const inv = 1 / dir.z;
    let t1 = (minZ - origin.z) * inv;
    let t2 = (maxZ - origin.z) * inv;
    let sign = -1;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
      sign = 1;
    }
    if (t1 > tmin) {
      tmin = t1;
      nx = 0;
      ny = 0;
      nz = sign;
    }
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }

  if (tmin < 0.001 || tmin > maxDist) return null;
  return { dist: tmin, normal: { x: nx, y: ny, z: nz } };
}

/**
 * Ray vs Sphere intersection (for precise sniper headshot detection).
 */
function intersectRaySphere(
  origin: Vec3,
  dir: Vec3,
  center: Vec3,
  radius: number,
  maxDist: number,
): number | null {
  const ocX = origin.x - center.x;
  const ocY = origin.y - center.y;
  const ocZ = origin.z - center.z;
  const b = ocX * dir.x + ocY * dir.y + ocZ * dir.z;
  const c = ocX * ocX + ocY * ocY + ocZ * ocZ - radius * radius;
  const disc = b * b - c;
  if (disc < 0) return null;
  const sqrtD = Math.sqrt(disc);
  const t1 = -b - sqrtD;
  if (t1 >= 0.01 && t1 <= maxDist) return t1;
  const t2 = -b + sqrtD;
  if (t2 >= 0.01 && t2 <= maxDist) return t2;
  return null;
}

/**
 * Authoritative raycast against map architecture, tree trunks, and ground surface.
 */
export function raycastWorld(
  map: MapDefinition,
  origin: Vec3,
  dir: Vec3,
  maxDist: number = SNIPER_CONFIG.maxRange,
): RayHitResult | null {
  let closestDist = maxDist;
  let closestNormal: Vec3 = { x: 0, y: 1, z: 0 };
  let hitBlockId: string | undefined;
  let hitFound = false;

  // Test all map blocks
  for (const b of map.blocks) {
    const minX = b.x - b.w / 2;
    const maxX = b.x + b.w / 2;
    const minY = b.y;
    const maxY = b.y + b.h;
    const minZ = b.z - b.d / 2;
    const maxZ = b.z + b.d / 2;

    const hit = intersectRayAABB(origin, dir, minX, minY, minZ, maxX, maxY, maxZ, closestDist);
    if (hit) {
      // For ramps, verify the hit point is at or below the ramp slope so shots over the low end aren't blocked by bounding box air
      if (b.kind === 'ramp') {
        const px = origin.x + dir.x * hit.dist;
        const py = origin.y + dir.y * hit.dist;
        const pz = origin.z + dir.z * hit.dist;
        const surfY = getRampSurfaceY(b, px, pz, 0.05);
        if (surfY !== null && py > surfY + 0.15) {
          // March briefly through ramp AABB to check actual sloped surface
          const stepCount = 12;
          let rampHitT: number | null = null;
          for (let s = 1; s <= stepCount; s++) {
            const tSample = hit.dist + (s / stepCount) * Math.max(b.w, b.d);
            if (tSample > closestDist) break;
            const sx = origin.x + dir.x * tSample;
            const sy = origin.y + dir.y * tSample;
            const sz = origin.z + dir.z * tSample;
            const rY = getRampSurfaceY(b, sx, sz, 0);
            if (rY === null) break;
            if (sy <= rY) {
              rampHitT = tSample;
              break;
            }
          }
          if (rampHitT !== null && rampHitT < closestDist) {
            closestDist = rampHitT;
            closestNormal = { x: 0, y: 1, z: 0 };
            hitBlockId = b.id;
            hitFound = true;
          }
          continue;
        }
      }

      closestDist = hit.dist;
      closestNormal = hit.normal;
      hitBlockId = b.id;
      hitFound = true;
    }
  }

  // Test interior tree trunks (thin vertical boxes)
  for (const tree of map.trees) {
    if (Math.abs(tree.x) > map.playableHalfSize + 10 || Math.abs(tree.z) > map.playableHalfSize + 10) {
      continue;
    }
    const r = tree.trunkRadius * tree.scale;
    const baseY = groundHeightAt(map.id, tree.x, tree.z);
    const hit = intersectRayAABB(
      origin,
      dir,
      tree.x - r,
      baseY,
      tree.z - r,
      tree.x + r,
      baseY + tree.trunkHeight * tree.scale,
      tree.z + r,
      closestDist,
    );
    if (hit) {
      closestDist = hit.dist;
      closestNormal = hit.normal;
      hitBlockId = 'tree_trunk';
      hitFound = true;
    }
  }

  // Test ground plane intersection (y = 0 inside central arena, plus heightfield sampling for rim)
  if (dir.y < -0.0001) {
    const tGround = -origin.y / dir.y;
    if (tGround > 0.05 && tGround < closestDist) {
      closestDist = tGround;
      closestNormal = { x: 0, y: 1, z: 0 };
      hitBlockId = 'ground';
      hitFound = true;
    }
  }

  if (!hitFound) return null;

  return {
    distance: closestDist,
    point: {
      x: origin.x + dir.x * closestDist,
      y: origin.y + dir.y * closestDist,
      z: origin.z + dir.z * closestDist,
    },
    normal: closestNormal,
    blockId: hitBlockId,
  };
}

/**
 * Authoritative Ray vs Players Hitbox test (checks head sphere + torso/legs AABB).
 * Prioritizes headshots cleanly when a shot grazes both head and upper shoulders.
 */
export function raycastPlayers(
  origin: Vec3,
  dir: Vec3,
  maxDist: number,
  shooterId: string,
  players: PlayerHitTarget[],
): PlayerRayHit | null {
  let bestHit: PlayerRayHit | null = null;
  let bestDist = maxDist;

  for (const p of players) {
    if (p.id === shooterId || !p.alive) continue;

    // Head hitbox sphere shifts smoothly with crouch and Q/E lean
    const headCenter = getPlayerEyePosition(p);
    const headT = intersectRaySphere(origin, dir, headCenter, SNIPER_CONFIG.headRadius + 0.03, bestDist);

    // Body hitbox AABB (shifts upper half slightly with lean and compresses vertically when crouching)
    const yaw = p.yaw ?? 0;
    const lean = Math.max(-1, Math.min(1, p.lean ?? 0));
    const torsoShift = lean * SNIPER_CONFIG.leanOffset * 0.45;
    const torsoX = p.x + Math.cos(yaw) * torsoShift;
    const torsoZ = p.z - Math.sin(yaw) * torsoShift;
    const bodyTop = p.crouching ? 0.92 : 1.38;
    const bodyHalfW = 0.36;
    const bodyHit = intersectRayAABB(
      origin,
      dir,
      torsoX - bodyHalfW,
      p.y + 0.02,
      torsoZ - bodyHalfW,
      torsoX + bodyHalfW,
      p.y + bodyTop,
      torsoZ + bodyHalfW,
      bestDist,
    );

    // If head hit is valid and not significantly behind body hit, award headshot
    if (headT !== null && (!bodyHit || headT <= bodyHit.dist + 0.22)) {
      bestDist = headT;
      bestHit = {
        targetId: p.id,
        hitPart: 'head',
        distance: headT,
        point: {
          x: origin.x + dir.x * headT,
          y: origin.y + dir.y * headT,
          z: origin.z + dir.z * headT,
        },
      };
    } else if (bodyHit !== null && bodyHit.dist < bestDist) {
      bestDist = bodyHit.dist;
      bestHit = {
        targetId: p.id,
        hitPart: 'body',
        distance: bodyHit.dist,
        point: {
          x: origin.x + dir.x * bodyHit.dist,
          y: origin.y + dir.y * bodyHit.dist,
          z: origin.z + dir.z * bodyHit.dist,
        },
      };
    }
  }

  return bestHit;
}
