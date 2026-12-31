import * as THREE from 'three';
import { ATLAS_COLS, ATLAS_ROWS, BLOCKS, BlockDef, BlockId, TILE } from './blocks';
import { SeededNoise, hashString } from './noise';

export const CHUNK_SIZE = 16;
export const CHUNK_HEIGHT = 128;
export const WATER_LEVEL = 28;
export const ABYSS_CENTER = { x: 1200, y: 74, z: 1200 };

export type BiomeType = 'meadow' | 'forest' | 'shore' | 'peaks' | 'desert' | 'cherry' | 'volcanic';

export interface VoxelHit {
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
  blockId: BlockId;
  distance: number;
}

interface MeshBuffers {
  positions: number[];
  normals: number[];
  uvs: number[];
  colors: number[];
  indices: number[];
}

function createBuffers(): MeshBuffers {
  return { positions: [], normals: [], uvs: [], colors: [], indices: [] };
}

function buildBufferGeometry(buf: MeshBuffers): THREE.BufferGeometry | null {
  if (buf.positions.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(buf.positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(buf.normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(buf.uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(buf.colors, 3));
  geo.setIndex(buf.indices);
  geo.computeBoundingSphere();
  return geo;
}

export interface ChunkMeshes {
  group: THREE.Group;
  opaque?: THREE.Mesh;
  water?: THREE.Mesh;
  glass?: THREE.Mesh;
  emissive?: THREE.Mesh;
}

export interface WorldMaterials {
  opaque: THREE.MeshStandardMaterial;
  water: THREE.MeshStandardMaterial;
  glass: THREE.MeshStandardMaterial;
  emissive: THREE.MeshStandardMaterial;
}

export class Chunk {
  readonly cx: number;
  readonly cz: number;
  readonly data: Uint8Array;
  dirty = true;
  meshes: ChunkMeshes | null = null;

  constructor(cx: number, cz: number) {
    this.cx = cx;
    this.cz = cz;
    this.data = new Uint8Array(CHUNK_SIZE * CHUNK_HEIGHT * CHUNK_SIZE);
  }

  private idx(lx: number, y: number, lz: number): number {
    return (y * CHUNK_SIZE + lz) * CHUNK_SIZE + lx;
  }

  getLocal(lx: number, y: number, lz: number): BlockId {
    if (y < 0 || y >= CHUNK_HEIGHT) return BlockId.Air;
    return this.data[this.idx(lx, y, lz)] as BlockId;
  }

  setLocal(lx: number, y: number, lz: number, id: BlockId) {
    if (y < 0 || y >= CHUNK_HEIGHT) return;
    this.data[this.idx(lx, y, lz)] = id;
    this.dirty = true;
  }
}

export function chunkKey(cx: number, cz: number): string {
  return `${cx},${cz}`;
}

const AO_CURVE = [0.48, 0.68, 0.84, 1.0];

// 6 cube faces with outward normal, 4 vertices in CCW order, and UV basis axes
const FACES = [
  {
    // +Y Top
    dir: [0, 1, 0],
    shade: 1.0,
    corners: [
      [0, 1, 1],
      [1, 1, 1],
      [1, 1, 0],
      [0, 1, 0],
    ],
    uAxis: [1, 0, 0],
    vAxis: [0, 0, -1],
    tileRole: 'top' as const,
  },
  {
    // -Y Bottom
    dir: [0, -1, 0],
    shade: 0.62,
    corners: [
      [0, 0, 0],
      [1, 0, 0],
      [1, 0, 1],
      [0, 0, 1],
    ],
    uAxis: [1, 0, 0],
    vAxis: [0, 0, 1],
    tileRole: 'bottom' as const,
  },
  {
    // +X East
    dir: [1, 0, 0],
    shade: 0.8,
    corners: [
      [1, 0, 1],
      [1, 0, 0],
      [1, 1, 0],
      [1, 1, 1],
    ],
    uAxis: [0, 0, -1],
    vAxis: [0, 1, 0],
    tileRole: 'side' as const,
  },
  {
    // -X West
    dir: [-1, 0, 0],
    shade: 0.8,
    corners: [
      [0, 0, 0],
      [0, 0, 1],
      [0, 1, 1],
      [0, 1, 0],
    ],
    uAxis: [0, 0, 1],
    vAxis: [0, 1, 0],
    tileRole: 'side' as const,
  },
  {
    // +Z South
    dir: [0, 0, 1],
    shade: 0.88,
    corners: [
      [0, 0, 1],
      [1, 0, 1],
      [1, 1, 1],
      [0, 1, 1],
    ],
    uAxis: [1, 0, 0],
    vAxis: [0, 1, 0],
    tileRole: 'side' as const,
  },
  {
    // -Z North
    dir: [0, 0, -1],
    shade: 0.88,
    corners: [
      [1, 0, 0],
      [0, 0, 0],
      [0, 1, 0],
      [1, 1, 0],
    ],
    uAxis: [-1, 0, 0],
    vAxis: [0, 1, 0],
    tileRole: 'side' as const,
  },
];

export class VoxelWorld {
  seedStr: string;
  seedNum: number;
  private noise: SeededNoise;
  private chunks = new Map<string, Chunk>();
  private edits = new Map<string, BlockId>(); // "x,y,z" -> BlockId
  private blockFacing = new Map<string, number>(); // "x,y,z" -> 0:+Z, 1:-X, 2:-Z, 3:+X
  private chunkGroup = new THREE.Group();
  private materials: WorldMaterials;
  private fluidQueue: { x: number; y: number; z: number; dist: number }[] = [];
  private fluidQueuedKeys = new Set<string>();
  // Runtime flow level per fluid cell: 0 = source, 1..3 = flowing. Cells
  // without an entry are world-generated (ocean/lake) and count as stable
  // sources so terrain water is never eroded.
  private fluidLevels = new Map<string, number>();
  // Cells that are true sources (player/game placed). Falling water keeps the
  // level of its source, so the level alone cannot identify a source.
  private fluidSources = new Set<string>();
  private fluidDrainQueue: string[] = [];
  private fluidDrainQueued = new Set<string>();
  private cropTimers = new Map<string, number>();
  readonly lootChestCoords = new Set<string>();

  constructor(seedStr: string, materials: WorldMaterials, scene: THREE.Scene) {
    this.seedStr = seedStr;
    this.seedNum = hashString(seedStr);
    this.noise = new SeededNoise(this.seedNum);
    this.materials = materials;
    scene.add(this.chunkGroup);
  }

  getSeed(): string {
    return this.seedStr;
  }

  getFacing(wx: number, wy: number, wz: number): number {
    return this.blockFacing.get(`${Math.floor(wx)},${Math.floor(wy)},${Math.floor(wz)}`) ?? 0;
  }

  setFacing(wx: number, wy: number, wz: number, dir: number) {
    const x = Math.floor(wx);
    const y = Math.floor(wy);
    const z = Math.floor(wz);
    const clean = ((dir % 4) + 4) % 4;
    this.blockFacing.set(`${x},${y},${z}`, clean);
    this.markDirty(Math.floor(x / CHUNK_SIZE), Math.floor(z / CHUNK_SIZE));
  }

  exportEdits(): Record<string, number> {
    const out: Record<string, number> = {};
    this.edits.forEach((v, k) => {
      out[k] = v;
    });
    return out;
  }

  importEdits(saved: Record<string, number>) {
    this.edits.clear();
    this.cropTimers.clear();
    this.fluidLevels.clear();
    this.fluidSources.clear();
    this.fluidQueue.length = 0;
    this.fluidQueuedKeys.clear();
    this.fluidDrainQueue.length = 0;
    this.fluidDrainQueued.clear();
    for (const [k, v] of Object.entries(saved)) {
      const id = v as BlockId;
      this.edits.set(k, id);
      if (id === BlockId.WheatStage1) {
        this.cropTimers.set(k, 12 + Math.random() * 10);
      }
    }
  }

  exportFluids(): { sources: string[]; levels: Record<string, number> } {
    const levels: Record<string, number> = {};
    this.fluidLevels.forEach((v, k) => {
      levels[k] = v;
    });
    return { sources: Array.from(this.fluidSources), levels };
  }

  importFluids(saved: { sources?: unknown; levels?: unknown } | null | undefined) {
    this.fluidLevels.clear();
    this.fluidSources.clear();
    this.fluidQueue.length = 0;
    this.fluidQueuedKeys.clear();
    this.fluidDrainQueue.length = 0;
    this.fluidDrainQueued.clear();
    if (!saved) return;
    if (Array.isArray(saved.sources)) {
      for (const k of saved.sources) {
        if (typeof k === 'string') this.fluidSources.add(k);
      }
    }
    if (saved.levels && typeof saved.levels === 'object') {
      for (const [k, v] of Object.entries(saved.levels as Record<string, unknown>)) {
        if (typeof v === 'number' && Number.isFinite(v)) this.fluidLevels.set(k, v);
      }
    }
  }

  exportFacing(): Record<string, number> {
    const out: Record<string, number> = {};
    this.blockFacing.forEach((v, k) => {
      out[k] = v;
    });
    return out;
  }

  importFacing(saved: Record<string, number>) {
    this.blockFacing.clear();
    for (const [k, v] of Object.entries(saved)) {
      if (typeof v === 'number' && Number.isFinite(v)) {
        this.blockFacing.set(k, ((Math.floor(v) % 4) + 4) % 4);
      }
    }
  }

  private getClimate(wx: number, wz: number): { temp: number; cherry: number } {
    // Keep immediate spawn valley green & temperate
    const distFromSpawn = Math.hypot(wx - 8, wz - 8);
    const spawnBlend = Math.max(0, Math.min(1, (distFromSpawn - 32) / 36));
    const temp = this.noise.noise2D(wx * 0.0042 + 910, wz * 0.0042 - 910) * spawnBlend;
    const cherry = this.noise.noise2D(wx * 0.0055 - 620, wz * 0.0055 + 620) * spawnBlend;
    return { temp, cherry };
  }

  private getHeightAndBiome(wx: number, wz: number): { height: number; isBeach: boolean; isPeak: boolean } {
    const continental = this.noise.fbm2D(wx * 0.0052, wz * 0.0052, 4, 2.0, 0.54);
    const detail = this.noise.fbm2D(wx * 0.02 + 100, wz * 0.02 - 50, 3, 2.0, 0.5);
    const ridge = Math.abs(this.noise.noise2D(wx * 0.011 - 200, wz * 0.011 + 200));

    let h = 32 + continental * 24 + detail * 8;
    if (continental > 0.12) {
      h += (continental - 0.12) * 52 + ridge * 20;
    }

    const height = Math.max(8, Math.min(CHUNK_HEIGHT - 18, Math.round(h)));
    const isBeach = height <= WATER_LEVEL + 2;
    const isPeak = height >= 60;
    return { height, isBeach, isPeak };
  }

  getBiomeAt(wx: number, wz: number): BiomeType {
    const x = Math.floor(wx);
    const z = Math.floor(wz);
    const { height, isBeach, isPeak } = this.getHeightAndBiome(x, z);
    const { temp, cherry } = this.getClimate(x, z);

    if (temp < -0.34 && height >= WATER_LEVEL + 1) return 'volcanic';
    if (isPeak || height >= 52) return 'peaks';
    if (isBeach) return 'shore';
    if (temp > 0.3) return 'desert';
    if (cherry > 0.24) return 'cherry';
    const forestNoise = this.noise.noise2D(x * 0.016 + 400, z * 0.016 - 400);
    return forestNoise >= -0.05 ? 'forest' : 'meadow';
  }

  getDebugClimateAndTerrain(wx: number, wz: number): {
    biome: BiomeType;
    temperature: number;
    cherry: number;
    terrainHeight: number;
    loadedChunks: number;
    chunkX: number;
    chunkZ: number;
  } {
    const x = Math.floor(wx);
    const z = Math.floor(wz);
    const { height } = this.getHeightAndBiome(x, z);
    const { temp, cherry } = this.getClimate(x, z);
    return {
      biome: this.getBiomeAt(x, z),
      temperature: Number(temp.toFixed(2)),
      cherry: Number(cherry.toFixed(2)),
      terrainHeight: height,
      loadedChunks: this.chunks.size,
      chunkX: Math.floor(x / CHUNK_SIZE),
      chunkZ: Math.floor(z / CHUNK_SIZE),
    };
  }

  getColumnTopSolidY(wx: number, wz: number): number {
    const x = Math.floor(wx);
    const z = Math.floor(wz);
    const cx = Math.floor(x / CHUNK_SIZE);
    const cz = Math.floor(z / CHUNK_SIZE);
    if (!this.chunks.has(chunkKey(cx, cz))) {
      return this.getHeightAndBiome(x, z).height + 1;
    }
    for (let y = CHUNK_HEIGHT - 1; y >= 1; y--) {
      const b = this.getBlock(x, y, z);
      if (BLOCKS[b].solid || b === BlockId.Water || b === BlockId.Lava) {
        return y + 1;
      }
    }
    return 1;
  }

  getMinimapSample(wx: number, wz: number): string {
    const x = Math.floor(wx);
    const z = Math.floor(wz);
    const cx = Math.floor(x / CHUNK_SIZE);
    const cz = Math.floor(z / CHUNK_SIZE);
    const chunk = this.chunks.get(chunkKey(cx, cz));
    if (chunk) {
      const lx = ((x % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
      const lz = ((z % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
      for (let y = CHUNK_HEIGHT - 1; y >= 1; y--) {
        const b = chunk.getLocal(lx, y, lz);
        if (b !== BlockId.Air) {
          if (b === BlockId.Water) return '#2563eb';
          if (b === BlockId.Lava) return '#ea580c';
          if (b === BlockId.CherryLeaves) return '#f472b6';
          if (b === BlockId.Snow) return '#e2e8f0';
          if (b === BlockId.Ice) return '#7dd3fc';
          if (b === BlockId.Sand || b === BlockId.Sandstone) return '#dfc888';
          if (b === BlockId.Basalt || b === BlockId.Obsidian) return '#374151';
          if (b === BlockId.Marble) return '#cbd5e1';
          if (b === BlockId.OakLeaves || b === BlockId.SpruceLeaves || b === BlockId.BirchLeaves) return '#2f6f31';
          if (b === BlockId.Grass) return '#4d8e39';
          return BLOCKS[b]?.particleColor || '#64748b';
        }
      }
    }
    const biome = this.getBiomeAt(x, z);
    const { height } = this.getHeightAndBiome(x, z);
    if (height < WATER_LEVEL) return '#2563eb';
    if (biome === 'desert' || biome === 'shore') return '#dfc888';
    if (biome === 'peaks') return '#e2e8f0';
    if (biome === 'volcanic') return '#374151';
    if (biome === 'cherry') return '#f472b6';
    if (biome === 'forest') return '#346e36';
    return '#4d8e39';
  }

  private hasTreeAt(
    wx: number,
    wz: number
  ): { has: boolean; kind: 'oak' | 'birch' | 'spruce' | 'giantOak' | 'cherry' | 'cactus'; height: number } {
    const hVal = this.noise.hash2D(wx, wz);
    if (hVal < 0.985) return { has: false, kind: 'oak', height: 0 };

    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        if (dx === 0 && dz === 0) continue;
        if (this.noise.hash2D(wx + dx, wz + dz) > hVal) {
          return { has: false, kind: 'oak', height: 0 };
        }
      }
    }

    const { height, isBeach, isPeak } = this.getHeightAndBiome(wx, wz);
    const biome = this.getBiomeAt(wx, wz);

    if (biome === 'desert') {
      if (height > WATER_LEVEL + 1 && height < 52 && hVal > 0.989) {
        return { has: true, kind: 'cactus', height: 2 + Math.floor(this.noise.hash2D(wx + 11, wz - 17) * 2) };
      }
      return { has: false, kind: 'oak', height: 0 };
    }
    if (biome === 'volcanic' || isBeach || isPeak || height <= WATER_LEVEL + 2 || height >= 56) {
      return { has: false, kind: 'oak', height: 0 };
    }
    if (biome === 'cherry') {
      const treeH = 5 + Math.floor(this.noise.hash2D(wx + 41, wz - 19) * 3);
      return { has: true, kind: 'cherry', height: treeH };
    }

    const forestNoise = this.noise.noise2D(wx * 0.016 + 400, wz * 0.016 - 400);
    if (forestNoise < -0.25) return { has: false, kind: 'oak', height: 0 };

    if (height >= 40 || (height >= 34 && forestNoise > 0.24)) {
      const treeH = 8 + Math.floor(this.noise.hash2D(wx + 77, wz - 33) * 5);
      return { has: true, kind: 'spruce', height: treeH };
    }

    if (forestNoise > 0.28 && hVal > 0.996) {
      const treeH = 7 + Math.floor(this.noise.hash2D(wx - 19, wz + 53) * 3);
      return { has: true, kind: 'giantOak', height: treeH };
    }

    const birch = this.noise.noise2D(wx * 0.016 - 700, wz * 0.016 + 700) > 0.12;
    const treeH = 4 + Math.floor(this.noise.hash2D(wx + 77, wz - 33) * 3);
    return { has: true, kind: birch ? 'birch' : 'oak', height: treeH };
  }

  private hasRuinAt(wx: number, wz: number): 'none' | 'shrine' | 'tower' | 'temple' {
    const cellX = Math.floor(wx / 46);
    const cellZ = Math.floor(wz / 46);
    const rx = cellX * 46 + 10 + Math.floor(this.noise.hash2D(cellX * 13, cellZ * 29) * 26);
    const rz = cellZ * 46 + 10 + Math.floor(this.noise.hash2D(cellX * 37 + 5, cellZ * 17 - 9) * 26);
    if (wx !== rx || wz !== rz) return 'none';
    if (Math.abs(wx - 8) < 18 && Math.abs(wz - 8) < 18) return 'none';
    const { height, isBeach, isPeak } = this.getHeightAndBiome(wx, wz);
    if (isBeach || isPeak || height <= WATER_LEVEL + 2 || height >= 52) return 'none';
    for (const [ox, oz] of [
      [-2, -2],
      [2, -2],
      [-2, 2],
      [2, 2],
    ]) {
      const ch = this.getHeightAndBiome(wx + ox, wz + oz).height;
      if (Math.abs(ch - height) > 2) return 'none';
    }
    const biome = this.getBiomeAt(wx, wz);
    if (biome === 'desert') return 'temple';
    if (biome === 'volcanic') return 'none';
    const roll = this.noise.hash2D(cellX + 91, cellZ - 47);
    if (roll > 0.72) return 'tower';
    if (roll > 0.35) return 'shrine';
    return 'none';
  }

  private hasDungeonAt(wx: number, wz: number): { has: boolean; floorY: number } {
    const cellX = Math.floor(wx / 56);
    const cellZ = Math.floor(wz / 56);
    const dx = cellX * 56 + 14 + Math.floor(this.noise.hash2D(cellX * 19 + 3, cellZ * 41) * 28);
    const dz = cellZ * 56 + 14 + Math.floor(this.noise.hash2D(cellX * 53, cellZ * 23 - 7) * 28);
    if (wx !== dx || wz !== dz) return { has: false, floorY: 0 };
    if (this.noise.hash2D(cellX - 31, cellZ + 17) < 0.42) return { has: false, floorY: 0 };
    const floorY = 13 + Math.floor(this.noise.hash2D(cellX + 7, cellZ - 11) * 9);
    const { height } = this.getHeightAndBiome(wx, wz);
    if (height < floorY + 9) return { has: false, floorY: 0 };
    return { has: true, floorY };
  }

  private hasGeodeAt(wx: number, wz: number): { has: boolean; centerY: number } {
    const cellX = Math.floor(wx / 64);
    const cellZ = Math.floor(wz / 64);
    const gx = cellX * 64 + 16 + Math.floor(this.noise.hash2D(cellX * 23 + 11, cellZ * 47) * 32);
    const gz = cellZ * 64 + 16 + Math.floor(this.noise.hash2D(cellX * 61, cellZ * 31 - 5) * 32);
    if (wx !== gx || wz !== gz) return { has: false, centerY: 0 };
    if (Math.hypot(gx - 8, gz - 8) < 28) return { has: false, centerY: 0 };
    if (this.noise.hash2D(cellX + 43, cellZ - 29) < 0.48) return { has: false, centerY: 0 };
    const { height } = this.getHeightAndBiome(gx, gz);
    if (height < 26) return { has: false, centerY: 0 };
    const centerY = 12 + Math.floor(this.noise.hash2D(cellX - 13, cellZ + 19) * 7);
    return { has: true, centerY };
  }

  private hasVillageAt(wx: number, wz: number): { has: boolean; groundY: number; desert: boolean } {
    const cellX = Math.floor(wx / 96);
    const cellZ = Math.floor(wz / 96);
    const vx = cellX * 96 + 24 + Math.floor(this.noise.hash2D(cellX * 29 + 7, cellZ * 43) * 44);
    const vz = cellZ * 96 + 24 + Math.floor(this.noise.hash2D(cellX * 59, cellZ * 19 + 11) * 44);
    if (wx !== vx || wz !== vz) return { has: false, groundY: 0, desert: false };
    if (Math.hypot(vx - 8, vz - 8) < 34) return { has: false, groundY: 0, desert: false };
    if (Math.hypot(vx - ABYSS_CENTER.x, vz - ABYSS_CENTER.z) < 80) return { has: false, groundY: 0, desert: false };
    if (this.noise.hash2D(cellX + 101, cellZ - 73) < 0.38) return { has: false, groundY: 0, desert: false };

    const { height, isBeach, isPeak } = this.getHeightAndBiome(vx, vz);
    if (isBeach || isPeak || height < WATER_LEVEL + 3 || height > 46) return { has: false, groundY: 0, desert: false };
    const biome = this.getBiomeAt(vx, vz);
    if (biome === 'volcanic') return { has: false, groundY: 0, desert: false };

    for (const [ox, oz] of [
      [-6, -5],
      [6, -5],
      [-6, 6],
      [6, 6],
    ] as const) {
      const h2 = this.getHeightAndBiome(vx + ox, vz + oz).height;
      if (Math.abs(h2 - height) > 3) return { has: false, groundY: 0, desert: false };
    }
    return { has: true, groundY: height, desert: biome === 'desert' };
  }

  getVillageCentersNear(px: number, pz: number, radius: number): { x: number; y: number; z: number }[] {
    const out: { x: number; y: number; z: number }[] = [];
    const minCx = Math.floor((px - radius) / 96);
    const maxCx = Math.floor((px + radius) / 96);
    const minCz = Math.floor((pz - radius) / 96);
    const maxCz = Math.floor((pz + radius) / 96);
    for (let cellZ = minCz; cellZ <= maxCz; cellZ++) {
      for (let cellX = minCx; cellX <= maxCx; cellX++) {
        const vx = cellX * 96 + 24 + Math.floor(this.noise.hash2D(cellX * 29 + 7, cellZ * 43) * 44);
        const vz = cellZ * 96 + 24 + Math.floor(this.noise.hash2D(cellX * 59, cellZ * 19 + 11) * 44);
        if (Math.hypot(vx - px, vz - pz) > radius) continue;
        const v = this.hasVillageAt(vx, vz);
        if (v.has) {
          out.push({ x: vx + 0.5, y: v.groundY + 1, z: vz + 2.5 });
        }
      }
    }
    return out;
  }

  private generateChunk(cx: number, cz: number): Chunk {
    const chunk = new Chunk(cx, cz);
    const baseX = cx * CHUNK_SIZE;
    const baseZ = cz * CHUNK_SIZE;

    // Dedicated high-altitude Crystal Abyss Boss Sanctuary near ABYSS_CENTER
    if (Math.abs(baseX + 8 - ABYSS_CENTER.x) <= 32 && Math.abs(baseZ + 8 - ABYSS_CENTER.z) <= 32) {
      for (let lz = 0; lz < CHUNK_SIZE; lz++) {
        for (let lx = 0; lx < CHUNK_SIZE; lx++) {
          const wx = baseX + lx;
          const wz = baseZ + lz;
          const dx = wx - ABYSS_CENTER.x;
          const dz = wz - ABYSS_CENTER.z;
          const dist = Math.hypot(dx, dz);
          chunk.setLocal(lx, 0, lz, BlockId.Bedrock);
          if (dist <= 20) {
            const floorDepth = dist < 13 ? 4 : dist < 17 ? 3 : 2;
            for (let y = 74 - floorDepth; y <= 73; y++) {
              const isRim = dist >= 18.2 && y === 73;
              const isCheck = (Math.abs(dx) + Math.abs(dz)) % 4 === 0 && y === 73;
              chunk.setLocal(
                lx,
                y,
                lz,
                isRim ? BlockId.Obsidian : isCheck ? BlockId.Marble : y === 73 ? BlockId.Basalt : BlockId.Obsidian
              );
            }
          }
        }
      }
      const setAbyss = (wx: number, wy: number, wz: number, id: BlockId) => {
        const lx = wx - baseX;
        const lz = wz - baseZ;
        if (lx >= 0 && lx < CHUNK_SIZE && lz >= 0 && lz < CHUNK_SIZE && wy >= 1 && wy < CHUNK_HEIGHT) {
          chunk.setLocal(lx, wy, lz, id);
        }
      };
      for (const [ox, oz] of [
        [-11, -11],
        [11, -11],
        [-11, 11],
        [11, 11],
      ] as const) {
        for (let py = 74; py <= 80; py++) {
          setAbyss(ABYSS_CENTER.x + ox, py, ABYSS_CENTER.z + oz, py % 2 === 0 ? BlockId.Obsidian : BlockId.Marble);
        }
        setAbyss(ABYSS_CENTER.x + ox, 81, ABYSS_CENTER.z + oz, BlockId.Crystal);
        setAbyss(ABYSS_CENTER.x + ox, 82, ABYSS_CENTER.z + oz, BlockId.Sunstone);
      }
      // Return portal frame at z = ABYSS_CENTER.z + 12
      const pz = ABYSS_CENTER.z + 12;
      for (let px = ABYSS_CENTER.x - 1; px <= ABYSS_CENTER.x + 2; px++) {
        setAbyss(px, 74, pz, BlockId.Obsidian);
        setAbyss(px, 78, pz, BlockId.Obsidian);
      }
      for (let py = 75; py <= 77; py++) {
        setAbyss(ABYSS_CENTER.x - 1, py, pz, BlockId.Obsidian);
        setAbyss(ABYSS_CENTER.x + 2, py, pz, BlockId.Obsidian);
        setAbyss(ABYSS_CENTER.x, py, pz, BlockId.PortalBlock);
        setAbyss(ABYSS_CENTER.x + 1, py, pz, BlockId.PortalBlock);
      }
      // Apply player edits in Abyss chunk
      for (let lz = 0; lz < CHUNK_SIZE; lz++) {
        for (let lx = 0; lx < CHUNK_SIZE; lx++) {
          const wx = baseX + lx;
          const wz = baseZ + lz;
          for (let y = 0; y < CHUNK_HEIGHT; y++) {
            const edited = this.edits.get(`${wx},${y},${wz}`);
            if (edited !== undefined) chunk.setLocal(lx, y, lz, edited);
          }
        }
      }
      chunk.dirty = true;
      return chunk;
    }

    for (let lz = 0; lz < CHUNK_SIZE; lz++) {
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        const wx = baseX + lx;
        const wz = baseZ + lz;
        const { height, isBeach, isPeak } = this.getHeightAndBiome(wx, wz);
        const biome = this.getBiomeAt(wx, wz);

        const basaltCap = 12 + Math.round(this.noise.noise2D(wx * 0.05 + 12, wz * 0.05 - 19) * 4);
        const obsidianCap = 3 + Math.round(this.noise.noise2D(wx * 0.09 + 7, wz * 0.09 + 11) + 0.5);
        const clayPatch = this.noise.noise2D(wx * 0.09 - 41, wz * 0.09 + 63) > 0.25;
        const glacierPatch = this.noise.noise2D(wx * 0.07 + 21, wz * 0.07 - 31) > 0.1;
        const lavaCrater = biome === 'volcanic' && this.noise.noise2D(wx * 0.08 + 150, wz * 0.08 - 150) > 0.42;

        for (let y = 0; y < CHUNK_HEIGHT; y++) {
          let block = BlockId.Air;

          if (y === 0) {
            block = BlockId.Bedrock;
          } else if (y <= height) {
            const depth = height - y;
            let isCave = false;
            if (y > 4 && y < height - 3) {
              const caveA = this.noise.noise3D(wx * 0.048, y * 0.068, wz * 0.048);
              const caveB = this.noise.noise3D(wx * 0.048 + 50, y * 0.068 + 50, wz * 0.048 + 50);
              if (Math.abs(caveA) < 0.086 && Math.abs(caveB) < 0.095) {
                isCave = true;
              }
            }

            if (isCave) {
              // Deep subterranean lava lakes
              if (y <= 6) {
                block = BlockId.Lava;
              }
            } else {
              if (depth === 0) {
                if (lavaCrater && height > WATER_LEVEL + 2) block = BlockId.Lava;
                else if (biome === 'volcanic') block = this.noise.hash2D(wx, wz) > 0.72 ? BlockId.Obsidian : BlockId.Basalt;
                else if (biome === 'desert') block = BlockId.Sand;
                else if (height <= WATER_LEVEL && clayPatch) block = BlockId.Clay;
                else if (y <= WATER_LEVEL + 2) block = BlockId.Sand;
                else if (height >= 70 && glacierPatch) block = BlockId.Ice;
                else if (isPeak) block = BlockId.Snow;
                else if (height >= 50) block = BlockId.Stone;
                else block = BlockId.Grass;
              } else if (depth <= 3) {
                if (lavaCrater && depth === 1 && height > WATER_LEVEL + 2) block = BlockId.Lava;
                else if (biome === 'volcanic') block = BlockId.Basalt;
                else if (biome === 'desert') block = depth >= 2 ? BlockId.Sandstone : BlockId.Sand;
                else if (height <= WATER_LEVEL && depth === 1 && clayPatch) block = BlockId.Clay;
                else if (isBeach) block = y <= height - 2 ? BlockId.Sandstone : BlockId.Sand;
                else if (height >= 68 && glacierPatch && depth === 1) block = BlockId.Ice;
                else if (isPeak || height >= 50) block = BlockId.Stone;
                else block = BlockId.Dirt;
              } else if (y <= obsidianCap) {
                block = BlockId.Obsidian;
                const oreN = this.noise.noise3D(wx * 0.2, y * 0.2, wz * 0.2);
                if (oreN > 0.38) block = BlockId.Crystal;
                else if (oreN < -0.4) block = BlockId.DiamondOre;
              } else if (y <= basaltCap) {
                block = BlockId.Basalt;
                const oreN = this.noise.noise3D(wx * 0.18, y * 0.18, wz * 0.18);
                if (oreN > 0.42) block = BlockId.Crystal;
                else if (oreN > 0.34) block = BlockId.DiamondOre;
                else if (oreN < -0.35) block = BlockId.GoldOre;
              } else {
                block = BlockId.Stone;
                const oreN = this.noise.noise3D(wx * 0.18, y * 0.18, wz * 0.18);
                const marbleN = this.noise.noise3D(wx * 0.08 + 90, y * 0.12, wz * 0.08 - 90);
                if (y >= 40 && marbleN > 0.34) block = BlockId.Marble;
                else if (y <= 22 && oreN > 0.44) block = BlockId.Crystal;
                else if (y <= 20 && oreN > 0.36) block = BlockId.DiamondOre;
                else if (y <= 32 && oreN > 0.32) block = BlockId.GoldOre;
                else if (y <= 50 && oreN < -0.3) block = BlockId.IronOre;
                else if (y <= 60 && oreN < -0.22 && oreN >= -0.3) block = BlockId.CopperOre;
                else if (y <= 76 && oreN > 0.29) block = BlockId.CoalOre;
              }
            }
          } else if (y <= WATER_LEVEL) {
            block = BlockId.Water;
          }

          if (block !== BlockId.Air) {
            chunk.data[(y * CHUNK_SIZE + lz) * CHUNK_SIZE + lx] = block;
          }
        }
      }
    }

    const setInChunk = (wx: number, wy: number, wz: number, id: BlockId) => {
      const lx = wx - baseX;
      const lz = wz - baseZ;
      if (lx >= 0 && lx < CHUNK_SIZE && lz >= 0 && lz < CHUNK_SIZE && wy >= 1 && wy < CHUNK_HEIGHT) {
        chunk.setLocal(lx, wy, lz, id);
      }
    };

    // Generate subterranean Crystal Geodes (Obsidian shell, Crystal lining, Sunstone heart)
    for (let gz = baseZ - 4; gz < baseZ + CHUNK_SIZE + 4; gz++) {
      for (let gx = baseX - 4; gx < baseX + CHUNK_SIZE + 4; gx++) {
        const geode = this.hasGeodeAt(gx, gz);
        if (!geode.has) continue;
        const gy = geode.centerY;
        for (let dy = -4; dy <= 4; dy++) {
          for (let dz = -4; dz <= 4; dz++) {
            for (let dx = -4; dx <= 4; dx++) {
              const dist = Math.hypot(dx, dy, dz);
              if (dist > 3.7) continue;
              if (dx === 0 && dy === 0 && dz === 0) {
                setInChunk(gx, gy, gz, BlockId.Sunstone);
              } else if (dist < 2.0) {
                setInChunk(gx + dx, gy + dy, gz + dz, BlockId.Air);
              } else if (dist < 2.85) {
                const h = this.noise.hash2D(gx + dx * 7, gz + dz * 13 + dy * 5);
                setInChunk(
                  gx + dx,
                  gy + dy,
                  gz + dz,
                  h > 0.88 ? BlockId.DiamondOre : BlockId.Crystal
                );
              } else {
                const h = this.noise.hash2D(gx + dx * 3, gz + dz * 11 - dy * 7);
                setInChunk(
                  gx + dx,
                  gy + dy,
                  gz + dz,
                  h > 0.45 ? BlockId.Obsidian : BlockId.Basalt
                );
              }
            }
          }
        }
      }
    }

    // Generate subterranean Mossy Dungeons with treasure chests
    for (let dz = baseZ - 4; dz < baseZ + CHUNK_SIZE + 4; dz++) {
      for (let dx = baseX - 4; dx < baseX + CHUNK_SIZE + 4; dx++) {
        const dung = this.hasDungeonAt(dx, dz);
        if (!dung.has) continue;
        const fy = dung.floorY;
        for (let zOff = -3; zOff <= 3; zOff++) {
          for (let xOff = -3; xOff <= 3; xOff++) {
            const isWall = Math.abs(xOff) === 3 || Math.abs(zOff) === 3;
            setInChunk(dx + xOff, fy, dz + zOff, BlockId.MossyCobble);
            setInChunk(dx + xOff, fy + 4, dz + zOff, BlockId.Stone);
            for (let py = 1; py <= 3; py++) {
              setInChunk(
                dx + xOff,
                fy + py,
                dz + zOff,
                isWall ? (py % 2 === 1 ? BlockId.MossyCobble : BlockId.Cobblestone) : BlockId.Air
              );
            }
          }
        }
        // Entrance doorway openings + torch + loot chest
        setInChunk(dx + 3, fy + 1, dz, BlockId.Air);
        setInChunk(dx + 3, fy + 2, dz, BlockId.Air);
        setInChunk(dx - 2, fy + 2, dz - 2, BlockId.Torch);
        setInChunk(dx + 2, fy + 2, dz + 2, BlockId.Torch);
        setInChunk(dx, fy + 1, dz, BlockId.Chest);
        const lootKey = `${dx},${fy + 1},${dz}`;
        if (!this.edits.has(lootKey)) {
          this.lootChestCoords.add(lootKey);
        }
      }
    }

    // Generate ancient mossy shrines, marble watchtowers, and desert temples
    for (let rz = baseZ - 3; rz < baseZ + CHUNK_SIZE + 3; rz++) {
      for (let rx = baseX - 3; rx < baseX + CHUNK_SIZE + 3; rx++) {
        const ruinType = this.hasRuinAt(rx, rz);
        if (ruinType === 'none') continue;
        const { height: groundY } = this.getHeightAndBiome(rx, rz);

        // 5x5 plinth
        for (let dz = -2; dz <= 2; dz++) {
          for (let dx = -2; dx <= 2; dx++) {
            const floorBlock =
              ruinType === 'tower' ? BlockId.Marble : ruinType === 'temple' ? BlockId.Sandstone : BlockId.MossyCobble;
            setInChunk(rx + dx, groundY, rz + dz, floorBlock);
            setInChunk(rx + dx, groundY - 1, rz + dz, ruinType === 'temple' ? BlockId.Sandstone : BlockId.Cobblestone);
            for (let clearY = 1; clearY <= 4; clearY++) {
              setInChunk(rx + dx, groundY + clearY, rz + dz, BlockId.Air);
            }
          }
        }

        if (ruinType === 'temple') {
          for (const [cxOff, czOff] of [
            [-2, -2],
            [2, -2],
            [-2, 2],
            [2, 2],
          ] as const) {
            for (let py = 1; py <= 4; py++) {
              setInChunk(rx + cxOff, groundY + py, rz + czOff, BlockId.Sandstone);
            }
          }
          for (let dz = -2; dz <= 2; dz++) {
            for (let dx = -2; dx <= 2; dx++) {
              setInChunk(rx + dx, groundY + 4, rz + dz, BlockId.Sandstone);
            }
          }
          setInChunk(rx, groundY + 5, rz, BlockId.GoldOre);
          setInChunk(rx, groundY + 1, rz, BlockId.Chest);
          setInChunk(rx - 1, groundY + 1, rz, BlockId.Torch);
          const templeLootKey = `${rx},${groundY + 1},${rz}`;
          if (!this.edits.has(templeLootKey)) {
            this.lootChestCoords.add(templeLootKey);
          }
        } else if (ruinType === 'tower') {
          for (const [cxOff, czOff] of [
            [-2, -2],
            [2, -2],
            [-2, 2],
            [2, 2],
          ] as const) {
            for (let py = 1; py <= 6; py++) {
              setInChunk(
                rx + cxOff,
                groundY + py,
                rz + czOff,
                py === 1 || py === 6 ? BlockId.MossyCobble : BlockId.Marble
              );
            }
          }
          for (let dz = -2; dz <= 2; dz++) {
            for (let dx = -2; dx <= 2; dx++) {
              if (Math.abs(dx) === 2 || Math.abs(dz) === 2) {
                setInChunk(rx + dx, groundY + 6, rz + dz, BlockId.Marble);
              }
            }
          }
          setInChunk(rx, groundY + 1, rz, BlockId.Marble);
          setInChunk(rx, groundY + 2, rz, BlockId.Lantern);
          setInChunk(rx, groundY + 6, rz, BlockId.Sunstone);
        } else {
          for (const [cxOff, czOff, h] of [
            [-2, -2, 3],
            [2, -2, 4],
            [-2, 2, 2],
            [2, 2, 3],
          ] as const) {
            for (let py = 1; py <= h; py++) {
              setInChunk(
                rx + cxOff,
                groundY + py,
                rz + czOff,
                py % 2 === 1 ? BlockId.MossyCobble : BlockId.Cobblestone
              );
            }
          }
          setInChunk(rx, groundY + 1, rz, BlockId.Cobblestone);
          setInChunk(rx, groundY + 2, rz, BlockId.Lantern);
        }
      }
    }

    // Generate procedural Frontier Villages (2 cottages + market stall & wheat plot)
    for (let vz = baseZ - 11; vz < baseZ + CHUNK_SIZE + 11; vz++) {
      for (let vx = baseX - 11; vx < baseX + CHUNK_SIZE + 11; vx++) {
        const village = this.hasVillageAt(vx, vz);
        if (!village.has) continue;
        const gy = village.groundY;
        const wall = village.desert ? BlockId.Sandstone : BlockId.OakPlanks;
        const trim = village.desert ? BlockId.Marble : BlockId.OakLog;
        const roof = village.desert ? BlockId.StoneSlab : BlockId.Brick;
        const pathBlock = village.desert ? BlockId.Sandstone : BlockId.Cobblestone;

        // Flatten village plaza (-9..9 x -9..9)
        for (let dz = -9; dz <= 9; dz++) {
          for (let dx = -9; dx <= 9; dx++) {
            const isRoad = Math.abs(dx) <= 1 || Math.abs(dz) <= 1;
            setInChunk(vx + dx, gy, vz + dz, isRoad ? pathBlock : village.desert ? BlockId.Sand : BlockId.Grass);
            setInChunk(vx + dx, gy - 1, vz + dz, village.desert ? BlockId.Sandstone : BlockId.Dirt);
            setInChunk(vx + dx, gy - 2, vz + dz, BlockId.Stone);
            for (let cy = 1; cy <= 6; cy++) {
              setInChunk(vx + dx, gy + cy, vz + dz, BlockId.Air);
            }
          }
        }

        // Build two 5x5 cottages at (-6, -5) and (+6, -5)
        for (const [cxOff, hasChest] of [
          [-6, true],
          [6, false],
        ] as const) {
          const ox = vx + cxOff;
          const oz = vz - 5;
          for (let dz = -2; dz <= 2; dz++) {
            for (let dx = -2; dx <= 2; dx++) {
              setInChunk(ox + dx, gy, oz + dz, wall);
              const isEdge = Math.abs(dx) === 2 || Math.abs(dz) === 2;
              const isCorner = Math.abs(dx) === 2 && Math.abs(dz) === 2;
              for (let py = 1; py <= 3; py++) {
                if (isEdge) {
                  const isWin = py === 2 && !isCorner && (Math.abs(dx) === 2 || dz === -2);
                  setInChunk(ox + dx, gy + py, oz + dz, isCorner ? trim : isWin ? BlockId.Glass : wall);
                } else {
                  setInChunk(ox + dx, gy + py, oz + dz, BlockId.Air);
                }
              }
              setInChunk(ox + dx, gy + 4, oz + dz, roof);
            }
          }
          // Doorway + clear porch at plaza level facing south plaza
          setInChunk(ox, gy + 1, oz + 2, BlockId.DoorClosed);
          setInChunk(ox, gy + 2, oz + 2, BlockId.Air);
          setInChunk(ox, gy, oz + 3, pathBlock);
          setInChunk(ox, gy + 1, oz + 3, BlockId.Air);
          setInChunk(ox - 1, gy + 3, oz + 3, BlockId.Lantern);
          setInChunk(ox + 1, gy + 1, oz - 1, BlockId.Bed);
          if (hasChest) {
            setInChunk(ox - 1, gy + 1, oz - 1, BlockId.Chest);
            const lk = `${ox - 1},${gy + 1},${oz - 1}`;
            if (!this.edits.has(lk)) this.lootChestCoords.add(lk);
          } else {
            setInChunk(ox - 1, gy + 1, oz - 1, BlockId.Furnace);
            setInChunk(ox - 1, gy + 1, oz + 1, BlockId.Bookshelf);
          }
        }

        // Village Plaza Hearth Campfire
        setInChunk(vx, gy + 1, vz + 1, BlockId.Campfire);

        // Market Stall awning at (vx, vz + 2)
        for (let dx = -2; dx <= 2; dx++) {
          setInChunk(vx + dx, gy + 3, vz + 3, dx % 2 === 0 ? BlockId.Wool : BlockId.OakPlanks);
        }
        setInChunk(vx - 2, gy + 1, vz + 3, BlockId.OakLog);
        setInChunk(vx - 2, gy + 2, vz + 3, BlockId.OakLog);
        setInChunk(vx + 2, gy + 1, vz + 3, BlockId.OakLog);
        setInChunk(vx + 2, gy + 2, vz + 3, BlockId.OakLog);
        setInChunk(vx, gy + 2, vz + 2, BlockId.Torch);

        // Irrigated Wheat Plot at (vx - 6..vx - 3, vz + 4..vz + 6)
        for (let dz = 4; dz <= 6; dz++) {
          for (let dx = -6; dx <= -3; dx++) {
            if (dx === -4 && dz === 5) {
              setInChunk(vx + dx, gy, vz + dz, BlockId.Water);
            } else {
              setInChunk(vx + dx, gy, vz + dz, BlockId.Farmland);
              setInChunk(vx + dx, gy + 1, vz + dz, BlockId.WheatMature);
            }
          }
        }

        // Wooden Fence enclosure around outer wheat plot perimeter
        for (let dz = 4; dz <= 7; dz++) {
          setInChunk(vx - 7, gy + 1, vz + dz, BlockId.Fence);
          setInChunk(vx - 2, gy + 1, vz + dz, BlockId.Fence);
        }
        for (let dx = -6; dx <= -3; dx++) {
          setInChunk(vx + dx, gy + 1, vz + 7, BlockId.Fence);
        }
      }
    }

    // Generate trees including canopies overlapping from neighboring columns within radius 3
    for (let wz = baseZ - 3; wz < baseZ + CHUNK_SIZE + 3; wz++) {
      for (let wx = baseX - 3; wx < baseX + CHUNK_SIZE + 3; wx++) {
        const tree = this.hasTreeAt(wx, wz);
        if (!tree.has) continue;
        // Keep villages free of intersecting trees
        const nearV = this.getVillageCentersNear(wx, wz, 14);
        if (nearV.length > 0) continue;

        const { height: groundY } = this.getHeightAndBiome(wx, wz);
        const tlx = wx - baseX;
        const tlz = wz - baseZ;

        if (tree.kind === 'spruce') {
          const topY = groundY + tree.height;
          if (tlx >= 0 && tlx < CHUNK_SIZE && tlz >= 0 && tlz < CHUNK_SIZE) {
            for (let y = groundY + 1; y <= topY; y++) {
              if (y < CHUNK_HEIGHT) chunk.setLocal(tlx, y, tlz, BlockId.SpruceLog);
            }
          }
          const tiers: [number, number][] = [
            [3, 0],
            [2, 1],
            [2, 2],
            [1, 3],
            [2, 4],
            [1, 5],
            [2, 6],
            [1, 7],
            [0, 8],
          ];
          for (const [radius, offsetFromBottom] of tiers) {
            const cy = groundY + 3 + offsetFromBottom;
            if (cy >= CHUNK_HEIGHT || cy > topY + 1) continue;
            for (let dz = -radius; dz <= radius; dz++) {
              for (let dx = -radius; dx <= radius; dx++) {
                if (radius >= 2 && Math.abs(dx) === radius && Math.abs(dz) === radius) continue;
                if (dx === 0 && dz === 0 && cy <= topY) continue;
                const lx = wx + dx - baseX;
                const lz = wz + dz - baseZ;
                if (lx >= 0 && lx < CHUNK_SIZE && lz >= 0 && lz < CHUNK_SIZE) {
                  if (chunk.getLocal(lx, cy, lz) === BlockId.Air) {
                    chunk.setLocal(lx, cy, lz, BlockId.SpruceLeaves);
                  }
                }
              }
            }
          }
          if (tlx >= 0 && tlx < CHUNK_SIZE && tlz >= 0 && tlz < CHUNK_SIZE && topY + 1 < CHUNK_HEIGHT) {
            if (chunk.getLocal(tlx, topY + 1, tlz) === BlockId.Air) {
              chunk.setLocal(tlx, topY + 1, tlz, BlockId.SpruceLeaves);
            }
          }
          continue;
        }

        if (tree.kind === 'giantOak') {
          const topY = groundY + tree.height;
          // 2x2 thick ancient oak trunk
          for (const [ox, oz] of [
            [0, 0],
            [1, 0],
            [0, 1],
            [1, 1],
          ] as const) {
            const lx = wx + ox - baseX;
            const lz = wz + oz - baseZ;
            if (lx >= 0 && lx < CHUNK_SIZE && lz >= 0 && lz < CHUNK_SIZE) {
              for (let y = groundY; y <= topY; y++) {
                if (y > 0 && y < CHUNK_HEIGHT) chunk.setLocal(lx, y, lz, BlockId.OakLog);
              }
            }
          }
          for (let dy = -2; dy <= 2; dy++) {
            const cy = topY + dy;
            if (cy < 1 || cy >= CHUNK_HEIGHT) continue;
            const radius = dy === 2 ? 1 : dy === -2 ? 2 : 3;
            for (let dz = -radius; dz <= radius + 1; dz++) {
              for (let dx = -radius; dx <= radius + 1; dx++) {
                const dist = Math.hypot(dx - 0.5, dz - 0.5);
                if (dist > radius + 0.65) continue;
                const lx = wx + dx - baseX;
                const lz = wz + dz - baseZ;
                if (lx >= 0 && lx < CHUNK_SIZE && lz >= 0 && lz < CHUNK_SIZE) {
                  if (chunk.getLocal(lx, cy, lz) === BlockId.Air) {
                    chunk.setLocal(lx, cy, lz, BlockId.OakLeaves);
                  }
                }
              }
            }
          }
          continue;
        }

        if (tree.kind === 'cactus') {
          if (tlx >= 0 && tlx < CHUNK_SIZE && tlz >= 0 && tlz < CHUNK_SIZE) {
            for (let y = groundY + 1; y <= groundY + tree.height; y++) {
              if (y < CHUNK_HEIGHT) chunk.setLocal(tlx, y, tlz, BlockId.Cactus);
            }
          }
          continue;
        }

        const logId =
          tree.kind === 'birch'
            ? BlockId.BirchLog
            : tree.kind === 'cherry'
              ? BlockId.CherryLog
              : BlockId.OakLog;
        const leafId =
          tree.kind === 'birch'
            ? BlockId.BirchLeaves
            : tree.kind === 'cherry'
              ? BlockId.CherryLeaves
              : BlockId.OakLeaves;
        const topY = groundY + tree.height;

        if (tlx >= 0 && tlx < CHUNK_SIZE && tlz >= 0 && tlz < CHUNK_SIZE) {
          for (let y = groundY + 1; y <= topY; y++) {
            if (y < CHUNK_HEIGHT) {
              chunk.setLocal(tlx, y, tlz, logId);
            }
          }
        }

        for (let dy = -2; dy <= 1; dy++) {
          const cy = topY + dy;
          if (cy < 1 || cy >= CHUNK_HEIGHT) continue;
          const radius = dy === 1 ? 1 : 2;
          for (let dz = -radius; dz <= radius; dz++) {
            for (let dx = -radius; dx <= radius; dx++) {
              if (dy === 1 && Math.abs(dx) === 1 && Math.abs(dz) === 1) continue;
              if (dy === -2 && Math.abs(dx) === 2 && Math.abs(dz) === 2) continue;
              if (dx === 0 && dz === 0 && dy <= 0) continue;

              const lx = wx + dx - baseX;
              const lz = wz + dz - baseZ;
              if (lx >= 0 && lx < CHUNK_SIZE && lz >= 0 && lz < CHUNK_SIZE) {
                if (chunk.getLocal(lx, cy, lz) === BlockId.Air) {
                  chunk.setLocal(lx, cy, lz, leafId);
                }
              }
            }
          }
        }
      }
    }

    // Scatter surface Tall Grass, Wildflowers, and rare Pumpkins in lush biomes
    for (let lz = 0; lz < CHUNK_SIZE; lz++) {
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        const wx = baseX + lx;
        const wz = baseZ + lz;
        if (Math.hypot(wx - 8, wz - 8) <= 3.5) continue;
        const { height: groundY } = this.getHeightAndBiome(wx, wz);
        if (groundY <= WATER_LEVEL + 1 || groundY >= CHUNK_HEIGHT - 2) continue;
        const biome = this.getBiomeAt(wx, wz);
        if (biome !== 'meadow' && biome !== 'forest' && biome !== 'cherry') continue;
        if (chunk.getLocal(lx, groundY, lz) !== BlockId.Grass) continue;
        if (chunk.getLocal(lx, groundY + 1, lz) !== BlockId.Air) continue;
        if (this.getVillageCentersNear(wx, wz, 13).length > 0) continue;

        const fHash = this.noise.hash2D(wx * 3 + 17, wz * 3 - 29);
        const patchN = this.noise.noise2D(wx * 0.14 + 210, wz * 0.14 - 210);
        if (patchN > 0.56 && fHash > 0.84) {
          chunk.setLocal(lx, groundY + 1, lz, BlockId.Pumpkin);
        } else if (fHash < 0.075) {
          chunk.setLocal(lx, groundY + 1, lz, BlockId.Wildflower);
        } else if (fHash < 0.22) {
          chunk.setLocal(lx, groundY + 1, lz, BlockId.TallGrass);
        }
      }
    }

    // Apply player edits in this chunk
    for (let lz = 0; lz < CHUNK_SIZE; lz++) {
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        const wx = baseX + lx;
        const wz = baseZ + lz;
        for (let y = 0; y < CHUNK_HEIGHT; y++) {
          const edited = this.edits.get(`${wx},${y},${wz}`);
          if (edited !== undefined) {
            chunk.setLocal(lx, y, lz, edited);
          }
        }
      }
    }

    chunk.dirty = true;
    return chunk;
  }

  ensureChunk(cx: number, cz: number): Chunk {
    const key = chunkKey(cx, cz);
    let chunk = this.chunks.get(key);
    if (!chunk) {
      chunk = this.generateChunk(cx, cz);
      this.chunks.set(key, chunk);
      this.markDirty(cx - 1, cz);
      this.markDirty(cx + 1, cz);
      this.markDirty(cx, cz - 1);
      this.markDirty(cx, cz + 1);
    }
    return chunk;
  }

  isChunkLoaded(wx: number, wz: number): boolean {
    const cx = Math.floor(Math.floor(wx) / CHUNK_SIZE);
    const cz = Math.floor(Math.floor(wz) / CHUNK_SIZE);
    return this.chunks.has(chunkKey(cx, cz));
  }

  getBlock(wx: number, wy: number, wz: number): BlockId {
    if (wy < 0 || wy >= CHUNK_HEIGHT) return BlockId.Air;
    const x = Math.floor(wx);
    const y = Math.floor(wy);
    const z = Math.floor(wz);
    const cx = Math.floor(x / CHUNK_SIZE);
    const cz = Math.floor(z / CHUNK_SIZE);
    const chunk = this.chunks.get(chunkKey(cx, cz));
    if (!chunk) {
      const edit = this.edits.get(`${x},${y},${z}`);
      if (edit !== undefined) return edit;
      return BlockId.Air;
    }
    const lx = ((x % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
    const lz = ((z % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
    return chunk.getLocal(lx, y, lz);
  }

  getSurfaceHeight(wx: number, wz: number): number {
    const x = Math.floor(wx);
    const z = Math.floor(wz);
    const cx = Math.floor(x / CHUNK_SIZE);
    const cz = Math.floor(z / CHUNK_SIZE);
    this.ensureChunk(cx, cz);
    for (let y = CHUNK_HEIGHT - 1; y >= 1; y--) {
      const b = this.getBlock(x, y, z);
      if (b !== BlockId.Air && b !== BlockId.Water) {
        return y + 1;
      }
    }
    return WATER_LEVEL + 2;
  }

  setBlock(wx: number, wy: number, wz: number, id: BlockId, scheduleFluids = true): boolean {
    const x = Math.floor(wx);
    const y = Math.floor(wy);
    const z = Math.floor(wz);
    if (y <= 0 || y >= CHUNK_HEIGHT) return false;

    const cx = Math.floor(x / CHUNK_SIZE);
    const cz = Math.floor(z / CHUNK_SIZE);
    const chunk = this.ensureChunk(cx, cz);
    const lx = ((x % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
    const lz = ((z % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;

    const prevId = chunk.getLocal(lx, y, lz);
    chunk.setLocal(lx, y, lz, id);
    const key = `${x},${y},${z}`;
    this.edits.set(key, id);
    const nowFluid = id === BlockId.Water || id === BlockId.Lava;
    const prevFluid = prevId === BlockId.Water || prevId === BlockId.Lava;
    if (nowFluid) {
      // Player/game placement always creates a source; flowing cells get
      // their level assigned by stepFluids.
      if (scheduleFluids) {
        this.fluidLevels.set(key, 0);
        this.fluidSources.add(key);
      }
    } else {
      this.fluidLevels.delete(key);
      this.fluidSources.delete(key);
    }
    if (id === BlockId.Air) {
      this.blockFacing.delete(key);
    }
    if (id !== BlockId.Chest) {
      this.lootChestCoords.delete(key);
    }

    if (id === BlockId.WheatStage1) {
      this.cropTimers.set(key, 18 + Math.random() * 12);
    } else {
      this.cropTimers.delete(key);
    }

    // Mark neighbor chunks dirty if on boundary
    if (lx === 0) this.markDirty(cx - 1, cz);
    if (lx === CHUNK_SIZE - 1) this.markDirty(cx + 1, cz);
    if (lz === 0) this.markDirty(cx, cz - 1);
    if (lz === CHUNK_SIZE - 1) this.markDirty(cx, cz + 1);

    if (scheduleFluids) {
      if (prevFluid && !nowFluid) {
        // Removing or capping a fluid must not let neighbouring flow refill
        // the gap; re-check the remaining body for a valid source instead.
        this.scheduleFluidDrain(x, y, z);
      } else {
        // Queue fluid flow checks around edited block
        this.enqueueFluidCheck(x, y, z, 0);
        this.enqueueFluidCheck(x + 1, y, z, 0);
        this.enqueueFluidCheck(x - 1, y, z, 0);
        this.enqueueFluidCheck(x, y + 1, z, 0);
        this.enqueueFluidCheck(x, y, z + 1, 0);
        this.enqueueFluidCheck(x, y, z - 1, 0);
      }
    }

    return true;
  }

  stepCrops(dt: number): number {
    if (this.cropTimers.size === 0) return 0;
    let grownCount = 0;
    const toGrow: [number, number, number, string][] = [];

    this.cropTimers.forEach((remaining, key) => {
      const parts = key.split(',');
      const x = Number(parts[0]);
      const y = Number(parts[1]);
      const z = Number(parts[2]);

      let irrigated = false;
      for (let dz = -3; dz <= 3 && !irrigated; dz++) {
        for (let dx = -3; dx <= 3; dx++) {
          if (this.getBlock(x + dx, y - 1, z + dz) === BlockId.Water) {
            irrigated = true;
            break;
          }
        }
      }

      const nextRem = remaining - dt * (irrigated ? 1.85 : 1.0);
      if (nextRem <= 0) {
        toGrow.push([x, y, z, key]);
      } else {
        this.cropTimers.set(key, nextRem);
      }
    });

    for (const [x, y, z, key] of toGrow) {
      this.cropTimers.delete(key);
      if (this.getBlock(x, y, z) === BlockId.WheatStage1) {
        if (this.getBlock(x, y - 1, z) === BlockId.Farmland) {
          this.setBlock(x, y, z, BlockId.WheatMature);
          grownCount++;
        } else {
          this.setBlock(x, y, z, BlockId.Air);
        }
      }
    }
    return grownCount;
  }

  private enqueueFluidCheck(x: number, y: number, z: number, dist: number) {
    const key = `${x},${y},${z}`;
    // Never restart a flowing cell's budget: otherwise any edit next to it
    // would let the same water creep another 3 blocks forever.
    const knownLevel = this.fluidLevels.get(key);
    const effectiveDist = knownLevel === undefined ? dist : Math.max(dist, knownLevel);
    if (y <= 1 || y >= CHUNK_HEIGHT || effectiveDist > 4) return;
    if (this.fluidQueuedKeys.has(key)) return;
    const b = this.getBlock(x, y, z);
    if (b === BlockId.Water || b === BlockId.Lava) {
      this.fluidQueuedKeys.add(key);
      this.fluidQueue.push({ x, y, z, dist: effectiveDist });
    }
  }

  private scheduleFluidDrain(x: number, y: number, z: number) {
    for (const [dx, dy, dz] of [
      [1, 0, 0],
      [-1, 0, 0],
      [0, 1, 0],
      [0, -1, 0],
      [0, 0, 1],
      [0, 0, -1],
    ] as const) {
      const nx = x + dx;
      const ny = y + dy;
      const nz = z + dz;
      const b = this.getBlock(nx, ny, nz);
      if ((b === BlockId.Water || b === BlockId.Lava) && !this.fluidDrainQueued.has(`${nx},${ny},${nz}`)) {
        this.fluidDrainQueued.add(`${nx},${ny},${nz}`);
        this.fluidDrainQueue.push(`${nx},${ny},${nz}`);
      }
    }
  }

  // Returns false when neighbouring chunks are not loaded yet and the check
  // must be retried later.
  private resolveFluidDrain(sx: number, sy: number, sz: number): boolean {
    const blockId = this.getBlock(sx, sy, sz);
    if (blockId !== BlockId.Water && blockId !== BlockId.Lava) return true;

    // Never drain near unloaded terrain: a source could live in the missing
    // chunk and we would wrongly treat the body as source-less.
    const pcx = Math.floor(sx / CHUNK_SIZE);
    const pcz = Math.floor(sz / CHUNK_SIZE);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!this.chunks.has(chunkKey(pcx + dx, pcz + dz))) return false;
      }
    }

    const MAX_REGION = 512;
    const region = new Set<string>();
    const stack: [number, number, number][] = [[sx, sy, sz]];
    region.add(`${sx},${sy},${sz}`);

    while (stack.length > 0) {
      const [x, y, z] = stack.pop()!;
      // Unknown level = generated terrain water/lava (ocean, lake): keep the
      // whole body stable so world generation is never eroded.
      if (this.fluidLevels.get(`${x},${y},${z}`) === undefined) return true;
      if (region.size > MAX_REGION) return true;
      for (const [dx, dy, dz] of [
        [1, 0, 0],
        [-1, 0, 0],
        [0, 1, 0],
        [0, -1, 0],
        [0, 0, 1],
        [0, 0, -1],
      ] as const) {
        const nx = x + dx;
        const ny = y + dy;
        const nz = z + dz;
        if (ny <= 1 || ny >= CHUNK_HEIGHT) continue;
        const nk = `${nx},${ny},${nz}`;
        if (region.has(nk)) continue;
        if (this.getBlock(nx, ny, nz) === blockId) {
          region.add(nk);
          stack.push([nx, ny, nz]);
        }
      }
    }

    // Which cells are still fed by a remaining source?
    const reachable = new Set<string>();
    const queue: [number, number, number, number][] = [];
    for (const key of region) {
      if (this.fluidSources.has(key)) {
        reachable.add(key);
        const [x, y, z] = key.split(',').map(Number);
        queue.push([x, y, z, 0]);
      }
    }
    while (queue.length > 0) {
      const [x, y, z, level] = queue.shift()!;
      const belowKey = `${x},${y - 1},${z}`;
      if (region.has(belowKey) && !reachable.has(belowKey)) {
        reachable.add(belowKey);
        queue.push([x, y - 1, z, level]);
      }
      if (level < 3) {
        for (const [dx, dz] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ] as const) {
          const nx = x + dx;
          const nz = z + dz;
          const nk = `${nx},${y},${nz}`;
          if (!region.has(nk) || reachable.has(nk)) continue;
          if (!BLOCKS[this.getBlock(nx, y - 1, nz)].solid) continue;
          reachable.add(nk);
          queue.push([nx, y, nz, level + 1]);
        }
      }
    }

    // Anything unreachable lost its source and recedes.
    for (const key of region) {
      if (reachable.has(key)) continue;
      const [x, y, z] = key.split(',').map(Number);
      this.setBlock(x, y, z, BlockId.Air, false);
      this.fluidDrainQueued.delete(key);
    }
    return true;
  }

  stepFluids(maxSteps = 16) {
    let steps = 0;

    // Resolve drain checks first so a removed source is not refilled by
    // still-queued flow steps in the same tick.
    let drainSteps = 0;
    const maxDrainSteps = Math.max(1, Math.min(6, maxSteps));
    while (this.fluidDrainQueue.length > 0 && drainSteps < maxDrainSteps) {
      const key = this.fluidDrainQueue.shift()!;
      this.fluidDrainQueued.delete(key);
      drainSteps++;
      const [x, y, z] = key.split(',').map(Number);
      if (!this.resolveFluidDrain(x, y, z) && !this.fluidDrainQueued.has(key)) {
        // Neighbour chunks missing: retry on a later tick.
        this.fluidDrainQueued.add(key);
        this.fluidDrainQueue.push(key);
      }
    }

    while (this.fluidQueue.length > 0 && steps < maxSteps) {
      const node = this.fluidQueue.shift()!;
      this.fluidQueuedKeys.delete(`${node.x},${node.y},${node.z}`);
      steps++;

      const b = this.getBlock(node.x, node.y, node.z);
      if (b !== BlockId.Water && b !== BlockId.Lava) continue;

      const belowLoaded = this.chunks.has(
        chunkKey(Math.floor(node.x / CHUNK_SIZE), Math.floor(node.z / CHUNK_SIZE))
      );
      if (!belowLoaded) continue;

      // Flow straight down if air below
      if (node.y > 2 && this.getBlock(node.x, node.y - 1, node.z) === BlockId.Air) {
        if (this.setBlock(node.x, node.y - 1, node.z, b, false)) {
          this.fluidLevels.set(`${node.x},${node.y - 1},${node.z}`, node.dist);
          this.fluidSources.delete(`${node.x},${node.y - 1},${node.z}`);
        }
        this.enqueueFluidCheck(node.x, node.y - 1, node.z, node.dist);
        continue;
      }

      // Spread horizontally up to 4 blocks on solid floor
      if (node.dist < 3 && BLOCKS[this.getBlock(node.x, node.y - 1, node.z)].solid) {
        for (const [dx, dz] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ] as const) {
          const nx = node.x + dx;
          const nz = node.z + dz;
          const neighborLoaded = this.chunks.has(
            chunkKey(Math.floor(nx / CHUNK_SIZE), Math.floor(nz / CHUNK_SIZE))
          );
          if (neighborLoaded && this.getBlock(nx, node.y, nz) === BlockId.Air) {
            if (this.setBlock(nx, node.y, nz, b, false)) {
              this.fluidLevels.set(`${nx},${node.y},${nz}`, node.dist + 1);
              this.fluidSources.delete(`${nx},${node.y},${nz}`);
            }
            this.enqueueFluidCheck(nx, node.y, nz, node.dist + 1);
          }
        }
      }
    }
  }

  private markDirty(cx: number, cz: number) {
    const c = this.chunks.get(chunkKey(cx, cz));
    if (c) c.dirty = true;
  }

  private isOpaqueForAO(wx: number, wy: number, wz: number): number {
    const b = this.getBlock(wx, wy, wz);
    if (b === BlockId.Air || BLOCKS[b].transparent) return 0;
    return 1;
  }

  private getBoxBounds(shape: BlockDef['shape']): [number, number, number, number, number, number] {
    switch (shape) {
      case 'slab':
        return [0, 0, 0, 1, 0.5, 1];
      case 'bed':
        return [0.04, 0, 0.04, 0.96, 0.55, 0.96];
      case 'torch':
        return [0.4, 0, 0.4, 0.6, 0.72, 0.6];
      case 'ladder':
        return [0.02, 0, 0.02, 0.98, 1, 0.14];
      case 'door_closed':
        return [0, 0, 0.42, 1, 1, 0.58];
      case 'door_open':
        return [0.04, 0, 0, 0.2, 1, 1];
      case 'plate':
        return [0.06, 0, 0.06, 0.94, 0.09, 0.94];
      case 'wire':
        return [0.12, 0, 0.12, 0.88, 0.05, 0.88];
      case 'portal':
        return [0, 0, 0.36, 1, 1, 0.64];
      case 'fence':
        return [0.35, 0, 0.35, 0.65, 1, 0.65];
      case 'campfire':
        return [0.1, 0, 0.1, 0.9, 0.34, 0.9];
      default:
        return [0, 0, 0, 1, 1, 1];
    }
  }

  private rotateAabbXZ(
    minX: number,
    minZ: number,
    maxX: number,
    maxZ: number,
    facing: number
  ): [number, number, number, number] {
    if (facing === 0) return [minX, minZ, maxX, maxZ];
    const rotPt = (px: number, pz: number): [number, number] => {
      if (facing === 1) return [pz, 1 - px];
      if (facing === 2) return [1 - px, 1 - pz];
      return [1 - pz, px];
    };
    const [ax, az] = rotPt(minX, minZ);
    const [bx, bz] = rotPt(maxX, maxZ);
    return [Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz)];
  }

  private rebuildChunkMesh(chunk: Chunk) {
    this.disposeChunkMesh(chunk);

    const opaqueBuf = createBuffers();
    const waterBuf = createBuffers();
    const glassBuf = createBuffers();
    const emissiveBuf = createBuffers();

    const baseX = chunk.cx * CHUNK_SIZE;
    const baseZ = chunk.cz * CHUNK_SIZE;
    const uStep = 1 / ATLAS_COLS;
    const vStep = 1 / ATLAS_ROWS;
    const eps = 0.0012; // UV bleed prevention

    const emitBox = (
      targetBuf: MeshBuffers,
      wx: number,
      y: number,
      wz: number,
      bounds: [number, number, number, number, number, number],
      def: BlockDef,
      blockId: BlockId,
      facing: number,
      isCustomShape: boolean,
      tileOverride?: number
    ) => {
      const [minX, minY, minZ, maxX, maxY, maxZ] = bounds;
      const frontFaceIdx = facing === 0 ? 4 : facing === 1 ? 2 : facing === 2 ? 5 : 3;

      for (let f = 0; f < FACES.length; f++) {
        const face = FACES[f];
        const nx = wx + face.dir[0];
        const ny = y + face.dir[1];
        const nz = wz + face.dir[2];

        if (!isCustomShape) {
          const neighborId = this.getBlock(nx, ny, nz);
          const neighborDef = BLOCKS[neighborId];

          if (blockId === BlockId.Water || blockId === BlockId.Lava) {
            if (neighborId === blockId || (neighborId !== BlockId.Air && !neighborDef.transparent)) {
              continue;
            }
          } else if (blockId === BlockId.Glass || blockId === BlockId.Ice) {
            if (neighborId === blockId || (neighborId !== BlockId.Air && !neighborDef.transparent)) {
              continue;
            }
          } else if (
            blockId === BlockId.OakLeaves ||
            blockId === BlockId.BirchLeaves ||
            blockId === BlockId.SpruceLeaves ||
            blockId === BlockId.CherryLeaves
          ) {
            if (neighborId !== BlockId.Air && !neighborDef.transparent) {
              continue;
            }
          } else {
            if (neighborId !== BlockId.Air && !neighborDef.transparent) {
              continue;
            }
          }
        }

        const tileIndex =
          tileOverride !== undefined
            ? tileOverride
            : f === frontFaceIdx && def.tiles.front !== undefined
              ? def.tiles.front
              : def.tiles[face.tileRole];
        const col = tileIndex % ATLAS_COLS;
        const row = Math.floor(tileIndex / ATLAS_COLS);
        const u0 = col * uStep + eps;
        const u1 = (col + 1) * uStep - eps;
        const v1 = 1 - row * vStep - eps;
        const v0 = 1 - (row + 1) * vStep + eps;

        const uvCorners = [
          [u0, v0],
          [u1, v0],
          [u1, v1],
          [u0, v1],
        ];

        const baseVert = targetBuf.positions.length / 3;
        const aoVals: number[] = [1, 1, 1, 1];
        const liquidTopDrop =
          (blockId === BlockId.Water || blockId === BlockId.Lava) &&
          this.getBlock(wx, y + 1, wz) !== blockId
            ? -0.14
            : 0;

        for (let c = 0; c < 4; c++) {
          const corner = face.corners[c];
          const px = wx + (corner[0] === 0 ? minX : maxX);
          let py = y + (corner[1] === 0 ? minY : maxY);
          const pz = wz + (corner[2] === 0 ? minZ : maxZ);
          if (liquidTopDrop !== 0 && corner[1] === 1) {
            py += liquidTopDrop;
          }

          targetBuf.positions.push(px, py, pz);
          targetBuf.normals.push(face.dir[0], face.dir[1], face.dir[2]);
          targetBuf.uvs.push(uvCorners[c][0], uvCorners[c][1]);

          let aoBrightness = 1.0;
          if (!def.transparent && !isCustomShape) {
            const ax = face.uAxis;
            const ay = face.vAxis;
            const uSign =
              (corner[0] - 0.5) * ax[0] + (corner[1] - 0.5) * ax[1] + (corner[2] - 0.5) * ax[2] > 0 ? 1 : -1;
            const vSign =
              (corner[0] - 0.5) * ay[0] + (corner[1] - 0.5) * ay[1] + (corner[2] - 0.5) * ay[2] > 0 ? 1 : -1;

            const s1 = this.isOpaqueForAO(nx + ax[0] * uSign, ny + ax[1] * uSign, nz + ax[2] * uSign);
            const s2 = this.isOpaqueForAO(nx + ay[0] * vSign, ny + ay[1] * vSign, nz + ay[2] * vSign);
            const cr = this.isOpaqueForAO(
              nx + ax[0] * uSign + ay[0] * vSign,
              ny + ax[1] * uSign + ay[1] * vSign,
              nz + ax[2] * uSign + ay[2] * vSign
            );
            const occ = s1 && s2 ? 0 : 3 - (s1 + s2 + cr);
            aoBrightness = AO_CURVE[occ];
          }

          aoVals[c] = aoBrightness;
          const shade = face.shade * aoBrightness;
          targetBuf.colors.push(shade, shade, shade);
        }

        if (aoVals[0] + aoVals[2] > aoVals[1] + aoVals[3]) {
          targetBuf.indices.push(baseVert, baseVert + 1, baseVert + 2, baseVert, baseVert + 2, baseVert + 3);
        } else {
          targetBuf.indices.push(baseVert + 1, baseVert + 2, baseVert + 3, baseVert + 1, baseVert + 3, baseVert);
        }
      }
    };

    for (let y = 0; y < CHUNK_HEIGHT; y++) {
      for (let lz = 0; lz < CHUNK_SIZE; lz++) {
        for (let lx = 0; lx < CHUNK_SIZE; lx++) {
          const blockId = chunk.getLocal(lx, y, lz);
          if (blockId === BlockId.Air) continue;

          const def = BLOCKS[blockId];
          const wx = baseX + lx;
          const wz = baseZ + lz;
          const isCustomShape = Boolean(def.shape && def.shape !== 'cube');
          const facing = this.getFacing(wx, y, wz);

          let targetBuf = opaqueBuf;
          if (blockId === BlockId.Water) targetBuf = waterBuf;
          else if (blockId === BlockId.Glass || blockId === BlockId.Ice) targetBuf = glassBuf;
          else if (def.emissive) targetBuf = emissiveBuf;

          if (def.shape === 'crop') {
            const tileIndex = def.tiles.side;
            const col = tileIndex % ATLAS_COLS;
            const row = Math.floor(tileIndex / ATLAS_COLS);
            const u0 = col * uStep + eps;
            const u1 = (col + 1) * uStep - eps;
            const v1 = 1 - row * vStep - eps;
            const v0 = 1 - (row + 1) * vStep + eps;

            const h = blockId === BlockId.WheatMature ? 0.94 : 0.68;
            const quads = [
              [[0.15, 0, 0.15], [0.85, 0, 0.85], [0.85, h, 0.85], [0.15, h, 0.15]],
              [[0.85, 0, 0.85], [0.15, 0, 0.15], [0.15, h, 0.15], [0.85, h, 0.85]],
              [[0.15, 0, 0.85], [0.85, 0, 0.15], [0.85, h, 0.15], [0.15, h, 0.85]],
              [[0.85, 0, 0.15], [0.15, 0, 0.85], [0.15, h, 0.85], [0.85, h, 0.15]],
            ];
            for (const q of quads) {
              const bv = targetBuf.positions.length / 3;
              const qUvs = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
              for (let c = 0; c < 4; c++) {
                targetBuf.positions.push(wx + q[c][0], y + q[c][1], wz + q[c][2]);
                targetBuf.normals.push(0, 1, 0);
                targetBuf.uvs.push(qUvs[c][0], qUvs[c][1]);
                targetBuf.colors.push(0.95, 0.95, 0.95);
              }
              targetBuf.indices.push(bv, bv + 1, bv + 2, bv, bv + 2, bv + 3);
            }
            continue;
          }

          if (def.shape === 'stairs') {
            emitBox(targetBuf, wx, y, wz, [0, 0, 0, 1, 0.5, 1], def, blockId, facing, true);
            const [rx0, rz0, rx1, rz1] = this.rotateAabbXZ(0, 0, 1, 0.5, facing);
            emitBox(targetBuf, wx, y, wz, [rx0, 0.5, rz0, rx1, 1, rz1], def, blockId, facing, true);
            continue;
          }

          if (def.shape === 'lever') {
            emitBox(opaqueBuf, wx, y, wz, [0.24, 0, 0.24, 0.76, 0.16, 0.76], def, blockId, facing, true, def.tiles.bottom);
            const hz0 = blockId === BlockId.LeverOn ? 0.56 : 0.26;
            const hz1 = blockId === BlockId.LeverOn ? 0.74 : 0.44;
            const [lx0, lz0, lx1, lz1] = this.rotateAabbXZ(0.41, hz0, 0.59, hz1, facing);
            emitBox(targetBuf, wx, y, wz, [lx0, 0.16, lz0, lx1, 0.68, lz1], def, blockId, facing, true);
            continue;
          }

          if (def.shape === 'fence') {
            emitBox(opaqueBuf, wx, y, wz, [0.38, 0, 0.38, 0.62, 1, 0.62], def, blockId, facing, true);
            const connects = (nx: number, nz: number) => {
              const nid = this.getBlock(nx, y, nz);
              return nid === BlockId.Fence || (BLOCKS[nid].solid && !BLOCKS[nid].transparent);
            };
            if (connects(wx, wz - 1)) {
              emitBox(opaqueBuf, wx, y, wz, [0.43, 0.72, 0, 0.57, 0.88, 0.38], def, blockId, facing, true);
              emitBox(opaqueBuf, wx, y, wz, [0.43, 0.32, 0, 0.57, 0.48, 0.38], def, blockId, facing, true);
            }
            if (connects(wx, wz + 1)) {
              emitBox(opaqueBuf, wx, y, wz, [0.43, 0.72, 0.62, 0.57, 0.88, 1], def, blockId, facing, true);
              emitBox(opaqueBuf, wx, y, wz, [0.43, 0.32, 0.62, 0.57, 0.48, 1], def, blockId, facing, true);
            }
            if (connects(wx + 1, wz)) {
              emitBox(opaqueBuf, wx, y, wz, [0.62, 0.72, 0.43, 1, 0.88, 0.57], def, blockId, facing, true);
              emitBox(opaqueBuf, wx, y, wz, [0.62, 0.32, 0.43, 1, 0.48, 0.57], def, blockId, facing, true);
            }
            if (connects(wx - 1, wz)) {
              emitBox(opaqueBuf, wx, y, wz, [0, 0.72, 0.43, 0.38, 0.88, 0.57], def, blockId, facing, true);
              emitBox(opaqueBuf, wx, y, wz, [0, 0.32, 0.43, 0.38, 0.48, 0.57], def, blockId, facing, true);
            }
            continue;
          }

          if (def.shape === 'campfire') {
            emitBox(emissiveBuf, wx, y, wz, [0.14, 0, 0.14, 0.86, 0.14, 0.86], def, blockId, facing, true, TILE.CAMPFIRE_EMBER);
            emitBox(opaqueBuf, wx, y, wz, [0.1, 0.08, 0.35, 0.9, 0.3, 0.65], def, blockId, facing, true, TILE.CAMPFIRE_LOG);
            emitBox(opaqueBuf, wx, y, wz, [0.35, 0.12, 0.1, 0.65, 0.34, 0.9], def, blockId, facing, true, TILE.CAMPFIRE_LOG);
            emitBox(emissiveBuf, wx, y, wz, [0.42, 0.14, 0.42, 0.58, 0.52, 0.58], def, blockId, facing, true, TILE.CAMPFIRE_EMBER);
            continue;
          }

          const rawBounds = this.getBoxBounds(def.shape);
          const needsRotate =
            def.shape === 'door_closed' ||
            def.shape === 'door_open' ||
            def.shape === 'ladder' ||
            def.shape === 'portal';
          const bounds: [number, number, number, number, number, number] = needsRotate
            ? (() => {
                const [rx0, rz0, rx1, rz1] = this.rotateAabbXZ(
                  rawBounds[0],
                  rawBounds[2],
                  rawBounds[3],
                  rawBounds[5],
                  facing
                );
                return [rx0, rawBounds[1], rz0, rx1, rawBounds[4], rz1];
              })()
            : rawBounds;

          emitBox(targetBuf, wx, y, wz, bounds, def, blockId, facing, isCustomShape);
        }
      }
    }

    const group = new THREE.Group();
    const meshes: ChunkMeshes = { group };

    const opaqueGeo = buildBufferGeometry(opaqueBuf);
    if (opaqueGeo) {
      const m = new THREE.Mesh(opaqueGeo, this.materials.opaque);
      m.castShadow = true;
      m.receiveShadow = true;
      group.add(m);
      meshes.opaque = m;
    }

    const emissiveGeo = buildBufferGeometry(emissiveBuf);
    if (emissiveGeo) {
      const m = new THREE.Mesh(emissiveGeo, this.materials.emissive);
      m.castShadow = true;
      m.receiveShadow = true;
      group.add(m);
      meshes.emissive = m;
    }

    const glassGeo = buildBufferGeometry(glassBuf);
    if (glassGeo) {
      const m = new THREE.Mesh(glassGeo, this.materials.glass);
      m.renderOrder = 2;
      group.add(m);
      meshes.glass = m;
    }

    const waterGeo = buildBufferGeometry(waterBuf);
    if (waterGeo) {
      const m = new THREE.Mesh(waterGeo, this.materials.water);
      m.receiveShadow = true;
      m.renderOrder = 1;
      group.add(m);
      meshes.water = m;
    }

    this.chunkGroup.add(group);
    chunk.meshes = meshes;
    chunk.dirty = false;
  }

  private disposeChunkMesh(chunk: Chunk) {
    if (!chunk.meshes) return;
    const { group, opaque, water, glass, emissive } = chunk.meshes;
    opaque?.geometry.dispose();
    water?.geometry.dispose();
    glass?.geometry.dispose();
    emissive?.geometry.dispose();
    this.chunkGroup.remove(group);
    chunk.meshes = null;
  }

  // Stream chunks around player and rebuild up to maxRebuildsPerFrame dirty chunks
  updateChunks(playerX: number, playerZ: number, renderDistance: number, maxRebuildsPerFrame = 3) {
    const pcx = Math.floor(playerX / CHUNK_SIZE);
    const pcz = Math.floor(playerZ / CHUNK_SIZE);

    // Unload distant chunks (keep margin +2)
    for (const [key, chunk] of this.chunks.entries()) {
      if (Math.abs(chunk.cx - pcx) > renderDistance + 2 || Math.abs(chunk.cz - pcz) > renderDistance + 2) {
        this.disposeChunkMesh(chunk);
        this.chunks.delete(key);
      }
    }

    // Ensure nearby chunks in spiral order (closest first)
    const coords: { cx: number; cz: number; dist: number }[] = [];
    for (let dz = -renderDistance; dz <= renderDistance; dz++) {
      for (let dx = -renderDistance; dx <= renderDistance; dx++) {
        if (dx * dx + dz * dz <= renderDistance * renderDistance + 1) {
          coords.push({ cx: pcx + dx, cz: pcz + dz, dist: dx * dx + dz * dz });
        }
      }
    }
    coords.sort((a, b) => a.dist - b.dist);

    for (const { cx, cz } of coords) {
      this.ensureChunk(cx, cz);
    }

    let rebuilt = 0;
    for (const { cx, cz } of coords) {
      if (rebuilt >= maxRebuildsPerFrame) break;
      const chunk = this.chunks.get(chunkKey(cx, cz));
      if (chunk && chunk.dirty) {
        this.rebuildChunkMesh(chunk);
        rebuilt++;
      }
    }
  }

  // Synchronous warm-up around spawn so initial frame & Title Screen are 100% populated
  warmupAround(wx: number, wz: number, radius: number) {
    const pcx = Math.floor(wx / CHUNK_SIZE);
    const pcz = Math.floor(wz / CHUNK_SIZE);
    for (let dz = -radius; dz <= radius; dz++) {
      for (let dx = -radius; dx <= radius; dx++) {
        this.ensureChunk(pcx + dx, pcz + dz);
      }
    }
    for (let dz = -radius; dz <= radius; dz++) {
      for (let dx = -radius; dx <= radius; dx++) {
        const c = this.chunks.get(chunkKey(pcx + dx, pcz + dz));
        if (c && c.dirty) {
          this.rebuildChunkMesh(c);
        }
      }
    }
  }

  private rayAabbDistance(
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    minX: number,
    minY: number,
    minZ: number,
    maxX: number,
    maxY: number,
    maxZ: number
  ): number | null {
    let tmin = -Infinity;
    let tmax = Infinity;

    // X axis
    if (Math.abs(dx) < 1e-9) {
      if (ox < minX || ox > maxX) return null;
    } else {
      let t1 = (minX - ox) / dx;
      let t2 = (maxX - ox) / dx;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      if (t1 > tmin) tmin = t1;
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return null;
    }

    // Y axis
    if (Math.abs(dy) < 1e-9) {
      if (oy < minY || oy > maxY) return null;
    } else {
      let t1 = (minY - oy) / dy;
      let t2 = (maxY - oy) / dy;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      if (t1 > tmin) tmin = t1;
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return null;
    }

    // Z axis
    if (Math.abs(dz) < 1e-9) {
      if (oz < minZ || oz > maxZ) return null;
    } else {
      let t1 = (minZ - oz) / dz;
      let t2 = (maxZ - oz) / dz;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      if (t1 > tmin) tmin = t1;
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return null;
    }

    if (tmax < 0) return null;
    return tmin >= 0 ? tmin : 0;
  }

  private rayBox(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    bx: number,
    by: number,
    bz: number,
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number
  ): number | null {
    return this.rayAabbDistance(
      origin.x,
      origin.y,
      origin.z,
      dir.x,
      dir.y,
      dir.z,
      bx + x0,
      by + y0,
      bz + z0,
      bx + x1,
      by + y1,
      bz + z1
    );
  }

  // Ray vs. the actual hull of a block. Solid blocks use their collision
  // shape; non-solid decorations (torches, crops, levers...) get thin target
  // boxes so they stay aimable without blocking the ray towards blocks behind.
  private rayBlockShapeDistance(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    wx: number,
    wy: number,
    wz: number,
    b: BlockId
  ): number | null {
    const def = BLOCKS[b];
    const bx = Math.floor(wx);
    const by = Math.floor(wy);
    const bz = Math.floor(wz);

    if (!def.solid) {
      switch (def.shape) {
        case 'torch':
          return this.rayBox(origin, dir, bx, by, bz, 0.4, 0, 0.4, 0.6, 0.62, 0.6);
        case 'crop':
          return this.rayBox(origin, dir, bx, by, bz, 0.15, 0, 0.15, 0.85, 0.9, 0.85);
        case 'ladder':
        case 'door_open': {
          const facing = this.getFacing(bx, by, bz);
          if (facing === 1 || facing === 3) return this.rayBox(origin, dir, bx, by, bz, 0.42, 0, 0, 0.58, 1, 1);
          return this.rayBox(origin, dir, bx, by, bz, 0, 0, 0.42, 1, 1, 0.58);
        }
        case 'lever':
          return this.rayBox(origin, dir, bx, by, bz, 0.3, 0, 0.3, 0.7, 0.6, 0.7);
        case 'plate':
          return this.rayBox(origin, dir, bx, by, bz, 0.05, 0, 0.05, 0.95, 0.08, 0.95);
        case 'wire':
          return this.rayBox(origin, dir, bx, by, bz, 0, 0, 0, 1, 0.1, 1);
        default:
          return null;
      }
    }

    switch (def.shape) {
      case 'slab':
        return this.rayBox(origin, dir, bx, by, bz, 0, 0, 0, 1, 0.5, 1);
      case 'stairs': {
        const base = this.rayBox(origin, dir, bx, by, bz, 0, 0, 0, 1, 0.5, 1);
        const facing = this.getFacing(bx, by, bz);
        const top =
          facing === 1
            ? this.rayBox(origin, dir, bx, by, bz, 0, 0.5, 0, 0.5, 1, 1)
            : facing === 2
              ? this.rayBox(origin, dir, bx, by, bz, 0, 0.5, 0.5, 1, 1, 1)
              : facing === 3
                ? this.rayBox(origin, dir, bx, by, bz, 0.5, 0.5, 0, 1, 1, 1)
                : this.rayBox(origin, dir, bx, by, bz, 0, 0.5, 0, 1, 1, 0.5);
        if (base === null) return top;
        if (top === null) return base;
        return Math.min(base, top);
      }
      case 'bed':
        return this.rayBox(origin, dir, bx, by, bz, 0.04, 0, 0.04, 0.96, 0.55, 0.96);
      case 'fence':
        return this.rayBox(origin, dir, bx, by, bz, 0.35, 0, 0.35, 0.65, 1, 0.65);
      case 'campfire':
        return this.rayBox(origin, dir, bx, by, bz, 0.1, 0, 0.1, 0.9, 0.34, 0.9);
      case 'door_closed': {
        const facing = this.getFacing(bx, by, bz);
        if (facing === 1 || facing === 3) return this.rayBox(origin, dir, bx, by, bz, 0.42, 0, 0, 0.58, 1, 1);
        return this.rayBox(origin, dir, bx, by, bz, 0, 0, 0.42, 1, 1, 0.58);
      }
      default:
        return this.rayBox(origin, dir, bx, by, bz, 0, 0, 0, 1, 1, 1);
    }
  }

  // Fast 3D DDA voxel traversal raycaster
  raycastVoxel(origin: THREE.Vector3, dir: THREE.Vector3, maxDist = 6.5): VoxelHit | null {
    let x = Math.floor(origin.x);
    let y = Math.floor(origin.y);
    let z = Math.floor(origin.z);

    const stepX = dir.x >= 0 ? 1 : -1;
    const stepY = dir.y >= 0 ? 1 : -1;
    const stepZ = dir.z >= 0 ? 1 : -1;

    const tDeltaX = dir.x !== 0 ? Math.abs(1 / dir.x) : 1e9;
    const tDeltaY = dir.y !== 0 ? Math.abs(1 / dir.y) : 1e9;
    const tDeltaZ = dir.z !== 0 ? Math.abs(1 / dir.z) : 1e9;

    let tMaxX = dir.x !== 0 ? ((dir.x >= 0 ? x + 1 - origin.x : origin.x - x) * tDeltaX) : 1e9;
    let tMaxY = dir.y !== 0 ? ((dir.y >= 0 ? y + 1 - origin.y : origin.y - y) * tDeltaY) : 1e9;
    let tMaxZ = dir.z !== 0 ? ((dir.z >= 0 ? z + 1 - origin.z : origin.z - z) * tDeltaZ) : 1e9;

    let nx = 0;
    let ny = 0;
    let nz = 0;
    let dist = 0;

    for (let i = 0; i < 64; i++) {
      const b = this.getBlock(x, y, z);
      if (b !== BlockId.Air && b !== BlockId.Water && b !== BlockId.Lava) {
        const shapeDist = this.rayBlockShapeDistance(origin, dir, x, y, z, b);
        if (shapeDist !== null && shapeDist <= maxDist) {
          return { x, y, z, nx, ny, nz, blockId: b, distance: shapeDist };
        }
      }

      if (tMaxX < tMaxY) {
        if (tMaxX < tMaxZ) {
          dist = tMaxX;
          x += stepX;
          tMaxX += tDeltaX;
          nx = -stepX;
          ny = 0;
          nz = 0;
        } else {
          dist = tMaxZ;
          z += stepZ;
          tMaxZ += tDeltaZ;
          nx = 0;
          ny = 0;
          nz = -stepZ;
        }
      } else {
        if (tMaxY < tMaxZ) {
          dist = tMaxY;
          y += stepY;
          tMaxY += tDeltaY;
          nx = 0;
          ny = -stepY;
          nz = 0;
        } else {
          dist = tMaxZ;
          z += stepZ;
          tMaxZ += tDeltaZ;
          nx = 0;
          ny = 0;
          nz = -stepZ;
        }
      }

      if (dist > maxDist) break;
    }

    return null;
  }

  dispose() {
    for (const chunk of this.chunks.values()) {
      this.disposeChunkMesh(chunk);
    }
    this.chunks.clear();
    this.chunkGroup.parent?.remove(this.chunkGroup);
  }
}
