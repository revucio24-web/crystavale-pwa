import * as THREE from 'three';
import { ATLAS_COLS, ATLAS_ROWS, BLOCKS, BlockId } from './blocks';
import { createItemCanvasTexture } from './textures';
import { ABYSS_CENTER, WATER_LEVEL, type VoxelWorld } from './world';

const _mat4 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _euler = new THREE.Euler();
const _color = new THREE.Color();
const _shadeColor = new THREE.Color();

function getBlockTopOffset(id: BlockId): number {
  const s = BLOCKS[id].shape;
  if (s === 'slab') return 0.5;
  if (s === 'stairs') return 0.55;
  if (s === 'bed') return 0.55;
  if (s === 'fence') return 1.25;
  if (s === 'campfire') return 0.34;
  return 1.0;
}

function isPointInsideSolidBlock(world: VoxelWorld, x: number, y: number, z: number): boolean {
  const b = world.getBlock(x, y, z);
  const def = BLOCKS[b];
  if (!def.solid) return false;
  const lx = x - Math.floor(x);
  const ly = y - Math.floor(y);
  const lz = z - Math.floor(z);
  switch (def.shape) {
    case 'slab':
      return ly <= 0.5;
    case 'stairs': {
      if (ly <= 0.5) return true;
      const facing = world.getFacing(x, y, z);
      if (facing === 1) return lx <= 0.5;
      if (facing === 2) return lz >= 0.5;
      if (facing === 3) return lx >= 0.5;
      return lz <= 0.5;
    }
    case 'bed':
      return lx >= 0.04 && lx <= 0.96 && lz >= 0.04 && lz <= 0.96 && ly <= 0.55;
    case 'fence':
      return lx >= 0.35 && lx <= 0.65 && lz >= 0.35 && lz <= 0.65;
    case 'campfire':
      return lx >= 0.1 && lx <= 0.9 && lz >= 0.1 && lz <= 0.9 && ly <= 0.34;
    case 'door_closed': {
      const facing = world.getFacing(x, y, z);
      return facing === 1 || facing === 3 ? lx >= 0.42 && lx <= 0.58 : lz >= 0.42 && lz <= 0.58;
    }
    default:
      return true;
  }
}

// Soft radial contact shadow texture generated once procedurally
let sharedContactShadowTex: THREE.CanvasTexture | null = null;
function getContactShadowTexture(): THREE.CanvasTexture {
  if (sharedContactShadowTex) return sharedContactShadowTex;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
  grad.addColorStop(0, 'rgba(0,0,0,0.55)');
  grad.addColorStop(0.6, 'rgba(0,0,0,0.22)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  sharedContactShadowTex = new THREE.CanvasTexture(c);
  return sharedContactShadowTex;
}

// 6-part composite procedural Pickaxe for first-person viewmodel
export function createHeldPickaxe(headHex = 0x9aa4b2, gemHex = 0x38bdf8): THREE.Group {
  const group = new THREE.Group();

  const woodMat = new THREE.MeshStandardMaterial({ color: 0x7c5332, roughness: 0.85, metalness: 0.05 });
  const gripMat = new THREE.MeshStandardMaterial({ color: 0x3b281d, roughness: 0.92, metalness: 0.02 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xd4a44a, roughness: 0.3, metalness: 0.85 });
  const steelMat = new THREE.MeshStandardMaterial({
    color: headHex,
    roughness: headHex === 0x22d3ee ? 0.18 : 0.35,
    metalness: headHex === 0x8b5a2b ? 0.05 : 0.72,
  });
  const gemMat = new THREE.MeshStandardMaterial({
    color: gemHex,
    emissive: gemHex,
    emissiveIntensity: 0.35,
    roughness: 0.15,
    metalness: 0.25,
  });

  // 1. Primary wooden shaft
  const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.56, 0.055), woodMat);
  shaft.position.set(0, 0.02, 0);
  group.add(shaft);

  // 2. Leather grip wrap
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.18, 0.068), gripMat);
  grip.position.set(0, -0.15, 0);
  group.add(grip);

  // 3. Brass pommel cap
  const pommel = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.04, 0.072), brassMat);
  pommel.position.set(0, -0.26, 0);
  group.add(pommel);

  // 4. Forged collar socket
  const collar = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.09, 0.095), brassMat);
  collar.position.set(0, 0.27, 0);
  group.add(collar);

  // 5. Curved steel pick head (left & right tapered prongs + center spine)
  const spine = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.075, 0.24), steelMat);
  spine.position.set(0, 0.28, 0);
  group.add(spine);

  const frontTip = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.18, 4), steelMat);
  frontTip.rotation.x = -Math.PI / 2;
  frontTip.rotation.y = Math.PI / 4;
  frontTip.position.set(0, 0.265, -0.19);
  group.add(frontTip);

  const backTip = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.15, 4), steelMat);
  backTip.rotation.x = Math.PI / 2;
  backTip.rotation.y = Math.PI / 4;
  backTip.position.set(0, 0.27, 0.18);
  group.add(backTip);

  // 6. Crystal inlay accent on socket
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.036, 0), gemMat);
  gem.position.set(-0.048, 0.28, 0);
  group.add(gem);

  return group;
}

// 5-part composite procedural Sword for first-person viewmodel
export function createHeldSword(bladeHex = 0xe2e8f0): THREE.Group {
  const group = new THREE.Group();
  const isDiamond = bladeHex === 0x22d3ee;
  const isCrystal = bladeHex === 0xf43f5e;
  const bladeMat = new THREE.MeshStandardMaterial({
    color: bladeHex,
    roughness: isCrystal ? 0.14 : 0.18,
    metalness: isCrystal ? 0.65 : 0.85,
    emissive: isCrystal ? 0xe11d48 : isDiamond ? 0x0891b2 : 0x000000,
    emissiveIntensity: isCrystal ? 0.45 : isDiamond ? 0.25 : 0,
  });
  const guardMat = new THREE.MeshStandardMaterial({
    color: isCrystal ? 0xfacc15 : 0xd4a44a,
    roughness: 0.25,
    metalness: 0.88,
  });
  const gripMat = new THREE.MeshStandardMaterial({ color: 0x3b281d, roughness: 0.9, metalness: 0.05 });

  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.56, 0.095), bladeMat);
  blade.position.set(0, 0.2, 0);
  group.add(blade);

  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.048, 0.12, 4), bladeMat);
  tip.rotation.y = Math.PI / 4;
  tip.position.set(0, 0.54, 0);
  group.add(tip);

  const guard = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.045, 0.24), guardMat);
  guard.position.set(0, -0.09, 0);
  group.add(guard);

  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.18, 0.055), gripMat);
  grip.position.set(0, -0.2, 0);
  group.add(grip);

  const pommel = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.05, 0.075), guardMat);
  pommel.position.set(0, -0.31, 0);
  group.add(pommel);

  return group;
}

// 4-part composite procedural Garden Hoe
export function createHeldHoe(): THREE.Group {
  const group = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x7c5332, roughness: 0.85, metalness: 0.05 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x9aa4b2, roughness: 0.35, metalness: 0.72 });

  const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.58, 0.05), woodMat);
  shaft.position.set(0, 0.02, 0);
  group.add(shaft);

  const collar = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.075, 0.075), steelMat);
  collar.position.set(0, 0.29, 0);
  group.add(collar);

  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.055, 0.2), steelMat);
  blade.position.set(0, 0.29, -0.09);
  group.add(blade);

  const prong = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.11, 0.045), steelMat);
  prong.position.set(0, 0.24, -0.17);
  group.add(prong);

  return group;
}

// 5-part composite procedural Hunting Bow
export function createHeldBow(): THREE.Group {
  const group = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x8b5a2b, roughness: 0.78, metalness: 0.05 });
  const gripMat = new THREE.MeshStandardMaterial({ color: 0x3b281d, roughness: 0.9, metalness: 0.05 });
  const stringMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.6, metalness: 0.1 });

  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.18, 0.06), gripMat);
  grip.position.set(0, 0, 0);
  group.add(grip);

  const upperLimb = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.26, 0.048), woodMat);
  upperLimb.position.set(0, 0.19, 0.05);
  upperLimb.rotation.x = 0.34;
  group.add(upperLimb);

  const lowerLimb = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.26, 0.048), woodMat);
  lowerLimb.position.set(0, -0.19, 0.05);
  lowerLimb.rotation.x = -0.34;
  group.add(lowerLimb);

  const bowString = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.56, 0.012), stringMat);
  bowString.position.set(0, 0, 0.1);
  group.add(bowString);

  return group;
}

export function createHeldAxe(headHex = 0xd1d5db): THREE.Group {
  const group = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x7c5332, roughness: 0.85, metalness: 0.05 });
  const gripMat = new THREE.MeshStandardMaterial({ color: 0x3b281d, roughness: 0.92 });
  const isDiamond = headHex === 0x22d3ee;
  const bladeMat = new THREE.MeshStandardMaterial({
    color: headHex,
    roughness: isDiamond ? 0.18 : 0.32,
    metalness: 0.78,
    emissive: isDiamond ? 0x0891b2 : 0x000000,
    emissiveIntensity: isDiamond ? 0.25 : 0,
  });

  const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.58, 0.052), woodMat);
  shaft.position.set(0, 0.02, 0);
  group.add(shaft);

  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.066, 0.16, 0.066), gripMat);
  grip.position.set(0, -0.16, 0);
  group.add(grip);

  const socket = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.12, 0.11), bladeMat);
  socket.position.set(0, 0.24, -0.02);
  group.add(socket);

  const edge = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.22, 0.16), bladeMat);
  edge.position.set(0, 0.22, -0.13);
  group.add(edge);

  const heel = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.08, 0.07), bladeMat);
  heel.position.set(0, 0.25, 0.06);
  group.add(heel);

  return group;
}

export function createHeldShovel(headHex = 0xd1d5db): THREE.Group {
  const group = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x7c5332, roughness: 0.85 });
  const isDiamond = headHex === 0x22d3ee;
  const bladeMat = new THREE.MeshStandardMaterial({
    color: headHex,
    roughness: isDiamond ? 0.18 : 0.32,
    metalness: 0.78,
    emissive: isDiamond ? 0x0891b2 : 0x000000,
    emissiveIntensity: isDiamond ? 0.25 : 0,
  });

  const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.54, 0.048), woodMat);
  shaft.position.set(0, -0.02, 0);
  group.add(shaft);

  const pommel = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.05, 0.05), woodMat);
  pommel.position.set(0, -0.28, 0);
  group.add(pommel);

  const spade = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.22, 0.036), bladeMat);
  spade.position.set(0, 0.28, 0);
  group.add(spade);

  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.1, 4), bladeMat);
  tip.rotation.y = Math.PI / 4;
  tip.position.set(0, 0.43, 0);
  group.add(tip);

  return group;
}

export function createHeldShears(): THREE.Group {
  const group = new THREE.Group();
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.25, metalness: 0.85 });
  const handleMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.65 });

  const bladeA = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.28, 0.07), steelMat);
  bladeA.position.set(0, 0.12, -0.04);
  bladeA.rotation.x = 0.24;
  group.add(bladeA);

  const bladeB = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.28, 0.07), steelMat);
  bladeB.position.set(0, 0.12, 0.04);
  bladeB.rotation.x = -0.24;
  group.add(bladeB);

  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.16, 0.14), handleMat);
  handle.position.set(0, -0.08, 0);
  group.add(handle);

  return group;
}

export function createBoatMesh(): THREE.Group {
  const group = new THREE.Group();
  const oakMat = new THREE.MeshStandardMaterial({ color: 0x9b6e3f, roughness: 0.84 });
  const darkOakMat = new THREE.MeshStandardMaterial({ color: 0x6b4827, roughness: 0.88 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xd4a44a, roughness: 0.35, metalness: 0.78 });

  const floor = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.12, 1.72), darkOakMat);
  floor.position.set(0, 0.06, 0);
  floor.castShadow = true;
  group.add(floor);

  const sideL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.34, 1.72), oakMat);
  sideL.position.set(-0.52, 0.23, 0);
  sideL.castShadow = true;
  group.add(sideL);

  const sideR = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.34, 1.72), oakMat);
  sideR.position.set(0.52, 0.23, 0);
  sideR.castShadow = true;
  group.add(sideR);

  const bow = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.36, 0.16), oakMat);
  bow.position.set(0, 0.25, -0.86);
  group.add(bow);

  const stern = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.34, 0.14), oakMat);
  stern.position.set(0, 0.24, 0.86);
  group.add(stern);

  const bench = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.08, 0.32), darkOakMat);
  bench.position.set(0, 0.24, 0.05);
  group.add(bench);

  const oarL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 1.1), brassMat);
  oarL.position.set(-0.62, 0.38, 0.12);
  oarL.rotation.x = 0.25;
  group.add(oarL);

  const oarR = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 1.1), brassMat);
  oarR.position.set(0.62, 0.38, 0.12);
  oarR.rotation.x = 0.25;
  group.add(oarR);

  return group;
}

export interface PlayerAvatarRig {
  group: THREE.Group;
  torso: THREE.Object3D;
  armorGroup: THREE.Group;
  head: THREE.Object3D;
  armL: THREE.Object3D;
  forearmL: THREE.Object3D;
  armR: THREE.Object3D;
  forearmR: THREE.Object3D;
  handItemAnchor: THREE.Group;
  legL: THREE.Object3D;
  shinL: THREE.Object3D;
  legR: THREE.Object3D;
  shinR: THREE.Object3D;
}

export function createPlayerAvatarMesh(): PlayerAvatarRig {
  const group = new THREE.Group();
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xe6b89c, roughness: 0.68 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x3f2a1d, roughness: 0.9 });
  const tunicMat = new THREE.MeshStandardMaterial({ color: 0x2d6a4f, roughness: 0.88 });
  const cuffMat = new THREE.MeshStandardMaterial({ color: 0x245540, roughness: 0.82 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x263242, roughness: 0.85 });
  const bootMat = new THREE.MeshStandardMaterial({ color: 0x2a1d17, roughness: 0.55 });
  const beltMat = new THREE.MeshStandardMaterial({ color: 0xd4a44a, roughness: 0.3, metalness: 0.72 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.2 });
  const armorMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.28, metalness: 0.84 });
  const armorTrimMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.35, metalness: 0.72 });

  // Spine / torso bone (head and both arms attach here so leans & twists propagate naturally)
  const torso = new THREE.Group();
  torso.position.set(0, 0.76, 0);
  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.64, 0.28), tunicMat);
  chest.position.y = 0.32;
  chest.castShadow = true;
  torso.add(chest);
  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.08, 0.3), beltMat);
  belt.position.y = 0.06;
  torso.add(belt);
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 0.04), beltMat);
  buckle.position.set(0, 0.06, -0.15);
  torso.add(buckle);

  const armorGroup = new THREE.Group();
  armorGroup.visible = false;
  const cuirass = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.5, 0.33), armorMat);
  cuirass.position.y = 0.36;
  cuirass.castShadow = true;
  armorGroup.add(cuirass);
  const chestCore = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.36), armorTrimMat);
  chestCore.position.y = 0.42;
  armorGroup.add(chestCore);
  for (const side of [-1, 1]) {
    const pauldron = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, 0.28), armorMat);
    pauldron.position.set(side * 0.35, 0.58, 0);
    pauldron.castShadow = true;
    armorGroup.add(pauldron);
  }
  torso.add(armorGroup);

  group.add(torso);

  // Neck / head bone attached to top of torso
  const head = new THREE.Group();
  head.position.set(0, 0.64, 0);
  const skull = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.42), skinMat);
  skull.position.y = 0.21;
  skull.castShadow = true;
  head.add(skull);
  const hairTop = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.14, 0.45), hairMat);
  hairTop.position.set(0, 0.38, 0);
  head.add(hairTop);
  const hairBack = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.26, 0.12), hairMat);
  hairBack.position.set(0, 0.24, 0.18);
  head.add(hairBack);
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.04), eyeMat);
    eye.position.set(side * 0.1, 0.23, -0.21);
    head.add(eye);
  }
  torso.add(head);

  // Articulated Left Arm (shoulder -> upper arm -> elbow -> forearm + hand)
  const armL = new THREE.Group();
  armL.position.set(-0.35, 0.6, 0);
  const armLUpper = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.3, 0.18), tunicMat);
  armLUpper.position.y = -0.14;
  armLUpper.castShadow = true;
  armL.add(armLUpper);

  const forearmL = new THREE.Group();
  forearmL.position.set(0, -0.28, 0);
  const cuffL = new THREE.Mesh(new THREE.BoxGeometry(0.175, 0.15, 0.175), cuffMat);
  cuffL.position.y = -0.075;
  cuffL.castShadow = true;
  forearmL.add(cuffL);
  const handL = new THREE.Mesh(new THREE.BoxGeometry(0.165, 0.16, 0.165), skinMat);
  handL.position.y = -0.22;
  handL.castShadow = true;
  forearmL.add(handL);
  armL.add(forearmL);
  torso.add(armL);

  // Articulated Right Arm (shoulder -> upper arm -> elbow -> forearm + hand + item anchor)
  const armR = new THREE.Group();
  armR.position.set(0.35, 0.6, 0);
  const armRUpper = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.3, 0.18), tunicMat);
  armRUpper.position.y = -0.14;
  armRUpper.castShadow = true;
  armR.add(armRUpper);

  const forearmR = new THREE.Group();
  forearmR.position.set(0, -0.28, 0);
  const cuffR = new THREE.Mesh(new THREE.BoxGeometry(0.175, 0.15, 0.175), cuffMat);
  cuffR.position.y = -0.075;
  cuffR.castShadow = true;
  forearmR.add(cuffR);
  const handR = new THREE.Mesh(new THREE.BoxGeometry(0.165, 0.16, 0.165), skinMat);
  handR.position.y = -0.22;
  handR.castShadow = true;
  forearmR.add(handR);

  const handItemAnchor = new THREE.Group();
  handItemAnchor.position.set(0, -0.27, -0.1);
  forearmR.add(handItemAnchor);

  armR.add(forearmR);
  torso.add(armR);

  // Articulated Left Leg (hip -> thigh -> knee -> shin + boot)
  const legL = new THREE.Group();
  legL.position.set(-0.13, 0.74, 0);
  const thighL = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.36, 0.22), pantsMat);
  thighL.position.y = -0.18;
  thighL.castShadow = true;
  legL.add(thighL);

  const shinL = new THREE.Group();
  shinL.position.set(0, -0.36, 0);
  const calfL = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.18, 0.21), pantsMat);
  calfL.position.y = -0.09;
  calfL.castShadow = true;
  shinL.add(calfL);
  const bootL = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.2, 0.24), bootMat);
  bootL.position.set(0, -0.28, -0.01);
  bootL.castShadow = true;
  shinL.add(bootL);
  legL.add(shinL);
  group.add(legL);

  // Articulated Right Leg (hip -> thigh -> knee -> shin + boot)
  const legR = new THREE.Group();
  legR.position.set(0.13, 0.74, 0);
  const thighR = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.36, 0.22), pantsMat);
  thighR.position.y = -0.18;
  thighR.castShadow = true;
  legR.add(thighR);

  const shinR = new THREE.Group();
  shinR.position.set(0, -0.36, 0);
  const calfR = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.18, 0.21), pantsMat);
  calfR.position.y = -0.09;
  calfR.castShadow = true;
  shinR.add(calfR);
  const bootR = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.2, 0.24), bootMat);
  bootR.position.set(0, -0.28, -0.01);
  bootR.castShadow = true;
  shinR.add(bootR);
  legR.add(shinR);
  group.add(legR);

  return {
    group,
    torso,
    armorGroup,
    head,
    armL,
    forearmL,
    armR,
    forearmR,
    handItemAnchor,
    legL,
    shinL,
    legR,
    shinR,
  };
}

// Creates a UV-mapped mini block geometry for held blocks & collectible drops
export function createSingleBlockGeometry(blockId: BlockId, size = 1): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(size, size, size);
  const uvAttr = geo.attributes.uv;
  const def = BLOCKS[blockId];
  const uStep = 1 / ATLAS_COLS;
  const vStep = 1 / ATLAS_ROWS;
  const eps = 0.002;

  // BoxGeometry face order: +X, -X, +Y, -Y, +Z, -Z (4 vertices each)
  const faceRoles: ('side' | 'top' | 'bottom')[] = ['side', 'side', 'top', 'bottom', 'side', 'side'];
  for (let f = 0; f < 6; f++) {
    const tileIdx = def.tiles[faceRoles[f]];
    const col = tileIdx % ATLAS_COLS;
    const row = Math.floor(tileIdx / ATLAS_COLS);
    const u0 = col * uStep + eps;
    const u1 = (col + 1) * uStep - eps;
    const v1 = 1 - row * vStep - eps;
    const v0 = 1 - (row + 1) * vStep + eps;

    const base = f * 4;
    uvAttr.setXY(base + 0, u0, v1);
    uvAttr.setXY(base + 1, u1, v1);
    uvAttr.setXY(base + 2, u0, v0);
    uvAttr.setXY(base + 3, u1, v0);
  }
  uvAttr.needsUpdate = true;
  return geo;
}

export class ParticlePool {
  readonly mesh: THREE.InstancedMesh;
  private capacity: number;
  private active: Uint8Array;
  private px: Float32Array;
  private py: Float32Array;
  private pz: Float32Array;
  private vx: Float32Array;
  private vy: Float32Array;
  private vz: Float32Array;
  private life: Float32Array;
  private maxLife: Float32Array;
  private rot: Float32Array;
  private size: Float32Array;
  private cursor = 0;

  constructor(scene: THREE.Scene, capacity = 180) {
    this.capacity = capacity;
    const geo = new THREE.BoxGeometry(0.18, 0.18, 0.18);
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0.05 });
    this.mesh = new THREE.InstancedMesh(geo, mat, capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;

    this.active = new Uint8Array(capacity);
    this.px = new Float32Array(capacity);
    this.py = new Float32Array(capacity);
    this.pz = new Float32Array(capacity);
    this.vx = new Float32Array(capacity);
    this.vy = new Float32Array(capacity);
    this.vz = new Float32Array(capacity);
    this.life = new Float32Array(capacity);
    this.maxLife = new Float32Array(capacity);
    this.rot = new Float32Array(capacity);
    this.size = new Float32Array(capacity);

    _mat4.makeScale(0, 0, 0);
    for (let i = 0; i < capacity; i++) {
      this.mesh.setMatrixAt(i, _mat4);
      this.mesh.setColorAt(i, _color.set('#ffffff'));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;

    scene.add(this.mesh);
  }

  burst(x: number, y: number, z: number, colorHex: string, count = 12, speed = 3.2) {
    _color.set(colorHex);
    for (let k = 0; k < count; k++) {
      const i = this.cursor;
      this.cursor = (this.cursor + 1) % this.capacity;

      this.active[i] = 1;
      this.px[i] = x + (Math.random() - 0.5) * 0.55;
      this.py[i] = y + (Math.random() - 0.5) * 0.55;
      this.pz[i] = z + (Math.random() - 0.5) * 0.55;

      const angle = Math.random() * Math.PI * 2;
      const horiz = (0.3 + Math.random() * 0.7) * speed;
      this.vx[i] = Math.cos(angle) * horiz;
      this.vy[i] = 1.8 + Math.random() * speed * 1.1;
      this.vz[i] = Math.sin(angle) * horiz;

      this.maxLife[i] = 0.4 + Math.random() * 0.35;
      this.life[i] = this.maxLife[i];
      this.rot[i] = Math.random() * Math.PI * 2;
      this.size[i] = 0.65 + Math.random() * 0.65;

      // Slight shade variation
      const shade = 0.85 + Math.random() * 0.3;
      this.mesh.setColorAt(i, _shadeColor.copy(_color).multiplyScalar(shade));
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  update(dt: number, world: VoxelWorld) {
    let anyChanged = false;
    for (let i = 0; i < this.capacity; i++) {
      if (!this.active[i]) continue;
      anyChanged = true;
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        this.active[i] = 0;
        _mat4.makeScale(0, 0, 0);
        this.mesh.setMatrixAt(i, _mat4);
        continue;
      }

      this.vy[i] -= 22 * dt;

      const nx = this.px[i] + this.vx[i] * dt;
      if (BLOCKS[world.getBlock(nx, this.py[i], this.pz[i])].solid) {
        this.vx[i] = -this.vx[i] * 0.4;
      } else {
        this.px[i] = nx;
      }

      const nz = this.pz[i] + this.vz[i] * dt;
      if (BLOCKS[world.getBlock(this.px[i], this.py[i], nz)].solid) {
        this.vz[i] = -this.vz[i] * 0.4;
      } else {
        this.pz[i] = nz;
      }

      const ny = this.py[i] + this.vy[i] * dt;
      const half = 0.08 * this.size[i];
      if (this.vy[i] < 0 && BLOCKS[world.getBlock(this.px[i], ny - half, this.pz[i])].solid) {
        this.py[i] = Math.floor(ny - half) + 1 + half;
        this.vy[i] = -this.vy[i] * 0.38;
        if (Math.abs(this.vy[i]) < 0.8) this.vy[i] = 0;
        this.vx[i] *= 0.72;
        this.vz[i] *= 0.72;
      } else if (this.vy[i] > 0 && BLOCKS[world.getBlock(this.px[i], ny + half, this.pz[i])].solid) {
        this.vy[i] = -this.vy[i] * 0.3;
      } else {
        this.py[i] = ny;
      }

      this.rot[i] += (Math.hypot(this.vx[i], this.vz[i]) * 2.5 + 2.0) * dt;

      const t = this.life[i] / this.maxLife[i];
      const s = this.size[i] * Math.min(1, t * 2.4);

      _pos.set(this.px[i], this.py[i], this.pz[i]);
      _euler.set(this.rot[i], this.rot[i] * 0.7, 0);
      _quat.setFromEuler(_euler);
      _scale.set(s, s, s);
      _mat4.compose(_pos, _quat, _scale);
      this.mesh.setMatrixAt(i, _mat4);
    }
    if (anyChanged) {
      this.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  clear() {
    this.active.fill(0);
    _mat4.makeScale(0, 0, 0);
    for (let i = 0; i < this.capacity; i++) {
      this.mesh.setMatrixAt(i, _mat4);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

interface DroppedItem {
  blockId: BlockId;
  count: number;
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
}

export class ItemDropManager {
  private drops: DroppedItem[] = [];
  private scene: THREE.Scene;
  private atlasMat: THREE.MeshStandardMaterial;
  private geoCache = new Map<BlockId, THREE.BufferGeometry>();
  private spriteGeo = new THREE.PlaneGeometry(0.42, 0.42);
  private itemMatCache = new Map<BlockId, THREE.MeshStandardMaterial | null>();
  private itemTexCache = new Map<BlockId, THREE.CanvasTexture>();

  constructor(scene: THREE.Scene, atlasTex: THREE.Texture) {
    this.scene = scene;
    this.atlasMat = new THREE.MeshStandardMaterial({
      map: atlasTex,
      alphaTest: 0.45,
      roughness: 0.75,
      metalness: 0.05,
    });
  }

  private getItemSpriteMaterial(blockId: BlockId): THREE.MeshStandardMaterial | null {
    if (this.itemMatCache.has(blockId)) {
      return this.itemMatCache.get(blockId) ?? null;
    }
    const tex = createItemCanvasTexture(blockId);
    if (!tex) {
      this.itemMatCache.set(blockId, null);
      return null;
    }
    this.itemTexCache.set(blockId, tex);
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      alphaTest: 0.45,
      side: THREE.DoubleSide,
      roughness: 0.55,
      metalness: 0.08,
    });
    this.itemMatCache.set(blockId, mat);
    return mat;
  }

  spawn(blockId: BlockId, x: number, y: number, z: number, count = 1) {
    if (blockId === BlockId.Air || blockId === BlockId.Water || count <= 0) return;

    const spriteMat = this.getItemSpriteMaterial(blockId);
    let mesh: THREE.Mesh;
    if (spriteMat) {
      mesh = new THREE.Mesh(this.spriteGeo, spriteMat);
    } else {
      let geo = this.geoCache.get(blockId);
      if (!geo) {
        geo = createSingleBlockGeometry(blockId, 0.3);
        this.geoCache.set(blockId, geo);
      }
      mesh = new THREE.Mesh(geo, this.atlasMat);
    }
    mesh.castShadow = true;
    mesh.position.set(x, y, z);
    this.scene.add(mesh);

    this.drops.push({
      blockId,
      count,
      mesh,
      pos: new THREE.Vector3(x, y, z),
      vel: new THREE.Vector3((Math.random() - 0.5) * 2.4, 3.4, (Math.random() - 0.5) * 2.4),
      age: 0,
    });
  }

  update(dt: number, world: VoxelWorld, playerPos: THREE.Vector3, onCollect: (blockId: BlockId, count: number) => number) {
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      d.age += dt;
      if (d.age > 90) {
        this.scene.remove(d.mesh);
        this.drops.splice(i, 1);
        continue;
      }

      // Magnet pull when near player
      const dx = playerPos.x - d.pos.x;
      const dy = playerPos.y + 0.9 - d.pos.y;
      const dz = playerPos.z - d.pos.z;
      const distSq = dx * dx + dy * dy + dz * dz;

      if (d.age > 0.35 && distSq < 5.5) {
        const dist = Math.sqrt(distSq);
        if (dist < 0.75) {
          const collected = onCollect(d.blockId, d.count);
          if (collected >= d.count) {
            this.scene.remove(d.mesh);
            this.drops.splice(i, 1);
            continue;
          } else if (collected > 0) {
            d.count -= collected;
          }
        } else {
          const pull = 9.0 * dt;
          d.pos.x += (dx / dist) * pull;
          d.pos.y += (dy / dist) * pull;
          d.pos.z += (dz / dist) * pull;
        }
      } else {
        const inWater = world.getBlock(d.pos.x, d.pos.y, d.pos.z) === BlockId.Water;
        if (inWater) {
          // Gentle buoyancy in water
          d.vel.y = THREE.MathUtils.damp(d.vel.y, 1.4, 6, dt);
          d.vel.x *= Math.exp(-4 * dt);
          d.vel.z *= Math.exp(-4 * dt);
        } else {
          d.vel.y = Math.max(-22, d.vel.y - 18 * dt);
        }

        // Axis-separated X / Z bounce against solid blocks
        const r = 0.16;
        const nx = d.pos.x + d.vel.x * dt;
        const xDir = d.vel.x >= 0 ? r : -r;
        if (isPointInsideSolidBlock(world, nx + xDir, d.pos.y, d.pos.z)) {
          d.vel.x = -d.vel.x * 0.4;
        } else {
          d.pos.x = nx;
        }

        const nz = d.pos.z + d.vel.z * dt;
        const zDir = d.vel.z >= 0 ? r : -r;
        if (isPointInsideSolidBlock(world, d.pos.x, d.pos.y, nz + zDir)) {
          d.vel.z = -d.vel.z * 0.4;
        } else {
          d.pos.z = nz;
        }

        // Vertical collision with soft bounce, slab/bed/fence awareness & ground friction
        const nextY = d.pos.y + d.vel.y * dt;
        const probeY = nextY - r;
        const byCur = Math.floor(probeY);
        let landedTopY: number | null = null;
        const bCur = world.getBlock(d.pos.x, byCur, d.pos.z);
        if (BLOCKS[bCur].solid) {
          const tCur = byCur + getBlockTopOffset(bCur);
          if (probeY <= tCur + 0.02) {
            landedTopY = tCur;
          }
        }
        if (byCur > 0) {
          const bBelow = world.getBlock(d.pos.x, byCur - 1, d.pos.z);
          if (BLOCKS[bBelow].solid) {
            const tBelow = byCur - 1 + getBlockTopOffset(bBelow);
            if (tBelow > byCur && probeY <= tBelow + 0.02 && (landedTopY === null || tBelow > landedTopY)) {
              landedTopY = tBelow;
            }
          }
        }
        if (d.vel.y <= 0 && landedTopY !== null) {
          d.pos.y = landedTopY + r;
          d.vel.y = Math.abs(d.vel.y) > 2.2 ? -d.vel.y * 0.32 : 0;
          const damp = Math.exp(-10 * dt);
          d.vel.x *= damp;
          d.vel.z *= damp;
        } else if (d.vel.y > 0 && isPointInsideSolidBlock(world, d.pos.x, nextY + r, d.pos.z)) {
          d.vel.y = 0;
        } else {
          d.pos.y = nextY;
        }
      }

      d.mesh.position.set(d.pos.x, d.pos.y + Math.sin(d.age * 3.5) * 0.08, d.pos.z);
      d.mesh.rotation.y += dt * 1.9;
    }
  }

  clear() {
    for (const d of this.drops) {
      this.scene.remove(d.mesh);
    }
    this.drops = [];
  }

  dispose() {
    this.clear();
    this.geoCache.forEach((g) => g.dispose());
    this.geoCache.clear();
    this.spriteGeo.dispose();
    this.itemMatCache.forEach((m) => m?.dispose());
    this.itemMatCache.clear();
    this.itemTexCache.forEach((t) => t.dispose());
    this.itemTexCache.clear();
    this.atlasMat.dispose();
  }
}

export type MobKind =
  | 'sheep'
  | 'boar'
  | 'stag'
  | 'fox'
  | 'turtle'
  | 'yeti'
  | 'stalker'
  | 'wisp'
  | 'fish'
  | 'bird'
  | 'villager'
  | 'dreadlord'
  | 'scorpion'
  | 'golem';

export const MOB_LABELS: Record<MobKind, string> = {
  sheep: 'Valley Sheep',
  boar: 'Wild Boar',
  stag: 'Woodland Stag',
  fox: 'Red Fox',
  turtle: 'Shore Turtle',
  yeti: 'Alpine Yeti',
  stalker: 'Night Stalker',
  wisp: 'Cavern Wisp',
  fish: 'River Trout',
  bird: 'Sky Songbird',
  villager: 'Village Trader',
  dreadlord: 'Dreadlord Boss',
  scorpion: 'Dune Scorpion',
  golem: 'Crystal Sentinel',
};

interface MobSpec {
  hp: number;
  hostile: boolean;
  neutral: boolean;
  skittish: boolean;
  aquatic: boolean;
  flying: boolean;
  tameItem?: BlockId;
  speed: number;
  chaseSpeed: number;
  hitCenterY: number;
  hitRadius: number;
  colRadius: number;
  colHeight: number;
  particleColor: string;
  dropId: BlockId;
  attackDmg: number;
}

export const MOB_SPECS: Record<MobKind, MobSpec> = {
  sheep: {
    hp: 6,
    hostile: false,
    neutral: false,
    skittish: true,
    aquatic: false,
    flying: false,
    tameItem: BlockId.Apple,
    speed: 1.25,
    chaseSpeed: 3.1,
    hitCenterY: 0.65,
    hitRadius: 0.65,
    colRadius: 0.36,
    colHeight: 1.15,
    particleColor: '#f4f1ea',
    dropId: BlockId.RawMeat,
    attackDmg: 0,
  },
  boar: {
    hp: 8,
    hostile: false,
    neutral: true,
    skittish: false,
    aquatic: false,
    flying: false,
    speed: 1.45,
    chaseSpeed: 3.3,
    hitCenterY: 0.52,
    hitRadius: 0.66,
    colRadius: 0.38,
    colHeight: 0.95,
    particleColor: '#6b4735',
    dropId: BlockId.RawMeat,
    attackDmg: 2,
  },
  stag: {
    hp: 9,
    hostile: false,
    neutral: false,
    skittish: true,
    aquatic: false,
    flying: false,
    tameItem: BlockId.Apple,
    speed: 1.65,
    chaseSpeed: 4.5,
    hitCenterY: 1.05,
    hitRadius: 0.78,
    colRadius: 0.38,
    colHeight: 1.75,
    particleColor: '#8d6443',
    dropId: BlockId.RawMeat,
    attackDmg: 0,
  },
  fox: {
    hp: 7,
    hostile: false,
    neutral: false,
    skittish: true,
    aquatic: false,
    flying: false,
    tameItem: BlockId.RawMeat,
    speed: 1.85,
    chaseSpeed: 4.8,
    hitCenterY: 0.42,
    hitRadius: 0.56,
    colRadius: 0.3,
    colHeight: 0.8,
    particleColor: '#e06924',
    dropId: BlockId.Apple,
    attackDmg: 3,
  },
  turtle: {
    hp: 8,
    hostile: false,
    neutral: false,
    skittish: false,
    aquatic: true,
    flying: false,
    speed: 0.95,
    chaseSpeed: 1.8,
    hitCenterY: 0.32,
    hitRadius: 0.62,
    colRadius: 0.38,
    colHeight: 0.65,
    particleColor: '#3f7d4d',
    dropId: BlockId.Clay,
    attackDmg: 0,
  },
  yeti: {
    hp: 18,
    hostile: false,
    neutral: true,
    skittish: false,
    aquatic: false,
    flying: false,
    speed: 1.35,
    chaseSpeed: 3.0,
    hitCenterY: 1.25,
    hitRadius: 0.88,
    colRadius: 0.46,
    colHeight: 2.25,
    particleColor: '#dbeafe',
    dropId: BlockId.IronOre,
    attackDmg: 4,
  },
  stalker: {
    hp: 12,
    hostile: true,
    neutral: false,
    skittish: false,
    aquatic: false,
    flying: false,
    speed: 1.5,
    chaseSpeed: 2.8,
    hitCenterY: 1.1,
    hitRadius: 0.74,
    colRadius: 0.38,
    colHeight: 1.95,
    particleColor: '#f97316',
    dropId: BlockId.CoalOre,
    attackDmg: 2,
  },
  wisp: {
    hp: 7,
    hostile: true,
    neutral: false,
    skittish: false,
    aquatic: false,
    flying: true,
    speed: 2.1,
    chaseSpeed: 3.4,
    hitCenterY: 1.1,
    hitRadius: 0.68,
    colRadius: 0.34,
    colHeight: 1.35,
    particleColor: '#38bdf8',
    dropId: BlockId.Lantern,
    attackDmg: 2,
  },
  fish: {
    hp: 3,
    hostile: false,
    neutral: false,
    skittish: true,
    aquatic: true,
    flying: false,
    speed: 1.65,
    chaseSpeed: 3.4,
    hitCenterY: 0.25,
    hitRadius: 0.48,
    colRadius: 0.24,
    colHeight: 0.4,
    particleColor: '#38bdf8',
    dropId: BlockId.RawMeat,
    attackDmg: 0,
  },
  bird: {
    hp: 4,
    hostile: false,
    neutral: false,
    skittish: true,
    aquatic: false,
    flying: true,
    speed: 2.6,
    chaseSpeed: 4.5,
    hitCenterY: 0.35,
    hitRadius: 0.48,
    colRadius: 0.24,
    colHeight: 0.45,
    particleColor: '#60a5fa',
    dropId: BlockId.Apple,
    attackDmg: 0,
  },
  villager: {
    hp: 20,
    hostile: false,
    neutral: false,
    skittish: false,
    aquatic: false,
    flying: false,
    speed: 0.72,
    chaseSpeed: 1.4,
    hitCenterY: 1.05,
    hitRadius: 0.72,
    colRadius: 0.36,
    colHeight: 1.9,
    particleColor: '#38bdf8',
    dropId: BlockId.Bread,
    attackDmg: 0,
  },
  dreadlord: {
    hp: 42,
    hostile: true,
    neutral: false,
    skittish: false,
    aquatic: false,
    flying: false,
    speed: 1.8,
    chaseSpeed: 3.35,
    hitCenterY: 1.45,
    hitRadius: 1.0,
    colRadius: 0.48,
    colHeight: 2.55,
    particleColor: '#e11d48',
    dropId: BlockId.DiamondOre,
    attackDmg: 5,
  },
  scorpion: {
    hp: 10,
    hostile: true,
    neutral: false,
    skittish: false,
    aquatic: false,
    flying: false,
    speed: 1.55,
    chaseSpeed: 3.2,
    hitCenterY: 0.42,
    hitRadius: 0.68,
    colRadius: 0.36,
    colHeight: 0.85,
    particleColor: '#d97706',
    dropId: BlockId.GoldOre,
    attackDmg: 3,
  },
  golem: {
    hp: 26,
    hostile: false,
    neutral: true,
    skittish: false,
    aquatic: false,
    flying: false,
    speed: 1.15,
    chaseSpeed: 2.45,
    hitCenterY: 1.15,
    hitRadius: 0.95,
    colRadius: 0.48,
    colHeight: 2.15,
    particleColor: '#38bdf8',
    dropId: BlockId.Crystal,
    attackDmg: 5,
  },
};

export interface MobEntity {
  kind: MobKind;
  group: THREE.Group;
  legs: THREE.Object3D[];
  arms: THREE.Object3D[];
  coreMesh?: THREE.Mesh;
  woolMeshes?: THREE.Mesh[];
  homePos?: THREE.Vector3;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  yaw: number;
  hp: number;
  maxHp: number;
  tamed?: boolean;
  saddled?: boolean;
  isBaby?: boolean;
  breedReadyTimer?: number;
  breedCooldown?: number;
  shearedTimer?: number;
  aiTimer: number;
  walkPhase: number;
  hitFlashTimer: number;
  attackWindup: number;
  attackCooldown: number;
  bossAbilityCooldown: number;
  fleeTimer: number;
  aggroTimer: number;
  hoverSeed: number;
}

function addShadow(group: THREE.Group, sx: number, sz: number) {
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(sx, sz),
    new THREE.MeshBasicMaterial({ map: getContactShadowTexture(), transparent: true, depthWrite: false })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  group.add(shadow);
}

function buildSheepMesh(): { group: THREE.Group; legs: THREE.Object3D[]; arms: THREE.Object3D[]; woolMeshes: THREE.Mesh[] } {
  const group = new THREE.Group();
  const woolMat = new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.92, metalness: 0.0 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xd9b394, roughness: 0.72, metalness: 0.04 });
  const hoofMat = new THREE.MeshStandardMaterial({ color: 0x3b3532, roughness: 0.65, metalness: 0.1 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.2, metalness: 0.1 });

  addShadow(group, 1.15, 1.45);

  const innerBody = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.42, 0.82), skinMat);
  innerBody.position.set(0, 0.64, 0);
  innerBody.castShadow = true;
  group.add(innerBody);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.56, 0.95), woolMat);
  torso.position.set(0, 0.66, 0);
  torso.castShadow = true;
  group.add(torso);

  const ruff = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.48, 0.25), woolMat);
  ruff.position.set(0, 0.72, 0.45);
  ruff.castShadow = true;
  group.add(ruff);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.38, 0.44), skinMat);
  head.position.set(0, 0.84, 0.66);
  head.castShadow = true;
  group.add(head);

  const tuft = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.12, 0.32), woolMat);
  tuft.position.set(0, 1.06, 0.6);
  group.add(tuft);

  const earL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.09, 0.12), skinMat);
  earL.position.set(0.25, 0.88, 0.58);
  earL.rotation.z = -0.35;
  group.add(earL);

  const earR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.09, 0.12), skinMat);
  earR.position.set(-0.25, 0.88, 0.58);
  earR.rotation.z = 0.35;
  group.add(earR);

  const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.05), eyeMat);
  eyeL.position.set(0.13, 0.88, 0.87);
  group.add(eyeL);
  const eyeR = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.05), eyeMat);
  eyeR.position.set(-0.13, 0.88, 0.87);
  group.add(eyeR);

  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.16), woolMat);
  tail.position.set(0, 0.68, -0.52);
  group.add(tail);

  const legs: THREE.Object3D[] = [];
  const legOffsets: [number, number][] = [
    [-0.2, 0.3],
    [0.2, 0.3],
    [-0.2, -0.3],
    [0.2, -0.3],
  ];
  for (const [lx, lz] of legOffsets) {
    const pivot = new THREE.Group();
    pivot.position.set(lx, 0.42, lz);
    const upper = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.32, 0.17), skinMat);
    upper.position.y = -0.16;
    upper.castShadow = true;
    pivot.add(upper);

    const hoof = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 0.18), hoofMat);
    hoof.position.y = -0.37;
    pivot.add(hoof);

    group.add(pivot);
    legs.push(pivot);
  }

  return { group, legs, arms: [], woolMeshes: [torso, ruff, tuft, tail] };
}

function buildBoarMesh(): { group: THREE.Group; legs: THREE.Object3D[]; arms: THREE.Object3D[] } {
  const group = new THREE.Group();
  const hideMat = new THREE.MeshStandardMaterial({ color: 0x5c3c2e, roughness: 0.88 });
  const ridgeMat = new THREE.MeshStandardMaterial({ color: 0x3b261d, roughness: 0.92 });
  const snoutMat = new THREE.MeshStandardMaterial({ color: 0xc88a78, roughness: 0.72 });
  const tuskMat = new THREE.MeshStandardMaterial({ color: 0xf5efe2, roughness: 0.45 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.2 });

  addShadow(group, 1.15, 1.35);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.5, 0.9), hideMat);
  torso.position.set(0, 0.54, 0);
  torso.castShadow = true;
  group.add(torso);

  const mane = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.16, 0.78), ridgeMat);
  mane.position.set(0, 0.82, 0.04);
  group.add(mane);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.42, 0.44), hideMat);
  head.position.set(0, 0.58, 0.62);
  head.castShadow = true;
  group.add(head);

  const snout = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.2, 0.16), snoutMat);
  snout.position.set(0, 0.52, 0.88);
  group.add(snout);

  for (const side of [-1, 1]) {
    const tusk = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.2, 4), tuskMat);
    tusk.position.set(side * 0.18, 0.58, 0.86);
    tusk.rotation.x = 0.55;
    tusk.rotation.z = -side * 0.3;
    group.add(tusk);

    const ear = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, 0.08), ridgeMat);
    ear.position.set(side * 0.22, 0.84, 0.54);
    ear.rotation.z = -side * 0.25;
    group.add(ear);

    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.05), eyeMat);
    eye.position.set(side * 0.17, 0.66, 0.84);
    group.add(eye);
  }

  const legs: THREE.Object3D[] = [];
  for (const [lx, lz] of [
    [-0.21, 0.28],
    [0.21, 0.28],
    [-0.21, -0.28],
    [0.21, -0.28],
  ] as const) {
    const pivot = new THREE.Group();
    pivot.position.set(lx, 0.34, lz);
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.34, 0.18), ridgeMat);
    leg.position.y = -0.17;
    leg.castShadow = true;
    pivot.add(leg);
    group.add(pivot);
    legs.push(pivot);
  }
  return { group, legs, arms: [] };
}

function buildStagMesh(): { group: THREE.Group; legs: THREE.Object3D[]; arms: THREE.Object3D[] } {
  const group = new THREE.Group();
  const coatMat = new THREE.MeshStandardMaterial({ color: 0x9b6b43, roughness: 0.84 });
  const bellyMat = new THREE.MeshStandardMaterial({ color: 0xdccab2, roughness: 0.88 });
  const antlerMat = new THREE.MeshStandardMaterial({ color: 0xded3be, roughness: 0.55 });
  const hoofMat = new THREE.MeshStandardMaterial({ color: 0x2b2420, roughness: 0.7 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.2 });

  addShadow(group, 1.15, 1.55);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.52, 1.08), coatMat);
  torso.position.set(0, 0.96, 0);
  torso.castShadow = true;
  group.add(torso);

  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.42, 0.32), bellyMat);
  chest.position.set(0, 0.9, 0.44);
  group.add(chest);

  const neck = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.52, 0.28), coatMat);
  neck.position.set(0, 1.32, 0.44);
  neck.rotation.x = 0.25;
  neck.castShadow = true;
  group.add(neck);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.3, 0.46), coatMat);
  head.position.set(0, 1.62, 0.62);
  head.castShadow = true;
  group.add(head);

  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 0.06), hoofMat);
  nose.position.set(0, 1.58, 0.86);
  group.add(nose);

  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.18, 0.16), bellyMat);
  tail.position.set(0, 1.06, -0.56);
  group.add(tail);

  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.08), coatMat);
    ear.position.set(side * 0.22, 1.74, 0.46);
    ear.rotation.z = -side * 0.35;
    group.add(ear);

    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.05), eyeMat);
    eye.position.set(side * 0.15, 1.66, 0.72);
    group.add(eye);

    // Branching voxel antlers
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.42, 0.07), antlerMat);
    beam.position.set(side * 0.18, 1.94, 0.52);
    beam.rotation.z = -side * 0.35;
    group.add(beam);

    const tine = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.22, 0.06), antlerMat);
    tine.position.set(side * 0.28, 2.02, 0.6);
    tine.rotation.x = 0.45;
    group.add(tine);
  }

  const legs: THREE.Object3D[] = [];
  for (const [lx, lz] of [
    [-0.18, 0.38],
    [0.18, 0.38],
    [-0.18, -0.38],
    [0.18, -0.38],
  ] as const) {
    const pivot = new THREE.Group();
    pivot.position.set(lx, 0.72, lz);
    const upper = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.62, 0.14), coatMat);
    upper.position.y = -0.31;
    upper.castShadow = true;
    pivot.add(upper);
    const hoof = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.12, 0.15), hoofMat);
    hoof.position.y = -0.66;
    pivot.add(hoof);
    group.add(pivot);
    legs.push(pivot);
  }
  return { group, legs, arms: [] };
}

function buildFoxMesh(): { group: THREE.Group; legs: THREE.Object3D[]; arms: THREE.Object3D[] } {
  const group = new THREE.Group();
  const furMat = new THREE.MeshStandardMaterial({ color: 0xe26a26, roughness: 0.82 });
  const creamMat = new THREE.MeshStandardMaterial({ color: 0xf6efe6, roughness: 0.86 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x262120, roughness: 0.75 });

  addShadow(group, 0.85, 1.15);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.34, 0.68), furMat);
  torso.position.set(0, 0.42, 0);
  torso.castShadow = true;
  group.add(torso);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.3, 0.34), furMat);
  head.position.set(0, 0.52, 0.46);
  head.castShadow = true;
  group.add(head);

  const snout = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.16, 0.2), creamMat);
  snout.position.set(0, 0.45, 0.68);
  group.add(snout);

  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.05), darkMat);
  nose.position.set(0, 0.48, 0.79);
  group.add(nose);

  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.18, 4), darkMat);
    ear.position.set(side * 0.12, 0.74, 0.44);
    ear.rotation.y = Math.PI / 4;
    group.add(ear);

    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.04), darkMat);
    eye.position.set(side * 0.11, 0.56, 0.63);
    group.add(eye);
  }

  // Fluffy orange tail with white tip
  const tailBase = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.44), furMat);
  tailBase.position.set(0, 0.42, -0.52);
  tailBase.rotation.x = -0.2;
  tailBase.castShadow = true;
  group.add(tailBase);

  const tailTip = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.16), creamMat);
  tailTip.position.set(0, 0.37, -0.76);
  tailTip.rotation.x = -0.2;
  group.add(tailTip);

  const legs: THREE.Object3D[] = [];
  for (const [lx, lz] of [
    [-0.13, 0.22],
    [0.13, 0.22],
    [-0.13, -0.22],
    [0.13, -0.22],
  ] as const) {
    const pivot = new THREE.Group();
    pivot.position.set(lx, 0.26, lz);
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.26, 0.11), darkMat);
    leg.position.y = -0.13;
    leg.castShadow = true;
    pivot.add(leg);
    group.add(pivot);
    legs.push(pivot);
  }
  return { group, legs, arms: [] };
}

function buildTurtleMesh(): { group: THREE.Group; legs: THREE.Object3D[]; arms: THREE.Object3D[] } {
  const group = new THREE.Group();
  const shellMat = new THREE.MeshStandardMaterial({ color: 0x3b7a4b, roughness: 0.68 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xb99c6b, roughness: 0.78 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0x5ea26b, roughness: 0.72 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.2 });

  addShadow(group, 1.0, 1.15);

  const belly = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.14, 0.78), rimMat);
  belly.position.set(0, 0.2, 0);
  group.add(belly);

  const shell = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.32, 0.84), shellMat);
  shell.position.set(0, 0.38, 0);
  shell.castShadow = true;
  group.add(shell);

  const dome = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.14, 0.62), shellMat);
  dome.position.set(0, 0.56, 0);
  group.add(dome);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.24, 0.32), skinMat);
  head.position.set(0, 0.32, 0.52);
  head.castShadow = true;
  group.add(head);

  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.05), eyeMat);
    eye.position.set(side * 0.12, 0.36, 0.64);
    group.add(eye);
  }

  const legs: THREE.Object3D[] = [];
  for (const [lx, lz] of [
    [-0.36, 0.26],
    [0.36, 0.26],
    [-0.34, -0.26],
    [0.34, -0.26],
  ] as const) {
    const pivot = new THREE.Group();
    pivot.position.set(lx, 0.2, lz);
    const flipper = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.18), skinMat);
    flipper.position.y = -0.07;
    flipper.castShadow = true;
    pivot.add(flipper);
    group.add(pivot);
    legs.push(pivot);
  }
  return { group, legs, arms: [] };
}

function buildYetiMesh(): { group: THREE.Group; legs: THREE.Object3D[]; arms: THREE.Object3D[]; coreMesh: THREE.Mesh } {
  const group = new THREE.Group();
  const furMat = new THREE.MeshStandardMaterial({ color: 0xe6eef8, roughness: 0.9 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0x7b96b8, roughness: 0.72 });
  const hornMat = new THREE.MeshStandardMaterial({ color: 0x3b4d63, roughness: 0.5 });
  const iceCoreMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.85,
    roughness: 0.2,
  });

  addShadow(group, 1.5, 1.4);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.96, 0.62), furMat);
  torso.position.set(0, 1.28, 0);
  torso.castShadow = true;
  group.add(torso);

  const coreMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), iceCoreMat);
  coreMesh.position.set(0, 1.32, 0.3);
  group.add(coreMesh);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.52, 0.52), furMat);
  head.position.set(0, 1.98, 0.08);
  head.castShadow = true;
  group.add(head);

  const face = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.28, 0.08), skinMat);
  face.position.set(0, 1.94, 0.34);
  group.add(face);

  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.07, 0.05), iceCoreMat);
    eye.position.set(side * 0.12, 2.0, 0.38);
    group.add(eye);

    const horn = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.3, 4), hornMat);
    horn.position.set(side * 0.24, 2.28, 0.08);
    horn.rotation.z = -side * 0.45;
    group.add(horn);
  }

  const arms: THREE.Object3D[] = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.66, 1.62, 0);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.88, 0.3), furMat);
    arm.position.y = -0.4;
    arm.castShadow = true;
    pivot.add(arm);
    group.add(pivot);
    arms.push(pivot);
  }

  const legs: THREE.Object3D[] = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.28, 0.8, 0);
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.8, 0.34), furMat);
    leg.position.y = -0.4;
    leg.castShadow = true;
    pivot.add(leg);
    group.add(pivot);
    legs.push(pivot);
  }

  return { group, legs, arms, coreMesh };
}

function buildStalkerMesh(): { group: THREE.Group; legs: THREE.Object3D[]; arms: THREE.Object3D[]; coreMesh: THREE.Mesh } {
  const group = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x2c323d, roughness: 0.78, metalness: 0.2 });
  const armorMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.35, metalness: 0.72 });
  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    emissive: 0xea580c,
    emissiveIntensity: 1.4,
    roughness: 0.2,
  });

  addShadow(group, 1.3, 1.3);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.82, 0.44), stoneMat);
  torso.position.set(0, 1.15, 0);
  torso.castShadow = true;
  group.add(torso);

  const coreMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), eyeMat);
  coreMesh.position.set(0, 1.2, 0.2);
  group.add(coreMesh);

  const pauldronL = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, 0.52), armorMat);
  pauldronL.position.set(0.48, 1.48, 0);
  group.add(pauldronL);
  const pauldronR = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, 0.52), armorMat);
  pauldronR.position.set(-0.48, 1.48, 0);
  group.add(pauldronR);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.44, 0.44), stoneMat);
  head.position.set(0, 1.78, 0.04);
  head.castShadow = true;
  group.add(head);

  const hornL = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.28, 4), armorMat);
  hornL.position.set(0.22, 2.06, 0.04);
  hornL.rotation.z = -0.3;
  group.add(hornL);
  const hornR = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.28, 4), armorMat);
  hornR.position.set(-0.22, 2.06, 0.04);
  hornR.rotation.z = 0.3;
  group.add(hornR);

  const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.07, 0.05), eyeMat);
  eyeL.position.set(0.11, 1.82, 0.26);
  group.add(eyeL);
  const eyeR = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.07, 0.05), eyeMat);
  eyeR.position.set(-0.11, 1.82, 0.26);
  group.add(eyeR);

  const arms: THREE.Object3D[] = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.5, 1.4, 0);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.72, 0.24), stoneMat);
    arm.position.y = -0.32;
    arm.castShadow = true;
    pivot.add(arm);
    group.add(pivot);
    arms.push(pivot);
  }

  const legs: THREE.Object3D[] = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.2, 0.74, 0);
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.74, 0.28), stoneMat);
    leg.position.y = -0.37;
    leg.castShadow = true;
    pivot.add(leg);
    group.add(pivot);
    legs.push(pivot);
  }

  return { group, legs, arms, coreMesh };
}

function buildWispMesh(): { group: THREE.Group; legs: THREE.Object3D[]; arms: THREE.Object3D[]; coreMesh: THREE.Mesh } {
  const group = new THREE.Group();
  const shellMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.42, metalness: 0.5 });
  const glowMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 1.5,
    roughness: 0.15,
  });

  addShadow(group, 0.9, 0.9);

  const coreMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), glowMat);
  coreMesh.position.set(0, 1.15, 0);
  group.add(coreMesh);

  const crown = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.16, 0.44), shellMat);
  crown.position.set(0, 1.55, 0);
  group.add(crown);

  const baseRing = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.14, 0.36), shellMat);
  baseRing.position.set(0, 0.78, 0);
  group.add(baseRing);

  // Articulated flapping wing fins stored in arms[]
  const arms: THREE.Object3D[] = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.28, 1.18, 0);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.18, 0.08), shellMat);
    wing.position.set(side * 0.26, 0, 0);
    pivot.add(wing);
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, 0.06), glowMat);
    tip.position.set(side * 0.54, 0.05, 0);
    pivot.add(tip);
    group.add(pivot);
    arms.push(pivot);
  }

  return { group, legs: [], arms, coreMesh };
}

function buildFishMesh(): { group: THREE.Group; legs: THREE.Object3D[]; arms: THREE.Object3D[]; coreMesh?: THREE.Mesh } {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.35, metalness: 0.25 });
  const finMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.55 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.2 });

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.24, 0.52), bodyMat);
  body.position.set(0, 0.24, 0);
  group.add(body);

  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.26, 0.22), finMat);
  tail.position.set(0, 0.24, -0.34);
  group.add(tail);

  const dorsal = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.14, 0.22), finMat);
  dorsal.position.set(0, 0.4, -0.04);
  group.add(dorsal);

  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.05, 0.05), eyeMat);
    eye.position.set(side * 0.11, 0.28, 0.16);
    group.add(eye);
  }
  return { group, legs: [], arms: [], coreMesh: tail };
}

function buildBirdMesh(): { group: THREE.Group; legs: THREE.Object3D[]; arms: THREE.Object3D[] } {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x3b82f6, roughness: 0.72 });
  const chestMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.78 });
  const beakMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.5 });

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.2, 0.36), bodyMat);
  body.position.set(0, 0.3, 0);
  group.add(body);

  const breast = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.18), chestMat);
  breast.position.set(0, 0.26, 0.1);
  group.add(breast);

  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.12, 4), beakMat);
  beak.rotation.x = Math.PI / 2;
  beak.position.set(0, 0.32, 0.24);
  group.add(beak);

  const arms: THREE.Object3D[] = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.11, 0.34, 0);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.04, 0.2), bodyMat);
    wing.position.set(side * 0.16, 0, 0);
    pivot.add(wing);
    group.add(pivot);
    arms.push(pivot);
  }
  return { group, legs: [], arms };
}

function buildDreadlordMesh(): { group: THREE.Group; legs: THREE.Object3D[]; arms: THREE.Object3D[]; coreMesh: THREE.Mesh } {
  const group = new THREE.Group();
  const obsidianMat = new THREE.MeshStandardMaterial({ color: 0x1f162b, roughness: 0.45, metalness: 0.4 });
  const armorMat = new THREE.MeshStandardMaterial({ color: 0x4c1d95, roughness: 0.35, metalness: 0.65 });
  const emberMat = new THREE.MeshStandardMaterial({
    color: 0xf43f5e,
    emissive: 0xe11d48,
    emissiveIntensity: 1.6,
    roughness: 0.2,
  });

  addShadow(group, 1.8, 1.8);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(1.05, 1.1, 0.58), obsidianMat);
  torso.position.set(0, 1.5, 0);
  torso.castShadow = true;
  group.add(torso);

  const coreMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), emberMat);
  coreMesh.position.set(0, 1.55, 0.32);
  group.add(coreMesh);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.56, 0.54), obsidianMat);
  head.position.set(0, 2.34, 0.04);
  head.castShadow = true;
  group.add(head);

  const crown = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.18, 0.62), armorMat);
  crown.position.set(0, 2.66, 0.04);
  group.add(crown);

  for (const side of [-1, 1]) {
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.42, 4), emberMat);
    spike.position.set(side * 0.28, 2.86, 0.04);
    group.add(spike);

    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 0.05), emberMat);
    eye.position.set(side * 0.14, 2.38, 0.31);
    group.add(eye);

    const pauldron = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.32, 0.64), armorMat);
    pauldron.position.set(side * 0.68, 1.92, 0);
    group.add(pauldron);
  }

  const arms: THREE.Object3D[] = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.72, 1.8, 0);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.96, 0.32), obsidianMat);
    arm.position.y = -0.44;
    arm.castShadow = true;
    pivot.add(arm);
    group.add(pivot);
    arms.push(pivot);
  }

  const legs: THREE.Object3D[] = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.28, 0.95, 0);
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.95, 0.36), obsidianMat);
    leg.position.y = -0.47;
    leg.castShadow = true;
    pivot.add(leg);
    group.add(pivot);
    legs.push(pivot);
  }

  return { group, legs, arms, coreMesh };
}

function buildVillagerMesh(): { group: THREE.Group; legs: THREE.Object3D[]; arms: THREE.Object3D[] } {
  const group = new THREE.Group();
  const robeMat = new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.82 });
  const apronMat = new THREE.MeshStandardMaterial({ color: 0xd4a44a, roughness: 0.72 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xd9a886, roughness: 0.72 });
  const hatMat = new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.85 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.2 });

  addShadow(group, 1.1, 1.1);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.74, 0.34), robeMat);
  torso.position.set(0, 1.02, 0);
  torso.castShadow = true;
  group.add(torso);

  const sash = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.52, 0.06), apronMat);
  sash.position.set(0, 0.96, 0.18);
  group.add(sash);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.46, 0.42), skinMat);
  head.position.set(0, 1.62, 0);
  head.castShadow = true;
  group.add(head);

  const brim = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.08, 0.62), hatMat);
  brim.position.set(0, 1.85, 0);
  group.add(brim);

  const hatTop = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.18, 0.4), hatMat);
  hatTop.position.set(0, 1.98, 0);
  group.add(hatTop);

  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.14, 0.1), skinMat);
  nose.position.set(0, 1.56, 0.24);
  group.add(nose);

  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.04), eyeMat);
    eye.position.set(side * 0.1, 1.66, 0.21);
    group.add(eye);
  }

  const arms: THREE.Object3D[] = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.36, 1.32, 0);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.52, 0.18), robeMat);
    arm.position.y = -0.24;
    arm.castShadow = true;
    pivot.add(arm);
    group.add(pivot);
    arms.push(pivot);
  }

  const legs: THREE.Object3D[] = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.14, 0.64, 0);
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.64, 0.22), hatMat);
    leg.position.y = -0.32;
    leg.castShadow = true;
    pivot.add(leg);
    group.add(pivot);
    legs.push(pivot);
  }

  return { group, legs, arms };
}

function buildScorpionMesh(): { group: THREE.Group; legs: THREE.Object3D[]; arms: THREE.Object3D[]; coreMesh: THREE.Mesh } {
  const group = new THREE.Group();
  const shellMat = new THREE.MeshStandardMaterial({ color: 0x9a4c18, roughness: 0.65, metalness: 0.12 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x5c2b0c, roughness: 0.78 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0xd97706, emissiveIntensity: 0.9, roughness: 0.2 });
  const venomMat = new THREE.MeshStandardMaterial({ color: 0xa3e635, emissive: 0x65a30d, emissiveIntensity: 0.9, roughness: 0.25 });

  addShadow(group, 1.2, 1.4);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.26, 0.76), shellMat);
  torso.position.set(0, 0.28, 0);
  torso.castShadow = true;
  group.add(torso);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.22, 0.28), darkMat);
  head.position.set(0, 0.28, 0.44);
  group.add(head);

  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.06), eyeMat);
    eye.position.set(side * 0.12, 0.34, 0.56);
    group.add(eye);
  }

  // Curved segmented tail rising behind body
  const tail1 = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.28), darkMat);
  tail1.position.set(0, 0.42, -0.44);
  tail1.rotation.x = 0.55;
  group.add(tail1);
  const tail2 = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.34, 0.18), shellMat);
  tail2.position.set(0, 0.68, -0.48);
  tail2.rotation.x = -0.25;
  group.add(tail2);
  const tail3 = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.28), darkMat);
  tail3.position.set(0, 0.88, -0.3);
  group.add(tail3);

  const coreMesh = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.22, 5), venomMat);
  coreMesh.position.set(0, 0.84, -0.14);
  coreMesh.rotation.x = Math.PI * 0.65;
  group.add(coreMesh);

  // Articulated pincers
  const arms: THREE.Object3D[] = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.32, 0.28, 0.42);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.34), darkMat);
    arm.position.set(side * 0.04, 0, 0.16);
    pivot.add(arm);
    const claw = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.22), shellMat);
    claw.position.set(side * 0.02, 0, 0.38);
    pivot.add(claw);
    group.add(pivot);
    arms.push(pivot);
  }

  // 4 walking leg pivots
  const legs: THREE.Object3D[] = [];
  const legPos: [number, number][] = [
    [-0.32, 0.2],
    [0.32, 0.2],
    [-0.32, -0.2],
    [0.32, -0.2],
  ];
  for (const [lx, lz] of legPos) {
    const pivot = new THREE.Group();
    pivot.position.set(lx, 0.24, lz);
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.24, 0.1), darkMat);
    leg.position.set(lx > 0 ? 0.08 : -0.08, -0.1, 0);
    pivot.add(leg);
    group.add(pivot);
    legs.push(pivot);
  }

  return { group, legs, arms, coreMesh };
}

function buildGolemMesh(): { group: THREE.Group; legs: THREE.Object3D[]; arms: THREE.Object3D[]; coreMesh: THREE.Mesh } {
  const group = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.78, metalness: 0.18 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7 });
  const crystalMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 1.25,
    roughness: 0.2,
  });

  addShadow(group, 1.5, 1.5);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.92, 0.56), stoneMat);
  torso.position.set(0, 1.24, 0);
  torso.castShadow = true;
  group.add(torso);

  const waist = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.28, 0.42), darkMat);
  waist.position.set(0, 0.72, 0);
  group.add(waist);

  const coreMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), crystalMat);
  coreMesh.position.set(0, 1.28, 0.31);
  group.add(coreMesh);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.44, 0.44), darkMat);
  head.position.set(0, 1.9, 0.06);
  head.castShadow = true;
  group.add(head);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.1, 0.06), crystalMat);
  visor.position.set(0, 1.92, 0.29);
  group.add(visor);

  const spire = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), crystalMat);
  spire.position.set(0, 2.24, 0.06);
  group.add(spire);

  const arms: THREE.Object3D[] = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.64, 1.56, 0);
    const pauldron = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.28, 0.34), crystalMat);
    pauldron.position.y = -0.05;
    pivot.add(pauldron);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.86, 0.28), stoneMat);
    arm.position.y = -0.5;
    arm.castShadow = true;
    pivot.add(arm);
    group.add(pivot);
    arms.push(pivot);
  }

  const legs: THREE.Object3D[] = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.26, 0.68, 0);
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.68, 0.34), darkMat);
    leg.position.y = -0.34;
    leg.castShadow = true;
    pivot.add(leg);
    group.add(pivot);
    legs.push(pivot);
  }

  return { group, legs, arms, coreMesh };
}

export class MobManager {
  mobs: MobEntity[] = [];
  private scene: THREE.Scene;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
  }

  private pickBiomeKind(world: VoxelWorld, x: number, z: number): MobKind {
    const biome = world.getBiomeAt(x, z);
    const r = Math.random();
    if (biome === 'shore') {
      return r < 0.5 ? 'turtle' : r < 0.8 ? 'fish' : 'fox';
    }
    if (biome === 'peaks') {
      return r < 0.58 ? 'yeti' : r < 0.84 ? 'bird' : 'fox';
    }
    if (biome === 'desert') {
      return r < 0.34 ? 'scorpion' : r < 0.72 ? 'fox' : 'bird';
    }
    if (biome === 'volcanic') {
      return r < 0.32 ? 'golem' : r < 0.62 ? 'scorpion' : r < 0.84 ? 'boar' : 'bird';
    }
    if (biome === 'cherry') {
      return r < 0.45 ? 'fox' : r < 0.8 ? 'bird' : 'stag';
    }
    if (biome === 'forest') {
      if (r < 0.32) return 'stag';
      if (r < 0.6) return 'fox';
      if (r < 0.8) return 'bird';
      return 'boar';
    }
    // meadow
    if (r < 0.38) return 'sheep';
    if (r < 0.62) return 'boar';
    if (r < 0.82) return 'fox';
    return 'bird';
  }

  spawnInitialFauna(world: VoxelWorld, centerX: number, centerZ: number) {
    for (let i = 0; i < 16; i++) {
      const ang = (i / 16) * Math.PI * 2 + 0.3;
      const dist = 12 + (i % 5) * 8;
      const x = centerX + Math.cos(ang) * dist;
      const z = centerZ + Math.sin(ang) * dist;
      const y = world.getSurfaceHeight(x, z);
      const kind = this.pickBiomeKind(world, x, z);
      if (kind === 'fish') {
        if (y < WATER_LEVEL - 1) this.spawnMob('fish', x, WATER_LEVEL - 1.2, z);
      } else if ((y > WATER_LEVEL + 0.3 || kind === 'turtle' || kind === 'bird') && world.getBlock(x, y - 1, z) !== BlockId.Lava) {
        this.spawnMob(kind, x, Math.max(WATER_LEVEL + 0.5, y) + (kind === 'bird' ? 6 : 0), z);
      }
    }
  }

  spawnMob(kind: MobKind, x: number, y: number, z: number, opts?: { isBaby?: boolean; tamed?: boolean; homePos?: THREE.Vector3 }): MobEntity {
    const spec = MOB_SPECS[kind];
    let built: {
      group: THREE.Group;
      legs: THREE.Object3D[];
      arms: THREE.Object3D[];
      coreMesh?: THREE.Mesh;
      woolMeshes?: THREE.Mesh[];
    };
    switch (kind) {
      case 'boar':
        built = buildBoarMesh();
        break;
      case 'stag':
        built = buildStagMesh();
        break;
      case 'fox':
        built = buildFoxMesh();
        break;
      case 'turtle':
        built = buildTurtleMesh();
        break;
      case 'yeti':
        built = buildYetiMesh();
        break;
      case 'stalker':
        built = buildStalkerMesh();
        break;
      case 'wisp':
        built = buildWispMesh();
        break;
      case 'fish':
        built = buildFishMesh();
        break;
      case 'bird':
        built = buildBirdMesh();
        break;
      case 'villager':
        built = buildVillagerMesh();
        break;
      case 'dreadlord':
        built = buildDreadlordMesh();
        break;
      case 'scorpion':
        built = buildScorpionMesh();
        break;
      case 'golem':
        built = buildGolemMesh();
        break;
      default:
        built = buildSheepMesh();
        break;
    }

    built.group.position.set(x, y, z);
    if (opts?.isBaby) {
      built.group.scale.setScalar(0.62);
    }
    this.scene.add(built.group);

    const mob: MobEntity = {
      kind,
      group: built.group,
      legs: built.legs,
      arms: built.arms,
      coreMesh: built.coreMesh,
      woolMeshes: built.woolMeshes,
      homePos: opts?.homePos ? opts.homePos.clone() : kind === 'villager' ? new THREE.Vector3(x, y, z) : undefined,
      pos: new THREE.Vector3(x, y, z),
      vel: new THREE.Vector3(),
      yaw: Math.random() * Math.PI * 2,
      hp: spec.hp,
      maxHp: spec.hp,
      tamed: opts?.tamed,
      isBaby: opts?.isBaby,
      aiTimer: Math.random() * 3,
      walkPhase: 0,
      hitFlashTimer: 0,
      attackWindup: 0,
      attackCooldown: 0,
      bossAbilityCooldown: 2.2,
      fleeTimer: 0,
      aggroTimer: 0,
      hoverSeed: Math.random() * Math.PI * 2,
    };
    this.mobs.push(mob);
    return mob;
  }

  canTameWith(mob: MobEntity, itemId: BlockId): boolean {
    if (mob.tamed || mob.kind === 'villager') return false;
    return MOB_SPECS[mob.kind].tameItem === itemId;
  }

  tameMob(mob: MobEntity, particles: ParticlePool): boolean {
    if (mob.tamed) return false;
    mob.tamed = true;
    mob.fleeTimer = 0;
    mob.hp = mob.maxHp;
    const collar = new THREE.Mesh(
      new THREE.BoxGeometry(0.38, 0.09, 0.22),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xca8a04, emissiveIntensity: 0.45, roughness: 0.3 })
    );
    const cy = mob.kind === 'stag' ? 1.25 : mob.kind === 'sheep' ? 0.56 : 0.48;
    const cz = mob.kind === 'stag' ? 0.42 : mob.kind === 'sheep' ? 0.35 : 0.3;
    collar.position.set(0, cy, cz);
    mob.group.add(collar);
    particles.burst(mob.pos.x, mob.pos.y + 0.8, mob.pos.z, '#4ade80', 14, 3.2);
    return true;
  }

  setStagSaddled(mob: MobEntity): boolean {
    if (mob.kind !== 'stag' || mob.saddled) return false;
    mob.saddled = true;
    const saddleMat = new THREE.MeshStandardMaterial({ color: 0x7c3f1d, roughness: 0.72 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xd4a44a, roughness: 0.35, metalness: 0.78 });
    const pad = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.14, 0.46), saddleMat);
    pad.position.set(0, 1.24, 0.02);
    mob.group.add(pad);
    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.08, 0.12), trimMat);
    buckle.position.set(0, 1.18, 0.02);
    mob.group.add(buckle);
    return true;
  }

  shearSheep(mob: MobEntity, particles: ParticlePool): boolean {
    if (mob.kind !== 'sheep' || mob.isBaby || (mob.shearedTimer ?? 0) > 0) return false;
    mob.shearedTimer = 45;
    mob.woolMeshes?.forEach((m) => {
      m.visible = false;
    });
    particles.burst(mob.pos.x, mob.pos.y + 0.7, mob.pos.z, '#f4f1ea', 12, 2.8);
    return true;
  }

  tryBreedFeed(mob: MobEntity, itemId: BlockId, particles: ParticlePool): 'fed' | 'bred' | false {
    if (!mob.tamed || mob.isBaby) return false;
    if (mob.kind !== 'sheep' && mob.kind !== 'stag' && mob.kind !== 'fox') return false;
    if (MOB_SPECS[mob.kind].tameItem !== itemId) return false;
    if ((mob.breedCooldown ?? 0) > 0) return false;

    mob.breedReadyTimer = 20;
    mob.hp = mob.maxHp;
    particles.burst(mob.pos.x, mob.pos.y + 0.9, mob.pos.z, '#f472b6', 10, 2.6);

    const partner = this.mobs.find(
      (other) =>
        other !== mob &&
        other.tamed &&
        !other.isBaby &&
        other.kind === mob.kind &&
        (other.breedReadyTimer ?? 0) > 0 &&
        (other.breedCooldown ?? 0) <= 0 &&
        other.pos.distanceTo(mob.pos) <= 8.5
    );
    if (partner) {
      mob.breedReadyTimer = 0;
      partner.breedReadyTimer = 0;
      mob.breedCooldown = 45;
      partner.breedCooldown = 45;
      const bx = (mob.pos.x + partner.pos.x) * 0.5;
      const by = Math.max(mob.pos.y, partner.pos.y) + 0.1;
      const bz = (mob.pos.z + partner.pos.z) * 0.5;
      this.spawnMob(mob.kind, bx, by, bz, { isBaby: true, tamed: true });
      particles.burst(bx, by + 0.7, bz, '#4ade80', 16, 3.4);
      return 'bred';
    }
    return 'fed';
  }

  hitMobAtRay(origin: THREE.Vector3, dir: THREE.Vector3, maxDist = 4.2): MobEntity | null {
    let closest: MobEntity | null = null;
    let bestD = maxDist;
    for (const m of this.mobs) {
      const spec = MOB_SPECS[m.kind];
      const scale = m.isBaby ? 0.62 : 1.0;
      const cx = m.pos.x;
      const cy = m.pos.y + spec.hitCenterY * scale;
      const cz = m.pos.z;
      const toX = cx - origin.x;
      const toY = cy - origin.y;
      const toZ = cz - origin.z;
      const proj = toX * dir.x + toY * dir.y + toZ * dir.z;
      if (proj < 0 || proj > bestD) continue;
      const px = origin.x + dir.x * proj - cx;
      const py = origin.y + dir.y * proj - cy;
      const pz = origin.z + dir.z * proj - cz;
      const rad = spec.hitRadius * scale;
      if (px * px + py * py + pz * pz <= rad * rad) {
        bestD = proj;
        closest = m;
      }
    }
    return closest;
  }

  damageMob(mob: MobEntity, dmg: number, knockDir: THREE.Vector3, particles: ParticlePool, drops: ItemDropManager): boolean {
    const spec = MOB_SPECS[mob.kind];
    mob.hp -= dmg;
    mob.hitFlashTimer = 0.16;
    mob.vel.x = knockDir.x * 5.2;
    mob.vel.y = 3.8;
    mob.vel.z = knockDir.z * 5.2;
    if (spec.skittish && !mob.tamed) {
      mob.fleeTimer = 3.2;
    } else if (spec.neutral) {
      mob.aggroTimer = 10;
    }
    particles.burst(mob.pos.x, mob.pos.y + spec.hitCenterY, mob.pos.z, spec.particleColor, 10, 3.0);

    if (mob.hp <= 0) {
      this.disposeMobGroup(mob.group);
      const idx = this.mobs.indexOf(mob);
      if (idx >= 0) this.mobs.splice(idx, 1);
      drops.spawn(spec.dropId, mob.pos.x, mob.pos.y + 0.5, mob.pos.z);
      if (mob.kind === 'dreadlord') {
        drops.spawn(BlockId.CrystalSword, mob.pos.x + 0.35, mob.pos.y + 0.7, mob.pos.z, 1);
        drops.spawn(BlockId.FireCharm, mob.pos.x - 0.35, mob.pos.y + 0.7, mob.pos.z, 1);
        drops.spawn(BlockId.DiamondOre, mob.pos.x, mob.pos.y + 0.7, mob.pos.z + 0.35, 2);
        drops.spawn(BlockId.Crystal, mob.pos.x, mob.pos.y + 0.7, mob.pos.z - 0.35, 2);
      } else if (mob.kind === 'golem') {
        drops.spawn(BlockId.DiamondOre, mob.pos.x + 0.25, mob.pos.y + 0.6, mob.pos.z, 1);
      }
      return true;
    }
    return false;
  }

  update(
    dt: number,
    world: VoxelWorld,
    playerPos: THREE.Vector3,
    isNight: boolean,
    isSurvival: boolean,
    onPlayerHit: (dmg: number, dirX: number, dirZ: number, isShadowOrFire?: boolean) => void,
    particles?: ParticlePool,
    drops?: ItemDropManager,
    onBossShoot?: (origin: THREE.Vector3, dir: THREE.Vector3) => void,
    onBossWave?: (pos: THREE.Vector3) => void
  ) {
    let peacefulCount = 0;
    let nocturnalHostileCount = 0;
    let scorpionCount = 0;
    let hasBoss = false;
    let abyssSentinelCount = 0;
    for (const m of this.mobs) {
      if (m.kind === 'stalker' || m.kind === 'wisp' || m.kind === 'dreadlord') {
        nocturnalHostileCount++;
      } else if (m.kind === 'scorpion') {
        scorpionCount++;
      } else if (!MOB_SPECS[m.kind].hostile) {
        peacefulCount++;
      }
      if (m.kind === 'dreadlord') hasBoss = true;
      if (m.kind === 'golem' && Math.hypot(m.pos.x - ABYSS_CENTER.x, m.pos.z - ABYSS_CENTER.z) < 60) {
        abyssSentinelCount++;
      }
    }

    const playerInAbyss = Math.hypot(playerPos.x - ABYSS_CENTER.x, playerPos.z - ABYSS_CENTER.z) < 55;
    if (playerInAbyss && isSurvival && abyssSentinelCount < 2 && Math.random() < dt * 0.45) {
      const ang = Math.random() * Math.PI * 2;
      const sx = ABYSS_CENTER.x + Math.cos(ang) * 11;
      const sz = ABYSS_CENTER.z + Math.sin(ang) * 11;
      this.spawnMob('golem', sx, 74.2, sz);
    }

    if (!playerInAbyss && peacefulCount < 20 && Math.random() < dt * 0.72) {
      const ang = Math.random() * Math.PI * 2;
      const dist = 20 + Math.random() * 36;
      const sx = playerPos.x + Math.cos(ang) * dist;
      const sz = playerPos.z + Math.sin(ang) * dist;
      const sy = world.getSurfaceHeight(sx, sz);
      let kind = this.pickBiomeKind(world, sx, sz);
      if ((!isSurvival && MOB_SPECS[kind].hostile) || (kind === 'scorpion' && scorpionCount >= 4)) {
        kind = 'fox';
      }
      if (kind === 'fish') {
        if (sy < WATER_LEVEL - 1) this.spawnMob('fish', sx, WATER_LEVEL - 1.2, sz);
      } else if ((sy > WATER_LEVEL + 0.3 || kind === 'turtle' || kind === 'bird') && world.getBlock(sx, sy - 1, sz) !== BlockId.Lava) {
        this.spawnMob(kind, sx, Math.max(WATER_LEVEL + 0.5, sy) + (kind === 'bird' ? 6 : 0), sz);
      }
    }

    // Manage nocturnal hostile creatures & rare Dreadlord Night Boss in survival mode
    if (!playerInAbyss && isSurvival && isNight && nocturnalHostileCount < 6 && Math.random() < dt * 0.42) {
      const ang = Math.random() * Math.PI * 2;
      const dist = 16 + Math.random() * 18;
      const sx = playerPos.x + Math.cos(ang) * dist;
      const sz = playerPos.z + Math.sin(ang) * dist;
      const sy = world.getSurfaceHeight(sx, sz);
      if (sy > WATER_LEVEL + 0.3 && world.getBlock(sx, sy - 1, sz) !== BlockId.Lava) {
        const spawnBoss = !hasBoss && Math.random() < 0.14;
        const hostileKind: MobKind = spawnBoss ? 'dreadlord' : Math.random() < 0.4 ? 'wisp' : 'stalker';
        this.spawnMob(hostileKind, sx, sy, sz);
      }
    }

    // Spawn Village Traders near discovered Frontier Villages (max 1 per village, only when chunk loaded)
    const nearbyVillages = world.getVillageCentersNear(playerPos.x, playerPos.z, 54);
    for (const vc of nearbyVillages) {
      if (!world.isChunkLoaded(vc.x + 0.5, vc.z + 1.5)) continue;
      const hasTrader = this.mobs.some(
        (m) => m.kind === 'villager' && Math.hypot(m.pos.x - vc.x, m.pos.z - vc.z) < 18
      );
      if (!hasTrader) {
        this.spawnMob('villager', vc.x + 0.5, vc.y + 1.1, vc.z + 1.5, {
          homePos: new THREE.Vector3(vc.x + 0.5, vc.y + 1.1, vc.z + 1.5),
        });
      }
    }

    const nowSec = performance.now() * 0.001;

    for (let i = this.mobs.length - 1; i >= 0; i--) {
      const m = this.mobs[i];
      const spec = MOB_SPECS[m.kind];

      const distPlayer = Math.hypot(playerPos.x - m.pos.x, playerPos.z - m.pos.z);
      const mobInAbyss = Math.hypot(m.pos.x - ABYSS_CENTER.x, m.pos.z - ABYSS_CENTER.z) < 68;
      const daytimeDespawn =
        !isNight && (m.kind === 'stalker' || m.kind === 'wisp' || (m.kind === 'dreadlord' && !mobInAbyss));
      if (!m.tamed && ((spec.hostile && (!isSurvival || daytimeDespawn)) || distPlayer > 82)) {
        this.disposeMobGroup(m.group);
        this.mobs.splice(i, 1);
        continue;
      }

      if (m.breedReadyTimer && m.breedReadyTimer > 0) {
        m.breedReadyTimer = Math.max(0, m.breedReadyTimer - dt);
      }
      if (m.breedCooldown && m.breedCooldown > 0) {
        m.breedCooldown = Math.max(0, m.breedCooldown - dt);
      }
      if (m.shearedTimer && m.shearedTimer > 0) {
        m.shearedTimer = Math.max(0, m.shearedTimer - dt);
        if (m.shearedTimer <= 0) {
          m.woolMeshes?.forEach((w) => {
            w.visible = true;
          });
        }
      }

      const baseScale = m.isBaby ? 0.62 : 1.0;
      if (m.hitFlashTimer > 0) {
        m.hitFlashTimer = Math.max(0, m.hitFlashTimer - dt);
        const s = 1 + m.hitFlashTimer * 0.6;
        m.group.scale.set(s * baseScale, (1 / Math.sqrt(s)) * baseScale, s * baseScale);
      } else {
        m.group.scale.set(baseScale, baseScale, baseScale);
      }

      if (m.attackCooldown > 0) m.attackCooldown -= dt;
      if (m.bossAbilityCooldown > 0) m.bossAbilityCooldown -= dt;
      if (m.fleeTimer > 0) m.fleeTimer = Math.max(0, m.fleeTimer - dt);
      if (m.aggroTimer > 0) m.aggroTimer = Math.max(0, m.aggroTimer - dt);

      if (!world.isChunkLoaded(m.pos.x, m.pos.z)) {
        m.group.position.copy(m.pos);
        m.group.rotation.y = m.yaw;
        continue;
      }

      const isAggressive =
        !m.tamed &&
        isSurvival &&
        ((spec.hostile && distPlayer < 24) ||
          (m.kind === 'golem' && mobInAbyss && distPlayer < 24) ||
          (spec.neutral && m.aggroTimer > 0 && distPlayer < 20));

      let moveSpeed = 0;
      if (m.tamed) {
        // Tamed fox defends player against nearby hostiles
        let targetHostile: MobEntity | null = null;
        if (m.kind === 'fox' && particles && drops) {
          let bestH = 12;
          for (const other of this.mobs) {
            if (!MOB_SPECS[other.kind].hostile) continue;
            const hd = Math.hypot(other.pos.x - m.pos.x, other.pos.z - m.pos.z);
            if (hd < bestH) {
              bestH = hd;
              targetHostile = other;
            }
          }
        }
        if (targetHostile && particles && drops) {
          const dx = targetHostile.pos.x - m.pos.x;
          const dz = targetHostile.pos.z - m.pos.z;
          const hd = Math.max(0.01, Math.hypot(dx, dz));
          m.yaw = Math.atan2(dx, dz);
          if (hd < 1.8 && m.attackCooldown <= 0) {
            m.attackCooldown = 1.1;
            _pos.set(dx / hd, 0, dz / hd);
            const targetIdx = this.mobs.indexOf(targetHostile);
            const killed = this.damageMob(targetHostile, 3, _pos, particles, drops);
            if (killed && targetIdx >= 0 && targetIdx < i) {
              i--;
            }
          } else {
            moveSpeed = spec.chaseSpeed;
          }
        } else if (distPlayer > 14 && distPlayer < 64) {
          // Teleport gently closer if player ran ahead in the same dimension, landing on safe solid ground
          const playerInAbyss =
            Math.hypot(playerPos.x - ABYSS_CENTER.x, playerPos.z - ABYSS_CENTER.z) < 75;
          const petInAbyss = Math.hypot(m.pos.x - ABYSS_CENTER.x, m.pos.z - ABYSS_CENTER.z) < 75;
          if (playerInAbyss === petInAbyss) {
            const tx = playerPos.x + (Math.random() - 0.5) * 3;
            const tz = playerPos.z + (Math.random() - 0.5) * 3;
            const topSolid = world.getColumnTopSolidY(tx, tz);
            if (topSolid > 0) {
              const standY = Math.abs(topSolid - playerPos.y) <= 4 ? topSolid : playerPos.y + 0.5;
              const standBlock = world.getBlock(tx, standY - 0.1, tz);
              const feetBlock = world.getBlock(tx, standY + 0.2, tz);
              if (
                standBlock !== BlockId.Lava &&
                feetBlock !== BlockId.Lava &&
                !isPointInsideSolidBlock(world, tx, standY + 0.3, tz) &&
                !isPointInsideSolidBlock(world, tx, standY + 1.0, tz)
              ) {
                m.pos.set(tx, standY, tz);
                m.vel.set(0, 0, 0);
              }
            }
          }
        } else if (distPlayer > 4.2) {
          const dx = playerPos.x - m.pos.x;
          const dz = playerPos.z - m.pos.z;
          m.yaw = Math.atan2(dx, dz);
          moveSpeed = distPlayer > 8 ? spec.chaseSpeed : spec.speed * 1.35;
        }
      } else if (m.fleeTimer > 0) {
        const dx = m.pos.x - playerPos.x;
        const dz = m.pos.z - playerPos.z;
        m.yaw = Math.atan2(dx, dz);
        moveSpeed = spec.chaseSpeed;
      } else if (isAggressive) {
        const dx = playerPos.x - m.pos.x;
        const dz = playerPos.z - m.pos.z;
        m.yaw = Math.atan2(dx, dz);

        // Dreadlord boss special ranged orb & close shockwave slam
        if (m.kind === 'dreadlord' && m.bossAbilityCooldown <= 0) {
          if (distPlayer >= 4.2 && distPlayer <= 22 && onBossShoot) {
            m.bossAbilityCooldown = 3.1;
            _pos.set(m.pos.x, m.pos.y + 1.65, m.pos.z);
            _scale.set(
              playerPos.x - _pos.x,
              playerPos.y + 1.1 - _pos.y,
              playerPos.z - _pos.z
            ).normalize();
            onBossShoot(_pos, _scale);
          } else if (distPlayer < 4.2 && Math.abs(playerPos.y - m.pos.y) < 3.5 && onBossWave) {
            m.bossAbilityCooldown = 5.0;
            onBossWave(m.pos);
            const len = Math.max(0.01, Math.hypot(dx, dz));
            onPlayerHit(4, dx / len, dz / len, true);
          }
        }

        if (distPlayer < 2.2 && Math.abs(playerPos.y - m.pos.y) < 2.2) {
          if (m.attackCooldown <= 0) {
            m.attackWindup += dt;
            if (!spec.flying) {
              m.arms.forEach((a) => {
                a.rotation.x = -Math.min(2.1, m.attackWindup * 4.5);
              });
            }
            if (m.attackWindup >= 0.42) {
              m.attackWindup = 0;
              m.attackCooldown = 1.35;
              const len = Math.max(0.01, Math.hypot(dx, dz));
              onPlayerHit(spec.attackDmg, dx / len, dz / len, m.kind === 'dreadlord' || m.kind === 'wisp');
            }
          }
        } else {
          m.attackWindup = Math.max(0, m.attackWindup - dt * 2);
          moveSpeed = spec.chaseSpeed;
        }
      } else if (m.kind === 'villager' && m.homePos) {
        const homeDx = m.homePos.x - m.pos.x;
        const homeDz = m.homePos.z - m.pos.z;
        const homeDist = Math.hypot(homeDx, homeDz);
        if (distPlayer < 4.5) {
          m.yaw = Math.atan2(playerPos.x - m.pos.x, playerPos.z - m.pos.z);
          moveSpeed = 0;
        } else if (homeDist > 7.5) {
          m.yaw = Math.atan2(homeDx, homeDz);
          moveSpeed = spec.speed * 1.1;
        } else {
          m.aiTimer -= dt;
          if (m.aiTimer <= 0) {
            m.aiTimer = 2.2 + Math.random() * 3.5;
            m.yaw += (Math.random() - 0.5) * 1.8;
          }
          if (m.aiTimer > 1.4) moveSpeed = spec.speed;
        }
      } else {
        m.aiTimer -= dt;
        if (m.aiTimer <= 0) {
          m.aiTimer = 1.8 + Math.random() * 3.2;
          m.yaw += (Math.random() - 0.5) * 2.2;
          m.walkPhase = Math.random() > 0.25 ? m.walkPhase + 0.01 : 0;
        }
        if (m.aiTimer > 0.75) {
          moveSpeed = spec.speed;
        }
      }

      // Mob-to-Mob soft separation impulse
      for (let j = i - 1; j >= 0; j--) {
        const other = this.mobs[j];
        const sx = m.pos.x - other.pos.x;
        const sz = m.pos.z - other.pos.z;
        const d2 = sx * sx + sz * sz;
        if (d2 > 0.0001 && d2 < 0.76 && Math.abs(m.pos.y - other.pos.y) < 1.6) {
          const dist = Math.sqrt(d2);
          const push = (0.88 - dist) * 6.0 * dt;
          const ux = (sx / dist) * push;
          const uz = (sz / dist) * push;
          m.vel.x += ux;
          m.vel.z += uz;
          other.vel.x -= ux;
          other.vel.z -= uz;
        }
      }

      // Water buoyancy, hover lift (wisp / bird), aquatic swimming (fish), or gravity
      const inWater = world.getBlock(m.pos.x, m.pos.y + 0.35, m.pos.z) === BlockId.Water;
      if (spec.flying) {
        const surfY = world.getColumnTopSolidY(m.pos.x, m.pos.z);
        const targetY =
          m.kind === 'bird'
            ? Math.max(WATER_LEVEL + 4.5, surfY + 5.2) + Math.sin(nowSec * 1.6 + m.hoverSeed) * 1.8
            : Math.max(surfY + 0.75, Math.min(surfY + 2.4, playerPos.y + 0.7)) + Math.sin(nowSec * 3.2 + m.hoverSeed) * 0.35;
        m.vel.y = THREE.MathUtils.damp(m.vel.y, (targetY - m.pos.y) * 3.5, 6, dt);
      } else if (m.kind === 'fish') {
        const targetFishY = Math.min(WATER_LEVEL - 0.55, Math.max(world.getColumnTopSolidY(m.pos.x, m.pos.z) + 0.5, WATER_LEVEL - 1.6));
        m.vel.y = inWater
          ? THREE.MathUtils.damp(m.vel.y, (targetFishY - m.pos.y) * 3.0 + Math.sin(nowSec * 2.5 + m.hoverSeed) * 0.25, 5, dt)
          : Math.max(-20, m.vel.y - 20 * dt);
      } else if (inWater) {
        m.vel.y = THREE.MathUtils.damp(m.vel.y, spec.aquatic ? 1.0 : 1.8, 5, dt);
      } else {
        m.vel.y = Math.max(-28, m.vel.y - 24 * dt);
      }

      const speedScale = inWater ? (m.kind === 'fish' ? 1.15 : spec.aquatic ? 1.45 : 0.58) : 1.0;
      const vx = Math.sin(m.yaw) * moveSpeed * speedScale + m.vel.x;
      const vz = Math.cos(m.yaw) * moveSpeed * speedScale + m.vel.z;
      const horizDamp = Math.exp(-8 * dt);
      m.vel.x *= horizDamp;
      m.vel.z *= horizDamp;

      // Fish stay inside water; peaceful land creatures avoid steep cliff drops
      if (m.kind === 'fish' && moveSpeed > 0.05) {
        const aheadX = m.pos.x + Math.sin(m.yaw) * 1.25;
        const aheadZ = m.pos.z + Math.cos(m.yaw) * 1.25;
        const aheadBlock = world.getBlock(aheadX, WATER_LEVEL - 0.8, aheadZ);
        if (aheadBlock !== BlockId.Water) {
          m.yaw += Math.PI * 0.78;
        }
      } else if (!spec.hostile && !spec.aquatic && !spec.flying && m.aggroTimer <= 0 && moveSpeed > 0.1 && !inWater) {
        const aheadX = m.pos.x + Math.sin(m.yaw) * 0.95;
        const aheadZ = m.pos.z + Math.cos(m.yaw) * 0.95;
        const hasFloor =
          BLOCKS[world.getBlock(aheadX, m.pos.y - 0.5, aheadZ)].solid ||
          BLOCKS[world.getBlock(aheadX, m.pos.y - 1.5, aheadZ)].solid;
        if (!hasFloor) {
          m.yaw += Math.PI * 0.75;
        }
      }

      const mobR = spec.colRadius;
      const mobH = spec.colHeight;
      const collidesMob = (cx: number, cy: number, cz: number): boolean => {
        const minX = Math.floor(cx - mobR);
        const maxX = Math.floor(cx + mobR);
        const minY = Math.max(0, Math.floor(cy + 0.02) - 1);
        const maxY = Math.floor(cy + mobH);
        const minZ = Math.floor(cz - mobR);
        const maxZ = Math.floor(cz + mobR);
        for (let by = minY; by <= maxY; by++) {
          for (let bz = minZ; bz <= maxZ; bz++) {
            for (let bx = minX; bx <= maxX; bx++) {
              const b = world.getBlock(bx, by, bz);
              if (BLOCKS[b].solid) {
                const topY = by + getBlockTopOffset(b);
                if (cy < topY - 0.001 && cy + mobH > by + 0.001) return true;
              }
            }
          }
        }
        return false;
      };

      // Axis-separated X and Z resolution with clean slab/1-block ledge step-up
      let blocked = false;
      const canHop = inWater || collidesMob(m.pos.x, m.pos.y - 0.12, m.pos.z);
      const tryStepAxis = (candX: number, candZ: number): boolean => {
        if (!canHop) return false;
        const stepOffsets = [0.52, 1.02];
        for (const off of stepOffsets) {
          const stepY = m.pos.y + off;
          if (!collidesMob(m.pos.x, stepY, m.pos.z) && !collidesMob(candX, stepY, candZ)) {
            m.pos.set(candX, stepY, candZ);
            m.vel.y = Math.max(m.vel.y, off > 0.6 ? 2.4 : 1.0);
            return true;
          }
        }
        return false;
      };

      const nx = m.pos.x + vx * dt;
      if (!collidesMob(nx, m.pos.y, m.pos.z)) {
        m.pos.x = nx;
      } else if (!tryStepAxis(nx, m.pos.z)) {
        m.vel.x = 0;
        blocked = true;
      }

      const nz = m.pos.z + vz * dt;
      if (!collidesMob(m.pos.x, m.pos.y, nz)) {
        m.pos.z = nz;
      } else if (!tryStepAxis(m.pos.x, nz)) {
        m.vel.z = 0;
        blocked = true;
      }

      if (blocked && !isAggressive) {
        m.yaw += Math.PI * 0.65;
      }

      // Vertical resolution (slab/bed-aware surface snap)
      const nextY = m.pos.y + m.vel.y * dt;
      if (!collidesMob(m.pos.x, nextY, m.pos.z)) {
        m.pos.y = Math.max(2, nextY);
      } else {
        if (m.vel.y < 0) {
          const baseMinBy = Math.floor(nextY + 0.02);
          const minBy = Math.max(0, baseMinBy - 1);
          const maxBy = Math.max(baseMinBy, Math.floor(m.pos.y + 0.1));
          let highest = baseMinBy + 1;
          let found = false;
          for (let by = minBy; by <= maxBy; by++) {
            for (let bz = Math.floor(m.pos.z - mobR); bz <= Math.floor(m.pos.z + mobR); bz++) {
              for (let bx = Math.floor(m.pos.x - mobR); bx <= Math.floor(m.pos.x + mobR); bx++) {
                const b = world.getBlock(bx, by, bz);
                if (BLOCKS[b].solid) {
                  const top = by + getBlockTopOffset(b);
                  if (nextY < top - 0.001 && top <= m.pos.y + 0.2 && (!found || top > highest)) {
                    highest = top;
                    found = true;
                  }
                }
              }
            }
          }
          m.pos.y = found ? highest : baseMinBy + 1;
        }
        m.vel.y = 0;
      }

      if (mobInAbyss && m.pos.y < 52) {
        if (m.kind === 'dreadlord') {
          m.pos.set(ABYSS_CENTER.x + 0.5, 74.2, ABYSS_CENTER.z - 6.5);
          m.vel.set(0, 0, 0);
        } else if (m.kind === 'golem') {
          this.disposeMobGroup(m.group);
          this.mobs.splice(i, 1);
          continue;
        }
      }

      m.group.position.copy(m.pos);
      m.group.rotation.y = m.yaw;

      // Animate articulated limbs
      if ((m.kind === 'wisp' || m.kind === 'bird') && m.arms.length === 2) {
        const speed = m.kind === 'bird' ? 12.0 : 9.5;
        const amp = m.kind === 'bird' ? 0.62 : 0.48;
        const flap = Math.sin(nowSec * speed + m.hoverSeed) * amp;
        m.arms[0].rotation.z = flap;
        m.arms[1].rotation.z = -flap;
      } else if (moveSpeed > 0.1) {
        m.walkPhase += dt * moveSpeed * 4.5;
        const swing = Math.sin(m.walkPhase) * (spec.aquatic ? 0.35 : 0.55);
        if (m.legs.length === 4) {
          m.legs[0].rotation.x = swing;
          m.legs[1].rotation.x = -swing;
          m.legs[2].rotation.x = -swing;
          m.legs[3].rotation.x = swing;
        } else if (m.legs.length === 2) {
          m.legs[0].rotation.x = swing;
          m.legs[1].rotation.x = -swing;
          if (m.attackWindup <= 0 && m.arms.length === 2) {
            m.arms[0].rotation.x = -swing * 0.7;
            m.arms[1].rotation.x = swing * 0.7;
          }
        }
      } else {
        m.legs.forEach((l) => {
          l.rotation.x *= Math.exp(-10 * dt);
        });
        if (m.attackWindup <= 0) {
          m.arms.forEach((a) => {
            a.rotation.x *= Math.exp(-10 * dt);
          });
        }
      }

      if (m.coreMesh) {
        if (m.kind === 'fish') {
          m.coreMesh.rotation.y = Math.sin(nowSec * (moveSpeed > 0.1 ? 11 : 4.5) + m.hoverSeed) * 0.42;
        } else if (m.kind === 'scorpion') {
          m.coreMesh.rotation.x = Math.PI * 0.65 + Math.sin(nowSec * 5.2 + m.hoverSeed) * 0.2;
          if (m.attackWindup <= 0 && m.arms.length === 2) {
            const pinch = Math.sin(nowSec * 6.0 + m.hoverSeed) * 0.22;
            m.arms[0].rotation.y = pinch;
            m.arms[1].rotation.y = -pinch;
          }
        } else {
          m.coreMesh.rotation.y += dt * 1.8;
        }
      }
    }
  }

  private disposeMobGroup(group: THREE.Group) {
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((mat) => mat.dispose());
        } else {
          obj.material.dispose();
        }
      }
    });
    this.scene.remove(group);
  }

  clear() {
    for (const m of this.mobs) {
      this.disposeMobGroup(m.group);
    }
    this.mobs = [];
  }
}

export class CloudLayer {
  readonly mesh: THREE.InstancedMesh;
  private count: number;
  private basePositions: { x: number; y: number; z: number; sx: number; sz: number }[] = [];

  constructor(scene: THREE.Scene, count = 52) {
    this.count = count;
    const geo = new THREE.BoxGeometry(1, 1.8, 1);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.95,
      metalness: 0.0,
      transparent: true,
      opacity: 0.86,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, count);
    this.mesh.frustumCulled = false;

    for (let i = 0; i < count; i++) {
      this.basePositions.push({
        x: (Math.random() - 0.5) * 360,
        y: 104 + (i % 3) * 2.6,
        z: (Math.random() - 0.5) * 360,
        sx: 8 + Math.random() * 16,
        sz: 7 + Math.random() * 12,
      });
    }
    scene.add(this.mesh);
  }

  update(time: number, centerX: number, centerZ: number, skyTint: THREE.Color) {
    (this.mesh.material as THREE.MeshStandardMaterial).color.copy(skyTint);
    for (let i = 0; i < this.count; i++) {
      const c = this.basePositions[i];
      const wx = ((c.x + time * 1.2 + 180) % 360) - 180 + centerX;
      const wz = ((c.z + 180) % 360) - 180 + centerZ;
      _pos.set(wx, c.y, wz);
      _quat.identity();
      _scale.set(c.sx, 1, c.sz);
      _mat4.compose(_pos, _quat, _scale);
      this.mesh.setMatrixAt(i, _mat4);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

export type WeatherKind = 'clear' | 'rain' | 'snow';

export class WeatherSystem {
  private rainMesh: THREE.InstancedMesh;
  private snowMesh: THREE.InstancedMesh;
  private rainCount = 360;
  private snowCount = 300;
  private rx: Float32Array;
  private ry: Float32Array;
  private rz: Float32Array;
  private sx: Float32Array;
  private sy: Float32Array;
  private sz: Float32Array;
  private sphase: Float32Array;
  private elapsed = 0;

  constructor(scene: THREE.Scene) {
    const rainGeo = new THREE.BoxGeometry(0.032, 0.72, 0.032);
    const rainMat = new THREE.MeshBasicMaterial({
      color: 0xa5d8ff,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    });
    this.rainMesh = new THREE.InstancedMesh(rainGeo, rainMat, this.rainCount);
    this.rainMesh.frustumCulled = false;
    this.rainMesh.visible = false;
    scene.add(this.rainMesh);

    const snowGeo = new THREE.BoxGeometry(0.11, 0.11, 0.11);
    const snowMat = new THREE.MeshBasicMaterial({
      color: 0xf1f5f9,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    this.snowMesh = new THREE.InstancedMesh(snowGeo, snowMat, this.snowCount);
    this.snowMesh.frustumCulled = false;
    this.snowMesh.visible = false;
    scene.add(this.snowMesh);

    const span = 44;
    const heightSpan = 32;
    this.rx = new Float32Array(this.rainCount);
    this.ry = new Float32Array(this.rainCount);
    this.rz = new Float32Array(this.rainCount);
    for (let i = 0; i < this.rainCount; i++) {
      this.rx[i] = (Math.random() - 0.5) * span;
      this.ry[i] = Math.random() * heightSpan;
      this.rz[i] = (Math.random() - 0.5) * span;
    }

    this.sx = new Float32Array(this.snowCount);
    this.sy = new Float32Array(this.snowCount);
    this.sz = new Float32Array(this.snowCount);
    this.sphase = new Float32Array(this.snowCount);
    for (let i = 0; i < this.snowCount; i++) {
      this.sx[i] = (Math.random() - 0.5) * span;
      this.sy[i] = Math.random() * heightSpan;
      this.sz[i] = (Math.random() - 0.5) * span;
      this.sphase[i] = Math.random() * Math.PI * 2;
    }
  }

  update(dt: number, world: VoxelWorld, center: THREE.Vector3, kind: WeatherKind, intensity: number) {
    this.elapsed += dt;
    const span = 44;
    const halfSpan = span * 0.5;
    const heightSpan = 32;
    const baseY = center.y - 3;

    const showRain = kind === 'rain' && intensity > 0.02;
    const showSnow = kind === 'snow' && intensity > 0.02;
    this.rainMesh.visible = showRain;
    this.snowMesh.visible = showSnow;

    if (showRain) {
      const activeCount = Math.floor(this.rainCount * Math.min(1, intensity));
      (this.rainMesh.material as THREE.MeshBasicMaterial).opacity = 0.52 * Math.min(1, intensity);
      _euler.set(0.08, 0, -0.1);
      _quat.setFromEuler(_euler);

      for (let i = 0; i < this.rainCount; i++) {
        if (i >= activeCount) {
          _mat4.makeScale(0, 0, 0);
          this.rainMesh.setMatrixAt(i, _mat4);
          continue;
        }
        this.rx[i] += 2.6 * dt;
        this.rz[i] += 1.2 * dt;
        this.ry[i] -= 25 * dt;

        // Wrap within box around player
        if (this.rx[i] > halfSpan) this.rx[i] -= span;
        if (this.rx[i] < -halfSpan) this.rx[i] += span;
        if (this.rz[i] > halfSpan) this.rz[i] -= span;
        if (this.rz[i] < -halfSpan) this.rz[i] += span;

        const wx = center.x + this.rx[i];
        const wz = center.z + this.rz[i];
        const topSolid = world.getColumnTopSolidY(wx, wz);

        if (this.ry[i] < 0 || baseY + this.ry[i] < topSolid) {
          this.ry[i] = heightSpan - Math.random() * 4;
        }

        const wy = baseY + this.ry[i];
        if (wy < topSolid) {
          _mat4.makeScale(0, 0, 0);
        } else {
          _pos.set(wx, wy, wz);
          _scale.set(1, 1, 1);
          _mat4.compose(_pos, _quat, _scale);
        }
        this.rainMesh.setMatrixAt(i, _mat4);
      }
      this.rainMesh.instanceMatrix.needsUpdate = true;
    }

    if (showSnow) {
      const activeCount = Math.floor(this.snowCount * Math.min(1, intensity));
      (this.snowMesh.material as THREE.MeshBasicMaterial).opacity = 0.85 * Math.min(1, intensity);

      for (let i = 0; i < this.snowCount; i++) {
        if (i >= activeCount) {
          _mat4.makeScale(0, 0, 0);
          this.snowMesh.setMatrixAt(i, _mat4);
          continue;
        }
        const flutter = Math.sin(this.elapsed * 2.1 + this.sphase[i]) * 1.4;
        this.sx[i] += (0.8 + flutter) * dt;
        this.sz[i] += Math.cos(this.elapsed * 1.7 + this.sphase[i]) * 0.9 * dt;
        this.sy[i] -= 3.2 * dt;

        if (this.sx[i] > halfSpan) this.sx[i] -= span;
        if (this.sx[i] < -halfSpan) this.sx[i] += span;
        if (this.sz[i] > halfSpan) this.sz[i] -= span;
        if (this.sz[i] < -halfSpan) this.sz[i] += span;

        const wx = center.x + this.sx[i];
        const wz = center.z + this.sz[i];
        const topSolid = world.getColumnTopSolidY(wx, wz);

        if (this.sy[i] < 0 || baseY + this.sy[i] < topSolid) {
          this.sy[i] = heightSpan - Math.random() * 3;
        }

        const wy = baseY + this.sy[i];
        if (wy < topSolid) {
          _mat4.makeScale(0, 0, 0);
        } else {
          _pos.set(wx, wy, wz);
          _euler.set(this.elapsed + this.sphase[i], this.elapsed * 0.7, 0);
          _quat.setFromEuler(_euler);
          _scale.set(1, 1, 1);
          _mat4.compose(_pos, _quat, _scale);
        }
        this.snowMesh.setMatrixAt(i, _mat4);
      }
      this.snowMesh.instanceMatrix.needsUpdate = true;
    }
  }

  dispose() {
    this.rainMesh.geometry.dispose();
    (this.rainMesh.material as THREE.Material).dispose();
    this.snowMesh.geometry.dispose();
    (this.snowMesh.material as THREE.Material).dispose();
  }
}

export type ProjectileKind = 'arrow' | 'shadow_bolt';

interface ActiveProjectile {
  kind: ProjectileKind;
  mesh: THREE.Group;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  stuck: boolean;
  damage: number;
}

export class ProjectileManager {
  private scene: THREE.Scene;
  private items: ActiveProjectile[] = [];
  private arrowWoodMat = new THREE.MeshStandardMaterial({ color: 0xa6743c, roughness: 0.8 });
  private arrowTipMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.3, metalness: 0.7 });
  private arrowFletchMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.7 });
  private boltMat = new THREE.MeshStandardMaterial({
    color: 0xf43f5e,
    emissive: 0xe11d48,
    emissiveIntensity: 1.8,
    roughness: 0.2,
  });
  private shaftGeo = new THREE.BoxGeometry(0.055, 0.055, 0.56);
  private tipGeo = new THREE.ConeGeometry(0.055, 0.14, 4);
  private fletchGeo = new THREE.BoxGeometry(0.11, 0.09, 0.12);
  private boltGeo = new THREE.OctahedronGeometry(0.22, 0);

  constructor(scene: THREE.Scene) {
    this.scene = scene;
  }

  spawn(kind: ProjectileKind, origin: THREE.Vector3, dir: THREE.Vector3, speed: number, damage: number) {
    const group = new THREE.Group();
    if (kind === 'arrow') {
      const shaft = new THREE.Mesh(this.shaftGeo, this.arrowWoodMat);
      group.add(shaft);
      const tip = new THREE.Mesh(this.tipGeo, this.arrowTipMat);
      tip.rotation.x = Math.PI / 2;
      tip.position.z = 0.32;
      group.add(tip);
      const fletch = new THREE.Mesh(this.fletchGeo, this.arrowFletchMat);
      fletch.position.z = -0.24;
      group.add(fletch);
    } else {
      const orb = new THREE.Mesh(this.boltGeo, this.boltMat);
      group.add(orb);
    }

    const pos = origin.clone();
    const vel = dir.clone().normalize().multiplyScalar(speed);
    group.position.copy(pos);
    _pos.copy(pos).add(vel);
    group.lookAt(_pos);
    this.scene.add(group);

    this.items.push({
      kind,
      mesh: group,
      pos,
      vel,
      life: kind === 'arrow' ? 6.0 : 4.2,
      stuck: false,
      damage,
    });
  }

  update(
    dt: number,
    world: VoxelWorld,
    mobs: MobManager,
    playerPos: THREE.Vector3,
    particles: ParticlePool,
    drops: ItemDropManager,
    onMobHit: (mob: MobEntity, killed: boolean) => void,
    onPlayerHit: (dmg: number, dirX: number, dirZ: number) => void,
    onArrowImpact?: () => void
  ) {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const p = this.items[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        this.items.splice(i, 1);
        continue;
      }

      if (p.stuck) continue;

      if (p.kind === 'arrow') {
        p.vel.y -= 13.5 * dt;
      } else {
        p.mesh.rotation.z += dt * 7;
      }

      const travel = p.vel.length() * dt;
      const steps = Math.max(2, Math.min(20, Math.ceil(travel / 0.12)));
      const subDt = dt / steps;
      let removed = false;

      for (let s = 0; s < steps; s++) {
        p.pos.addScaledVector(p.vel, subDt);

        // Sub-voxel solid block collision (respects slabs, beds, closed doors)
        if (isPointInsideSolidBlock(world, p.pos.x, p.pos.y, p.pos.z)) {
          if (p.kind === 'arrow') {
            p.stuck = true;
            p.life = Math.min(p.life, 2.2);
            onArrowImpact?.();
            particles.burst(p.pos.x, p.pos.y, p.pos.z, '#e2e8f0', 4, 2.0);
          } else {
            particles.burst(p.pos.x, p.pos.y, p.pos.z, '#f43f5e', 8, 2.8);
            this.scene.remove(p.mesh);
            this.items.splice(i, 1);
            removed = true;
          }
          break;
        }

        if (p.kind === 'arrow') {
          let hitTarget: MobEntity | null = null;
          for (const m of mobs.mobs) {
            if (m.tamed || m.kind === 'villager') continue;
            const spec = MOB_SPECS[m.kind];
            const scale = m.isBaby ? 0.62 : 1.0;
            const cy = m.pos.y + spec.hitCenterY * scale;
            const dx = p.pos.x - m.pos.x;
            const dy = p.pos.y - cy;
            const dz = p.pos.z - m.pos.z;
            const r = spec.hitRadius * scale + 0.16;
            if (dx * dx + dy * dy + dz * dz <= r * r) {
              hitTarget = m;
              break;
            }
          }
          if (hitTarget) {
            _scale.set(p.vel.x, 0, p.vel.z);
            if (_scale.lengthSq() > 0.0001) _scale.normalize();
            const killed = mobs.damageMob(hitTarget, p.damage, _scale, particles, drops);
            onMobHit(hitTarget, killed);
            this.scene.remove(p.mesh);
            this.items.splice(i, 1);
            removed = true;
            break;
          }
        } else {
          // shadow_bolt hits player
          const dx = p.pos.x - playerPos.x;
          const dy = p.pos.y - (playerPos.y + 0.95);
          const dz = p.pos.z - playerPos.z;
          if (dx * dx + dz * dz <= 0.55 * 0.55 && Math.abs(dy) <= 0.9) {
            const len = Math.max(0.01, Math.hypot(p.vel.x, p.vel.z));
            particles.burst(p.pos.x, p.pos.y, p.pos.z, '#f43f5e', 10, 3.2);
            onPlayerHit(p.damage, p.vel.x / len, p.vel.z / len);
            this.scene.remove(p.mesh);
            this.items.splice(i, 1);
            removed = true;
            break;
          }
        }
      }

      if (!removed) {
        p.mesh.position.copy(p.pos);
        if (!p.stuck && p.kind === 'arrow') {
          _pos.copy(p.pos).add(p.vel);
          p.mesh.lookAt(_pos);
        }
      }
    }
  }

  clear() {
    for (const p of this.items) {
      this.scene.remove(p.mesh);
    }
    this.items = [];
  }

  dispose() {
    this.clear();
    this.shaftGeo.dispose();
    this.tipGeo.dispose();
    this.fletchGeo.dispose();
    this.boltGeo.dispose();
    this.arrowWoodMat.dispose();
    this.arrowTipMat.dispose();
    this.arrowFletchMat.dispose();
    this.boltMat.dispose();
  }
}
