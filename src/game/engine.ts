import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { soundEngine } from './audio';
import {
  BLOCKS,
  BREWING_RECIPES,
  BlockId,
  CRAFTING_RECIPES,
  ENCHANT_RECIPES,
  InventorySlot,
  PLACEABLE_BLOCK_IDS,
  PlayerUpgrades,
  SMELTING_RECIPES,
  TRADER_OFFERS,
  UpgradeKey,
  compareBlockIdsForSort,
} from './blocks';
import {
  CloudLayer,
  ItemDropManager,
  MOB_SPECS,
  MobEntity,
  MobManager,
  ParticlePool,
  PlayerAvatarRig,
  ProjectileManager,
  WeatherKind,
  WeatherSystem,
  createBoatMesh,
  createHeldAxe,
  createHeldBow,
  createHeldHoe,
  createHeldPickaxe,
  createHeldShears,
  createHeldShovel,
  createHeldSword,
  createPlayerAvatarMesh,
  createSingleBlockGeometry,
} from './entities';
import { TextureBundle, createItemCanvasTexture, createTextureBundle } from './textures';
import { ABYSS_CENTER, BiomeType, CHUNK_HEIGHT, CHUNK_SIZE, VoxelHit, VoxelWorld } from './world';
import {
  Language,
  UI_STRINGS,
  getBlockName,
  getMobLabel,
  loadStoredLanguage,
} from '../i18n';

export type GameMode = 'survival' | 'creative';
export type GamePhase = 'title' | 'playing' | 'paused' | 'dead';
export type GraphicsQuality = 'low' | 'medium' | 'high';
export type WeatherMode = 'auto' | 'clear' | 'storm';
export type CameraMode = 'first' | 'third_back' | 'third_front';
export type MilestoneId =
  | 'first_harvest'
  | 'iron_age'
  | 'diamond_finder'
  | 'master_chef'
  | 'beast_tamer'
  | 'architect'
  | 'arcane_scholar'
  | 'abyss_walker'
  | 'dreadlord_slayer'
  | 'village_friend';

export const ALL_MILESTONES: MilestoneId[] = [
  'first_harvest',
  'iron_age',
  'diamond_finder',
  'master_chef',
  'beast_tamer',
  'architect',
  'arcane_scholar',
  'abyss_walker',
  'dreadlord_slayer',
  'village_friend',
];

export interface WorldSaveMeta {
  id: string;
  name: string;
  seed: string;
  mode: GameMode;
  dayCount: number;
  updatedAt: number;
}

export interface Waypoint {
  id: string;
  label: string;
  x: number;
  y: number;
  z: number;
  color: string;
}

export interface MinimapMobDot {
  dx: number;
  dz: number;
  hostile: boolean;
  tamed?: boolean;
  isBoss?: boolean;
}

export interface MinimapData {
  size: number;
  step: number;
  grid: string[];
  playerYaw: number;
  mobs: MinimapMobDot[];
}

export interface ActiveStation {
  type: 'chest' | 'furnace' | 'enchant' | 'brewing' | 'trader';
  key: string;
  slots: (InventorySlot | null)[];
}

export interface DebugTelemetry {
  fps: number;
  frameTimeMs: number;
  heapUsedMB: number | null;
  heapTotalMB: number | null;
  heapLimitMB: number | null;
  loadedChunks: number;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  entities: number;
  exactCoords: { x: number; y: number; z: number };
  chunkCoords: { cx: number; cz: number; lx: number; lz: number };
  yawDeg: number;
  pitchDeg: number;
  speed: number;
  biomeId: BiomeType;
  biomeTemp: number;
  biomeCherry: number;
  terrainHeight: number;
}

export interface HudSnapshot {
  phase: GamePhase;
  mode: GameMode;
  hp: number;
  maxHp: number;
  hunger: number;
  armor: number;
  fireImmune: boolean;
  isFlying: boolean;
  isUnderwater: boolean;
  isCrouching: boolean;
  isNight: boolean;
  cameraMode: CameraMode;
  upgrades: PlayerUpgrades;
  buffs: { speed: number; jump: number; nightVision: number };
  ridingKind: 'boat' | 'stag' | null;
  inAbyss: boolean;
  dayCount: number;
  timeString: string;
  timeOfDay: number; // 0..1
  biome: BiomeType;
  biomeLabel: string;
  weather: WeatherKind;
  weatherLabel: string;
  weatherMode: WeatherMode;
  coords: { x: number; y: number; z: number };
  spawnPoint: { x: number; y: number; z: number };
  hotbar: (InventorySlot | null)[];
  backpack: (InventorySlot | null)[];
  selectedSlot: number;
  storage: Record<number, number>; // total counts for crafting in survival
  targetBlockId: BlockId | null;
  targetBlockName: string | null;
  targetMobLabel: string | null;
  targetInteractHint: string | null;
  facingLabel: string;
  mineProgress: number; // 0..1
  pointerLocked: boolean;
  damageFlash: number; // 0..1
  blocksBroken: number;
  blocksPlaced: number;
  seed: string;
  activeWorldId: string;
  savedWorlds: WorldSaveMeta[];
  lookSensitivity: number;
  touchSprintLock: boolean;
  autoJump: boolean;
  gamepadConnected: boolean;
  gamepadName: string | null;
  renderDistance: number;
  graphicsQuality: GraphicsQuality;
  waypoints: Waypoint[];
  toastMessage: string | null;
  activeStation: ActiveStation | null;
  minimapData: MinimapData;
  debugOpen: boolean;
  debug: DebugTelemetry;
  milestones: MilestoneId[];
}

const LEGACY_SAVE_KEY = 'terralith_world_save_v4';
const LEGACY_WORLDS_INDEX_KEY = 'terralith_worlds_index_v1';
const LEGACY_WORLD_SLOT_PREFIX = 'terralith_world_slot_';
const LEGACY_SENSITIVITY_KEY = 'terralith_sensitivity';
const LEGACY_AUTOJUMP_KEY = 'terralith_autojump';
const WORLDS_INDEX_KEY = 'crystavale_worlds_index_v1';
const WORLD_SLOT_PREFIX = 'crystavale_world_slot_';
const SENSITIVITY_KEY = 'crystavale_sensitivity';
const AUTOJUMP_KEY = 'crystavale_autojump';
const GRAPHICS_QUALITY_KEY = 'crystavale_graphics';
const MINIMAP_SIZE = 25;
const MINIMAP_STEP = 2;

const BIOME_LABELS: Record<BiomeType, string> = {
  meadow: 'Meadow',
  forest: 'Woodland',
  shore: 'Coastal Shore',
  peaks: 'Alpine Peaks',
  desert: 'Sunlit Desert',
  cherry: 'Cherry Grove',
  volcanic: 'Volcanic Caldera',
};

// Scratch objects outside loop (Zero GC)
const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _skySunset = new THREE.Color('#eb8c5b');
const _skyNight = new THREE.Color('#0c1324');
const _fogSunset = new THREE.Color('#e28e6b');
const _fogNight = new THREE.Color('#0e1629');
const _currSky = new THREE.Color();
const _currFog = new THREE.Color();
const _cloudTint = new THREE.Color();
const _cloudNightTint = new THREE.Color('#1e293b');
const _cloudStormTint = new THREE.Color('#5f6f82');
const _sunDayTint = new THREE.Color(0xfff4d6);
const _sunSunsetTint = new THREE.Color(0xff9c5c);
const _sunBiomeTarget = new THREE.Color(0xfff4d6);
const _currSunBiomeTint = new THREE.Color(0xfff4d6);
const _currBiomeSky = new THREE.Color('#78b9ff');
const _currBiomeFog = new THREE.Color('#9cd0ff');
const _currHemiGround = new THREE.Color('#4b5340');
const _stormSkyDay = new THREE.Color('#516478');
const _stormSkyNight = new THREE.Color('#090f1d');
const _snowSkyDay = new THREE.Color('#93a6ba');
const _snowSkyNight = new THREE.Color('#131d2f');
const _stormTarget = new THREE.Color();

const BIOME_PALETTES: Record<
  BiomeType,
  { sky: THREE.Color; fog: THREE.Color; ground: THREE.Color; sun: THREE.Color; fogDensity: number }
> = {
  meadow: {
    sky: new THREE.Color('#78b9ff'),
    fog: new THREE.Color('#9cd0ff'),
    ground: new THREE.Color('#4b5340'),
    sun: new THREE.Color('#fff4d6'),
    fogDensity: 0.0066,
  },
  forest: {
    sky: new THREE.Color('#67a7e0'),
    fog: new THREE.Color('#86bfa6'),
    ground: new THREE.Color('#2f4733'),
    sun: new THREE.Color('#f7edc8'),
    fogDensity: 0.0082,
  },
  shore: {
    sky: new THREE.Color('#73c9ff'),
    fog: new THREE.Color('#a8ddf7'),
    ground: new THREE.Color('#70684c'),
    sun: new THREE.Color('#fff6de'),
    fogDensity: 0.0062,
  },
  peaks: {
    sky: new THREE.Color('#64a2ec'),
    fog: new THREE.Color('#bdd5ee'),
    ground: new THREE.Color('#5a6573'),
    sun: new THREE.Color('#eef5ff'),
    fogDensity: 0.0074,
  },
  desert: {
    sky: new THREE.Color('#76c4f8'),
    fog: new THREE.Color('#e8cf9b'),
    ground: new THREE.Color('#876e43'),
    sun: new THREE.Color('#ffe7a8'),
    fogDensity: 0.0058,
  },
  cherry: {
    sky: new THREE.Color('#8bc5ff'),
    fog: new THREE.Color('#f4cbe0'),
    ground: new THREE.Color('#564b52'),
    sun: new THREE.Color('#fff0ea'),
    fogDensity: 0.0068,
  },
  volcanic: {
    sky: new THREE.Color('#4b4758'),
    fog: new THREE.Color('#5b4644'),
    ground: new THREE.Color('#2f2629'),
    sun: new THREE.Color('#ffbe99'),
    fogDensity: 0.0094,
  },
};

export class VoxelEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;
  private textures: TextureBundle;
  private world!: VoxelWorld;
  private particles: ParticlePool;
  private drops: ItemDropManager;
  private mobs: MobManager;
  private projectiles: ProjectileManager;
  private clouds: CloudLayer;
  private weatherSystem: WeatherSystem;

  // Lighting & Sky
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private heldLight: THREE.PointLight;
  private sunDisc: THREE.Mesh;
  private moonDisc: THREE.Mesh;
  private stars: THREE.Points;

  // Target selection & crack overlay
  private targetBox: THREE.LineSegments;
  private crackMesh: THREE.Mesh;
  private crackMat: THREE.MeshBasicMaterial;

  // First-person held viewmodel & Third-person Avatar
  private viewmodelRoot: THREE.Group;
  private playerAvatar: PlayerAvatarRig;
  private cameraMode: CameraMode = 'first';
  private heldPickaxe: THREE.Group;
  private heldToolMesh: THREE.Group | null = null;
  private heldBlockMesh: THREE.Mesh | null = null;
  private avatarHeldMesh: THREE.Object3D | null = null;
  private heldBlockId: BlockId = BlockId.Air;
  private swingTimer = 0;
  private walkBobPhase = 0;
  private isSprinting = false;
  private isActivelyMining = false;
  private animMoveBlend = 0;
  private animSprintBlend = 0;
  private animMineBlend = 0;
  private animCrouchBlend = 0;
  private animAirBlend = 0;
  private animMiningPhase = 0;
  private animIdlePhase = 0;

  // Game Loop & Timing
  private frameId = 0;
  private lastTime = 0;
  private disposed = false;
  private hitstopTimer = 0;
  private shakeTimer = 0;
  private shakeIntensity = 0;
  private titleOrbitAngle = 0;
  private hudEmitAccum = 0;
  private fluidAccum = 0;
  private minimapAccum = 0;
  private campfireEmberAccum = 0;
  private debugOpen = false;
  private fpsAccum = 0;
  private fpsFrames = 0;
  private currentFps = 60;
  private currentFrameTimeMs = 16.7;

  // State & Multi-world Saves
  private lang: Language = loadStoredLanguage();
  private phase: GamePhase = 'title';
  private mode: GameMode = 'survival';
  private renderDistance = 6;
  private graphicsQuality: GraphicsQuality = 'high';
  private lookSensitivity = 1.0;
  private activeWorldId = 'world-1';
  private savedWorlds: WorldSaveMeta[] = [];
  private timeOfDay = 0.28; // morning-noon
  private dayCount = 1;
  private blocksBroken = 0;
  private blocksPlaced = 0;

  // Biome & Dynamic Weather
  private currentBiome: BiomeType = 'meadow';
  private weatherMode: WeatherMode = 'auto';
  private targetStorm = 0;
  private weatherIntensity = 0;
  private weatherTimer = 38;
  private currentFogDensity = 0.0066;

  // Player Physics, Upgrades, Potions, Riding & Portal State
  private playerPos = new THREE.Vector3(8, 30, 8);
  private spawnPoint = { x: 8.5, y: 31, z: 8.5 };
  private playerVel = new THREE.Vector3();
  private yaw = 0;
  private pitch = -0.1;
  private onGround = false;
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private lastSpacePress = 0;
  private isFlying = false;
  private isUnderwater = false;
  private isCrouching = false;
  private eyeHeight = 1.54;
  private landingDip = 0;
  private stepDistAccum = 0;
  private hp = 20;
  private maxHp = 20;
  private hunger = 20;
  private damageFlash = 0;
  private regenAccum = 0;
  private hungerDrainAccum = 0;
  private hazardCooldown = 0;
  private upgrades: PlayerUpgrades = { efficiency: 0, sharpness: 0, protection: 0, fortune: 0 };
  private buffs = { speed: 0, jump: 0, nightVision: 0 };
  private activeExplosives: { x: number; y: number; z: number; timer: number }[] = [];
  private pressedPlates = new Map<string, number>();
  private ridingState: {
    kind: 'boat' | 'stag';
    x: number;
    y: number;
    z: number;
    yaw: number;
    mob?: MobEntity;
    mesh?: THREE.Group;
  } | null = null;
  private inAbyss = false;
  private prePortalPos: { x: number; y: number; z: number } | null = null;
  private portalCooldown = 0;
  private camTargetVec = new THREE.Vector3();
  private camDirVec = new THREE.Vector3();

  // Inventory, Backpack, Chests, Waypoints, Notifications
  private hotbar: (InventorySlot | null)[] = new Array(9).fill(null);
  private backpack: (InventorySlot | null)[] = new Array(18).fill(null);
  // Snapshot of the survival kit taken when temporarily switching to creative,
  // so creative stacks (99x) never leak back into survival.
  private savedSurvivalInv: { hotbar: (InventorySlot | null)[]; backpack: (InventorySlot | null)[] } | null =
    null;
  private saveErrorNotified = false;
  private autosaveAccum = 0;
  private selectedSlot = 0;
  private storage = new Map<BlockId, number>();
  private chests = new Map<string, (InventorySlot | null)[]>();
  private activeStation: ActiveStation | null = null;
  private waypoints: Waypoint[] = [];
  private milestones = new Set<MilestoneId>();
  private toastMessage: string | null = null;
  private toastTimer = 0;
  private minimapData: MinimapData = {
    size: MINIMAP_SIZE,
    step: MINIMAP_STEP,
    grid: new Array(MINIMAP_SIZE * MINIMAP_SIZE).fill('#374151'),
    playerYaw: 0,
    mobs: [],
  };

  // Mining & Placement
  private currentHit: VoxelHit | null = null;
  private targetMobLabel: string | null = null;
  private targetInteractHint: string | null = null;
  private miningBlockKey = '';
  private miningProgress = 0;
  private mineCooldown = 0;
  private placeCooldown = 0;

  // Input
  private heldKeys = new Set<string>();
  private lastWPress = 0;
  private wDoubleTapSprint = false;
  private autoJump = false;
  private mouseLeftHeld = false;
  private mouseRightHeld = false;
  private draggingLook = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private pointerLocked = false;
  private touchMoveX = 0;
  private touchMoveY = 0;
  private touchSprint = false;
  private touchSprintLock = false;
  private touchJumpHeld = false;
  private touchCrouch = false;
  private touchDescendHeld = false;
  private touchMineHeld = false;
  private touchPlaceHeld = false;
  private lookTouchId: number | null = null;
  private lastTouchLookX = 0;
  private lastTouchLookY = 0;

  // Gamepad State (Zero-GC fixed-size button history)
  private gamepadConnected = false;
  private gamepadName: string | null = null;
  private gamepadMoveX = 0;
  private gamepadMoveY = 0;
  private gamepadSprintLock = false;
  private gamepadJumpHeld = false;
  private gamepadCrouchHeld = false;
  private gamepadMineHeld = false;
  private gamepadPlaceHeld = false;
  private lastGamepadJumpPress = 0;
  private prevGamepadButtons: boolean[] = new Array(17).fill(false);

  private onHudUpdate: (snap: HudSnapshot) => void;
  private onOpenInventory: () => void;
  private onTogglePause: () => void;

  private worldMaterials: {
    opaque: THREE.MeshStandardMaterial;
    water: THREE.MeshStandardMaterial;
    glass: THREE.MeshStandardMaterial;
    emissive: THREE.MeshStandardMaterial;
  };

  constructor(
    container: HTMLElement,
    callbacks: {
      onHudUpdate: (snap: HudSnapshot) => void;
      onOpenInventory: () => void;
      onTogglePause: () => void;
    }
  ) {
    this.container = container;
    this.onHudUpdate = callbacks.onHudUpdate;
    this.onOpenInventory = callbacks.onOpenInventory;
    this.onTogglePause = callbacks.onTogglePause;

    this.isSoftwareGl = (() => {
      try {
        const gl = document.createElement('canvas').getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    const isMobileTouch =
      typeof window !== 'undefined' &&
      ('ontouchstart' in window ||
        navigator.maxTouchPoints > 0 ||
        window.matchMedia?.('(pointer: coarse)').matches === true);

    this.graphicsQuality = (() => {
      try {
        const stored = localStorage.getItem(GRAPHICS_QUALITY_KEY);
        if (stored === 'low' || stored === 'medium' || stored === 'high') {
          return stored;
        }
      } catch {
        // ignore storage errors
      }
      if (this.isSoftwareGl) return 'low';
      return isMobileTouch ? 'medium' : 'high';
    })();

    this.renderDistance =
      this.isSoftwareGl || this.graphicsQuality === 'low'
        ? Math.min(this.isSoftwareGl ? 3 : 4, 4)
        : isMobileTouch
          ? 4
          : 6;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.touchAction = 'none';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = _currBiomeSky.clone();
    this.scene.fog = new THREE.FogExp2(_currBiomeFog.getHex(), 0.0066);

    const aspect = (container.clientWidth || window.innerWidth) / (container.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(72, aspect, 0.1, 420);
    this.scene.add(this.camera);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.45;
    pmrem.dispose();

    this.hemiLight = new THREE.HemisphereLight(0xcbe8ff, 0x4b5340, 0.82);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff4d6, 1.85);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    const d = 46;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 200;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.025;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);
    this.applyGraphicsQuality(this.graphicsQuality, false);

    this.heldLight = new THREE.PointLight(0xffb85c, 0, 18, 1.6);
    this.heldLight.position.set(0.3, -0.1, -0.4);
    this.camera.add(this.heldLight);

    this.sunDisc = new THREE.Mesh(
      new THREE.BoxGeometry(10, 10, 2),
      new THREE.MeshBasicMaterial({ color: 0xfff3b0, fog: false })
    );
    this.scene.add(this.sunDisc);

    this.moonDisc = new THREE.Mesh(
      new THREE.BoxGeometry(8, 8, 2),
      new THREE.MeshBasicMaterial({ color: 0xe2e8f0, fog: false })
    );
    this.scene.add(this.moonDisc);

    const starCount = 260;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.48;
      const r = 150;
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPos[i * 3 + 1] = r * Math.cos(phi);
      starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    this.stars = new THREE.Points(
      starGeo,
      new THREE.PointsMaterial({ color: 0xf8fafc, size: 1.1, transparent: true, opacity: 0, fog: false })
    );
    this.scene.add(this.stars);

    this.textures = createTextureBundle(this.renderer);
    this.worldMaterials = {
      opaque: new THREE.MeshStandardMaterial({
        map: this.textures.atlasTexture,
        vertexColors: true,
        roughness: 0.88,
        metalness: 0.04,
        alphaTest: 0.45,
      }),
      water: new THREE.MeshStandardMaterial({
        map: this.textures.atlasTexture,
        vertexColors: true,
        roughness: 0.12,
        metalness: 0.15,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
      }),
      glass: new THREE.MeshStandardMaterial({
        map: this.textures.atlasTexture,
        vertexColors: true,
        roughness: 0.1,
        metalness: 0.1,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      }),
      emissive: new THREE.MeshStandardMaterial({
        map: this.textures.atlasTexture,
        emissiveMap: this.textures.atlasTexture,
        emissive: new THREE.Color(0xffcc66),
        emissiveIntensity: 1.15,
        vertexColors: true,
        alphaTest: 0.45,
        roughness: 0.4,
        metalness: 0.1,
      }),
    };

    const edgeGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.006, 1.006, 1.006));
    this.targetBox = new THREE.LineSegments(
      edgeGeo,
      new THREE.LineBasicMaterial({ color: 0x0f172a, transparent: true, opacity: 0.72 })
    );
    this.targetBox.visible = false;
    this.scene.add(this.targetBox);

    this.crackMat = new THREE.MeshBasicMaterial({
      map: this.textures.crackTextures[0],
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.crackMesh = new THREE.Mesh(new THREE.BoxGeometry(1.004, 1.004, 1.004), this.crackMat);
    this.crackMesh.visible = false;
    this.scene.add(this.crackMesh);

    this.viewmodelRoot = new THREE.Group();
    this.viewmodelRoot.position.set(0.42, -0.34, -0.58);
    this.heldPickaxe = createHeldPickaxe();
    this.heldPickaxe.rotation.set(0.25, -0.55, 0.25);
    this.viewmodelRoot.add(this.heldPickaxe);
    this.camera.add(this.viewmodelRoot);

    this.playerAvatar = createPlayerAvatarMesh();
    this.playerAvatar.group.visible = false;
    this.scene.add(this.playerAvatar.group);

    this.particles = new ParticlePool(this.scene, 180);
    this.drops = new ItemDropManager(this.scene, this.textures.atlasTexture);
    this.mobs = new MobManager(this.scene);
    this.projectiles = new ProjectileManager(this.scene);
    this.clouds = new CloudLayer(this.scene, 52);
    this.weatherSystem = new WeatherSystem(this.scene);

    try {
      const savedSens = Number(
        localStorage.getItem(SENSITIVITY_KEY) ?? localStorage.getItem(LEGACY_SENSITIVITY_KEY)
      );
      if (Number.isFinite(savedSens) && savedSens >= 0.4 && savedSens <= 2.2) {
        this.lookSensitivity = savedSens;
      }
      const savedAutoJump =
        localStorage.getItem(AUTOJUMP_KEY) ?? localStorage.getItem(LEGACY_AUTOJUMP_KEY);
      if (savedAutoJump === 'true') {
        this.autoJump = true;
      } else if (savedAutoJump === 'false') {
        this.autoJump = false;
      } else {
        this.autoJump =
          typeof window !== 'undefined' &&
          ('ontouchstart' in window || navigator.maxTouchPoints > 0);
      }
    } catch {
      // ignore
    }

    this.initWorldFromSaveOrDefault();
    this.bindEvents();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.lastTime = performance.now();
    this.updateMinimapSnapshot();
    this.emitHud();
    this.startLoop();
  }

  private readWorldsIndex(): WorldSaveMeta[] {
    try {
      const raw =
        localStorage.getItem(WORLDS_INDEX_KEY) ?? localStorage.getItem(LEGACY_WORLDS_INDEX_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return parsed
            .filter((w) => w && typeof w.id === 'string' && w.id.length > 0)
            .map((w) => ({
              ...w,
              name: typeof w.name === 'string' && w.name.trim() ? w.name : 'World',
              seed: typeof w.seed === 'string' && w.seed ? w.seed : 'crystavale-valley',
              mode: w.mode === 'creative' ? 'creative' : 'survival',
              dayCount: Number.isFinite(w.dayCount) ? w.dayCount : 1,
              updatedAt: Number.isFinite(w.updatedAt) ? w.updatedAt : 0,
            }));
        }
      }
    } catch {
      // ignore
    }
    return [];
  }

  private writeWorldsIndex(list: WorldSaveMeta[]) {
    this.savedWorlds = list;
    try {
      localStorage.setItem(WORLDS_INDEX_KEY, JSON.stringify(list));
    } catch (err) {
      console.error('World index save failed', err);
      if (!this.saveErrorNotified && !this.disposed) {
        this.saveErrorNotified = true;
        this.showToast(UI_STRINGS[this.lang].saveFailed);
      }
    }
  }

  private initWorldFromSaveOrDefault() {
    let index = this.readWorldsIndex();
    // Migrate legacy single-world save seamlessly
    if (index.length === 0) {
      let legacyRaw: string | null = null;
      try {
        legacyRaw = localStorage.getItem(LEGACY_SAVE_KEY);
      } catch {
        legacyRaw = null;
      }
      if (legacyRaw) {
        try {
          const parsed = JSON.parse(legacyRaw);
          const id = 'world-1';
          localStorage.setItem(WORLD_SLOT_PREFIX + id, legacyRaw);
          index = [
            {
              id,
              name: 'Valley World',
              seed: parsed?.seed || 'crystavale-valley',
              mode: parsed?.player?.mode || 'survival',
              dayCount: parsed?.player?.dayCount || 1,
              updatedAt: Date.now(),
            },
          ];
          this.writeWorldsIndex(index);
        } catch {
          index = [];
        }
      }
    }

    if (index.length === 0) {
      index = [
        {
          id: 'world-1',
          name: 'Valley World',
          seed: 'crystavale-valley',
          mode: 'survival',
          dayCount: 1,
          updatedAt: Date.now(),
        },
      ];
      this.writeWorldsIndex(index);
    }

    // Pick most recently updated world
    const sorted = [...index].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    this.savedWorlds = index;
    this.activeWorldId = sorted[0].id;
    this.applyWorldSlotData(this.activeWorldId, sorted[0]);
  }

  private applyWorldSlotData(worldId: string, meta?: WorldSaveMeta) {
    let seed = meta?.seed || 'crystavale-valley';
    let savedEdits: Record<string, number> | null = null;
    let savedFluids: { sources?: unknown; levels?: unknown } | null = null;
    let savedFacing: Record<string, number> | null = null;
    let savedChests: Record<string, (InventorySlot | null)[]> | null = null;
    let savedWaypoints: Waypoint[] | null = null;
    let savedSpawn: { x: number; y: number; z: number } | null = null;
    let savedUpgrades: Partial<PlayerUpgrades> | null = null;
    let savedInAbyss = false;
    let savedPrePortal: { x: number; y: number; z: number } | null = null;
    let savedMilestones: MilestoneId[] | null = null;
    let savedSurvivalInv: {
      hotbar: (InventorySlot | null)[];
      backpack: (InventorySlot | null)[];
    } | null = null;
    let savedPlayer: {
      x: number;
      y: number;
      z: number;
      yaw?: number;
      pitch?: number;
      mode: GameMode;
      hotbar: (InventorySlot | null)[];
      backpack?: (InventorySlot | null)[];
      timeOfDay?: number;
      dayCount?: number;
      hp?: number;
      hunger?: number;
      blocksBroken?: number;
      blocksPlaced?: number;
      selectedSlot?: number;
      weatherMode?: WeatherMode;
    } | null = null;

    try {
      const raw =
        localStorage.getItem(WORLD_SLOT_PREFIX + worldId) ??
        localStorage.getItem(LEGACY_WORLD_SLOT_PREFIX + worldId);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.seed) seed = parsed.seed;
        if (parsed?.edits) savedEdits = parsed.edits;
        if (parsed?.fluids) savedFluids = parsed.fluids;
        if (parsed?.facing) savedFacing = parsed.facing;
        if (parsed?.chests) savedChests = parsed.chests;
        if (Array.isArray(parsed?.waypoints)) savedWaypoints = parsed.waypoints;
        if (parsed?.spawnPoint) savedSpawn = parsed.spawnPoint;
        if (parsed?.upgrades) savedUpgrades = parsed.upgrades;
        if (typeof parsed?.inAbyss === 'boolean') savedInAbyss = parsed.inAbyss;
        if (parsed?.prePortalPos) savedPrePortal = parsed.prePortalPos;
        if (Array.isArray(parsed?.milestones)) savedMilestones = parsed.milestones;
        if (parsed?.survivalInventory && Array.isArray(parsed.survivalInventory.hotbar) && Array.isArray(parsed.survivalInventory.backpack)) {
          savedSurvivalInv = {
            hotbar: Array.from({ length: 9 }, (_, i) => this.sanitizeSlot(parsed.survivalInventory.hotbar[i])),
            backpack: Array.from({ length: 18 }, (_, i) => this.sanitizeSlot(parsed.survivalInventory.backpack[i])),
          };
        }
        if (parsed?.player) savedPlayer = parsed.player;
      }
    } catch {
      // ignore invalid storage
    }

    if (this.world) this.world.dispose();
    this.dismountRiding(true, false);
    this.activeExplosives = [];
    this.pressedPlates.clear();
    this.buffs = { speed: 0, jump: 0, nightVision: 0 };
    this.portalCooldown = 0;
    this.regenAccum = 0;
    this.hungerDrainAccum = 0;
    this.hazardCooldown = 0;
    this.wDoubleTapSprint = false;
    this.lastWPress = 0;
    this.animMoveBlend = 0;
    this.animSprintBlend = 0;
    this.animMineBlend = 0;
    this.stepDistAccum = 0;
    this.landingDip = 0;
    this.mobs.clear();
    this.drops.clear();
    this.particles.clear();
    this.projectiles.clear();
    this.chests.clear();
    this.activeStation = null;
    this.savedSurvivalInv = savedSurvivalInv;
    this.autosaveAccum = 0;

    this.world = new VoxelWorld(seed, this.worldMaterials, this.scene);
    if (savedFacing) {
      this.world.importFacing(savedFacing);
    }
    if (savedEdits) {
      this.world.importEdits(savedEdits);
    }
    this.world.importFluids(savedFluids);

    // Warm up around target player position first so terrain exists before physics or surface checks
    const warmupX =
      savedPlayer && Number.isFinite(savedPlayer.x)
        ? savedPlayer.x
        : savedSpawn && Number.isFinite(savedSpawn.x)
          ? savedSpawn.x
          : 8;
    const warmupZ =
      savedPlayer && Number.isFinite(savedPlayer.z)
        ? savedPlayer.z
        : savedSpawn && Number.isFinite(savedSpawn.z)
          ? savedSpawn.z
          : 8;
    this.world.warmupAround(warmupX, warmupZ, 3);

    if (savedChests && typeof savedChests === 'object') {
      for (const [k, slots] of Object.entries(savedChests)) {
        if (Array.isArray(slots)) {
          this.chests.set(k, Array.from({ length: 18 }, (_, i) => slots[i] ?? null));
        }
      }
    }

    if (savedSpawn && Number.isFinite(savedSpawn.x) && Number.isFinite(savedSpawn.y) && Number.isFinite(savedSpawn.z)) {
      this.spawnPoint = { x: savedSpawn.x, y: savedSpawn.y, z: savedSpawn.z };
    } else {
      const defaultSpawnY = this.world.getSurfaceHeight(8, 8) + 0.5;
      this.spawnPoint = { x: 8.5, y: defaultSpawnY, z: 8.5 };
    }

    if (savedWaypoints && savedWaypoints.length > 0) {
      this.waypoints = savedWaypoints;
    } else {
      this.waypoints = [
        {
          id: 'camp',
          label: UI_STRINGS[this.lang].baseCamp,
          x: Math.round(this.spawnPoint.x),
          y: Math.round(this.spawnPoint.y),
          z: Math.round(this.spawnPoint.z),
          color: '#facc15',
        },
      ];
    }

    this.hp = this.maxHp;
    this.hunger = 20;
    this.blocksBroken = 0;
    this.blocksPlaced = 0;
    this.dayCount = 1;
    this.timeOfDay = 0.28;
    this.selectedSlot = 0;
    this.weatherMode = 'auto';
    this.targetStorm = 0;
    this.weatherIntensity = 0;
    this.isFlying = false;
    this.isCrouching = false;
    this.touchCrouch = false;
    this.yaw = 0;
    this.pitch = -0.1;
    this.miningProgress = 0;
    this.miningBlockKey = '';
    this.currentHit = null;
    this.targetMobLabel = null;
    this.targetInteractHint = null;
    this.crackMesh.visible = false;
    this.targetBox.visible = false;
    this.damageFlash = 0;
    this.isUnderwater = false;
    this.lastSpacePress = 0;
    this.playerVel.set(0, 0, 0);
    this.upgrades = {
      efficiency: Math.max(0, Math.min(3, Math.floor(savedUpgrades?.efficiency ?? 0))),
      sharpness: Math.max(0, Math.min(3, Math.floor(savedUpgrades?.sharpness ?? 0))),
      protection: Math.max(0, Math.min(3, Math.floor(savedUpgrades?.protection ?? 0))),
      fortune: Math.max(0, Math.min(3, Math.floor(savedUpgrades?.fortune ?? 0))),
    };
    this.inAbyss = savedInAbyss;
    this.milestones.clear();
    if (savedMilestones) {
      for (const m of savedMilestones) {
        if (ALL_MILESTONES.includes(m)) this.milestones.add(m);
      }
    }
    this.prePortalPos =
      savedPrePortal &&
      Number.isFinite(savedPrePortal.x) &&
      Number.isFinite(savedPrePortal.y) &&
      Number.isFinite(savedPrePortal.z)
        ? { x: savedPrePortal.x, y: savedPrePortal.y, z: savedPrePortal.z }
        : null;

    if (savedPlayer && Number.isFinite(savedPlayer.x) && Number.isFinite(savedPlayer.y) && Number.isFinite(savedPlayer.z)) {
      this.mode = savedPlayer.mode || meta?.mode || 'survival';
      this.isFlying = this.mode === 'creative';
      this.playerPos.set(savedPlayer.x, savedPlayer.y, savedPlayer.z);
      if (this.collidesAt(this.playerPos.x, this.playerPos.y, this.playerPos.z, 1.74)) {
        if (!this.collidesAt(this.playerPos.x, this.playerPos.y + 1, this.playerPos.z, 1.74)) {
          this.playerPos.y += 1;
        } else if (this.inAbyss) {
          this.playerPos.set(ABYSS_CENTER.x + 0.5, 74.2, ABYSS_CENTER.z + 9.0);
        } else {
          this.playerPos.y = this.world.getSurfaceHeight(this.playerPos.x, this.playerPos.z) + 0.5;
        }
      }
      if (typeof savedPlayer.yaw === 'number' && Number.isFinite(savedPlayer.yaw)) {
        this.yaw = savedPlayer.yaw;
      }
      if (typeof savedPlayer.pitch === 'number' && Number.isFinite(savedPlayer.pitch)) {
        this.pitch = Math.max(-Math.PI / 2 + 0.04, Math.min(Math.PI / 2 - 0.04, savedPlayer.pitch));
      }
      const rawBar = savedPlayer.hotbar?.slice(0, 9) || [];
      this.hotbar = Array.from({ length: 9 }, (_, i) => this.sanitizeSlot(rawBar[i]));
      const rawPack = savedPlayer.backpack?.slice(0, 18) || [];
      this.backpack = Array.from({ length: 18 }, (_, i) => this.sanitizeSlot(rawPack[i]));
      this.syncStorageFromInventory();
      if (typeof savedPlayer.timeOfDay === 'number' && Number.isFinite(savedPlayer.timeOfDay)) {
        this.timeOfDay = ((savedPlayer.timeOfDay % 1) + 1) % 1;
      }
      if (typeof savedPlayer.dayCount === 'number' && savedPlayer.dayCount >= 1) {
        this.dayCount = Math.floor(savedPlayer.dayCount);
      }
      if (typeof savedPlayer.hp === 'number' && Number.isFinite(savedPlayer.hp)) {
        this.hp = Math.max(1, Math.min(this.maxHp, savedPlayer.hp));
      }
      if (typeof savedPlayer.hunger === 'number' && Number.isFinite(savedPlayer.hunger)) {
        this.hunger = Math.max(0, Math.min(20, savedPlayer.hunger));
      }
      if (typeof savedPlayer.blocksBroken === 'number') this.blocksBroken = Math.max(0, savedPlayer.blocksBroken);
      if (typeof savedPlayer.blocksPlaced === 'number') this.blocksPlaced = Math.max(0, savedPlayer.blocksPlaced);
      if (typeof savedPlayer.selectedSlot === 'number') {
        this.selectedSlot = Math.max(0, Math.min(8, Math.floor(savedPlayer.selectedSlot)));
      }
      if (savedPlayer.weatherMode === 'auto' || savedPlayer.weatherMode === 'clear' || savedPlayer.weatherMode === 'storm') {
        this.weatherMode = savedPlayer.weatherMode;
        this.targetStorm = savedPlayer.weatherMode === 'storm' ? 1 : 0;
        this.weatherIntensity = this.targetStorm;
      }
    } else {
      const startMode = meta?.mode || 'survival';
      this.mode = startMode;
      this.isFlying = startMode === 'creative';
      this.resetInventoryForMode(startMode);
      this.playerPos.set(this.spawnPoint.x, this.spawnPoint.y, this.spawnPoint.z);
    }

    this.currentBiome = this.world.getBiomeAt(this.playerPos.x, this.playerPos.z);
    this.mobs.spawnInitialFauna(this.world, this.playerPos.x, this.playerPos.z);
    this.syncHeldItemMesh();
    this.syncCameraVisibility();
  }

  private resetInventoryForMode(mode: GameMode) {
    this.storage.clear();
    this.backpack = new Array(18).fill(null);
    if (mode === 'creative') {
      const defaults = [
        BlockId.Grass,
        BlockId.Stone,
        BlockId.OakPlanks,
        BlockId.Torch,
        BlockId.StoneSlab,
        BlockId.DoorClosed,
        BlockId.Glass,
        BlockId.Bow,
        BlockId.CrystalSword,
      ];
      this.hotbar = defaults.map((id) => ({ blockId: id, count: 99 }));
    } else {
      this.hotbar = [
        { blockId: BlockId.WoodPickaxe, count: 1 },
        { blockId: BlockId.OakPlanks, count: 12 },
        { blockId: BlockId.Cobblestone, count: 8 },
        { blockId: BlockId.Torch, count: 6 },
        { blockId: BlockId.Apple, count: 4 },
        null,
        null,
        null,
        null,
      ];
      this.syncStorageFromInventory();
    }
  }

  private syncStorageFromInventory() {
    this.storage.clear();
    for (const slot of this.hotbar) {
      if (slot && slot.count > 0) {
        this.storage.set(slot.blockId, (this.storage.get(slot.blockId) || 0) + slot.count);
      }
    }
    for (const slot of this.backpack) {
      if (slot && slot.count > 0) {
        this.storage.set(slot.blockId, (this.storage.get(slot.blockId) || 0) + slot.count);
      }
    }
  }

  private showToast(msg: string) {
    this.toastMessage = msg;
    this.toastTimer = 3.0;
    this.emitHud();
  }

  private getArmorValue(): number {
    if (this.mode === 'creative') return 8;
    const ironArmor = (this.storage.get(BlockId.IronArmor) || 0) > 0 ? 8 : 0;
    const charmArmor = (this.storage.get(BlockId.FireCharm) || 0) > 0 ? 2 : 0;
    return Math.min(10, ironArmor + charmArmor);
  }

  private hasFireImmunity(): boolean {
    return this.mode === 'creative' || (this.storage.get(BlockId.FireCharm) || 0) > 0;
  }

  saveWorld() {
    try {
      const chestsObj: Record<string, (InventorySlot | null)[]> = {};
      this.chests.forEach((v, k) => {
        chestsObj[k] = v;
      });
      const payload = {
        seed: this.world.getSeed(),
        edits: this.world.exportEdits(),
        fluids: this.world.exportFluids(),
        facing: this.world.exportFacing(),
        chests: chestsObj,
        waypoints: this.waypoints,
        spawnPoint: this.spawnPoint,
        upgrades: this.upgrades,
        inAbyss: this.inAbyss,
        prePortalPos: this.prePortalPos,
        milestones: Array.from(this.milestones),
        survivalInventory: this.savedSurvivalInv,
        player: {
          x: this.playerPos.x,
          y: this.playerPos.y,
          z: this.playerPos.z,
          yaw: this.yaw,
          pitch: this.pitch,
          mode: this.mode,
          hotbar: this.hotbar,
          backpack: this.backpack,
          timeOfDay: this.timeOfDay,
          dayCount: this.dayCount,
          hp: this.hp,
          hunger: this.hunger,
          blocksBroken: this.blocksBroken,
          blocksPlaced: this.blocksPlaced,
          selectedSlot: this.selectedSlot,
          weatherMode: this.weatherMode,
        },
      };
      localStorage.setItem(WORLD_SLOT_PREFIX + this.activeWorldId, JSON.stringify(payload));
      this.saveErrorNotified = false;
      const existing = this.savedWorlds.find((w) => w.id === this.activeWorldId);
      const updated: WorldSaveMeta = {
        id: this.activeWorldId,
        name: existing?.name || 'Valley World',
        seed: this.world.getSeed(),
        mode: this.mode,
        dayCount: this.dayCount,
        updatedAt: Date.now(),
      };
      const nextList = existing
        ? this.savedWorlds.map((w) => (w.id === this.activeWorldId ? updated : w))
        : [...this.savedWorlds, updated];
      this.writeWorldsIndex(nextList);
    } catch (err) {
      console.error('World save failed', err);
      if (!this.saveErrorNotified && !this.disposed) {
        this.saveErrorNotified = true;
        this.showToast(UI_STRINGS[this.lang].saveFailed);
      }
    }
  }

  loadWorldSlot(worldId: string) {
    if (worldId === this.activeWorldId) return;
    if (!this.savedWorlds.some((w) => w.id === worldId)) return;
    this.saveWorld();
    this.activeWorldId = worldId;
    const meta = this.savedWorlds.find((w) => w.id === worldId);
    this.applyWorldSlotData(worldId, meta);
    if (this.phase === 'dead') {
      this.phase = 'paused';
    }
    this.toastMessage = null;
    this.toastTimer = 0;
    this.updateMinimapSnapshot();
    this.emitHud();
  }

  createWorldSlot(name: string, seedStr: string, mode: GameMode) {
    this.saveWorld();
    const id = `world-${Date.now()}`;
    const cleanSeed = seedStr.trim() || `world-${Math.floor(Math.random() * 99999)}`;
    const cleanName = name.trim() || `World ${this.savedWorlds.length + 1}`;
    const meta: WorldSaveMeta = {
      id,
      name: cleanName,
      seed: cleanSeed,
      mode,
      dayCount: 1,
      updatedAt: Date.now(),
    };
    this.writeWorldsIndex([...this.savedWorlds, meta]);
    this.activeWorldId = id;
    this.applyWorldSlotData(id, meta);
    if (this.phase === 'dead') {
      this.phase = 'paused';
    }
    this.saveWorld();
    this.updateMinimapSnapshot();
    this.emitHud();
  }

  renameWorldSlot(worldId: string, newName: string) {
    const trimmed = newName.trim();
    if (!trimmed) return;
    const nextList = this.savedWorlds.map((w) => (w.id === worldId ? { ...w, name: trimmed } : w));
    this.writeWorldsIndex(nextList);
    this.emitHud();
  }

  deleteWorldSlot(worldId: string) {
    if (this.savedWorlds.length <= 1) return;
    try {
      localStorage.removeItem(WORLD_SLOT_PREFIX + worldId);
    } catch {
      // ignore
    }
    const nextList = this.savedWorlds.filter((w) => w.id !== worldId);
    this.writeWorldsIndex(nextList);
    if (this.activeWorldId === worldId && nextList.length > 0) {
      this.activeWorldId = nextList[0].id;
      this.applyWorldSlotData(this.activeWorldId, nextList[0]);
      if (this.phase === 'dead') {
        this.phase = 'paused';
      }
      this.updateMinimapSnapshot();
    }
    this.emitHud();
  }

  newWorld(seedStr: string, mode: GameMode) {
    const cleanSeed = seedStr.trim() || `world-${Math.floor(Math.random() * 99999)}`;
    this.world.dispose();
    this.mobs.clear();
    this.drops.clear();
    this.particles.clear();
    this.projectiles.clear();
    this.chests.clear();
    this.activeStation = null;
    this.savedSurvivalInv = null;
    this.autosaveAccum = 0;
    try {
      localStorage.removeItem(WORLD_SLOT_PREFIX + this.activeWorldId);
    } catch {
      // ignore
    }

    this.mode = mode;
    this.isFlying = mode === 'creative';
    this.hp = this.maxHp;
    this.hunger = 20;
    this.blocksBroken = 0;
    this.blocksPlaced = 0;
    this.dayCount = 1;
    this.timeOfDay = 0.28;
    this.yaw = 0;
    this.pitch = -0.1;
    this.isUnderwater = false;
    this.isCrouching = false;
    this.damageFlash = 0;
    this.toastMessage = null;
    this.toastTimer = 0;
    this.miningProgress = 0;
    this.miningBlockKey = '';
    this.currentHit = null;
    this.crackMesh.visible = false;
    this.targetBox.visible = false;
    this.selectedSlot = 0;
    this.weatherMode = 'auto';
    this.targetStorm = 0;
    this.weatherIntensity = 0;
    this.weatherTimer = 38;
    this.dismountRiding(true);
    this.activeExplosives = [];
    this.pressedPlates.clear();
    this.upgrades = { efficiency: 0, sharpness: 0, protection: 0, fortune: 0 };
    this.buffs = { speed: 0, jump: 0, nightVision: 0 };
    this.milestones.clear();
    this.inAbyss = false;
    this.prePortalPos = null;
    this.portalCooldown = 0;
    this.regenAccum = 0;
    this.hungerDrainAccum = 0;
    this.hazardCooldown = 0;
    this.wDoubleTapSprint = false;
    this.lastWPress = 0;
    this.animMoveBlend = 0;
    this.animSprintBlend = 0;
    this.animMineBlend = 0;
    this.stepDistAccum = 0;
    this.landingDip = 0;

    this.world = new VoxelWorld(cleanSeed, this.worldMaterials, this.scene);
    this.world.warmupAround(8, 8, 4);
    const spawnY = this.world.getSurfaceHeight(8, 8) + 0.5;
    this.spawnPoint = { x: 8.5, y: spawnY, z: 8.5 };
    this.playerPos.set(this.spawnPoint.x, this.spawnPoint.y, this.spawnPoint.z);
    this.playerVel.set(0, 0, 0);
    this.waypoints = [
      {
        id: 'camp',
        label: UI_STRINGS[this.lang].baseCamp,
        x: Math.round(this.spawnPoint.x),
        y: Math.round(this.spawnPoint.y),
        z: Math.round(this.spawnPoint.z),
        color: '#facc15',
      },
    ];
    this.currentBiome = this.world.getBiomeAt(this.playerPos.x, this.playerPos.z);
    this.resetInventoryForMode(mode);
    this.mobs.spawnInitialFauna(this.world, this.playerPos.x, this.playerPos.z);
    this.syncHeldItemMesh();
    this.syncCameraVisibility();
    this.updateMinimapSnapshot();
    this.saveWorld();
    this.emitHud();
  }

  private syncCameraVisibility() {
    const isFirst = this.cameraMode === 'first';
    this.viewmodelRoot.visible = isFirst && this.phase === 'playing';
    this.playerAvatar.group.visible = !isFirst && this.phase !== 'title';
  }

  private getPlayerAimRay(origin: THREE.Vector3, dir: THREE.Vector3) {
    if (this.cameraMode === 'first') {
      this.camera.getWorldPosition(origin);
      this.camera.getWorldDirection(dir);
      return;
    }
    const eyeY = this.playerPos.y + this.eyeHeight - this.landingDip;
    origin.set(this.playerPos.x, eyeY, this.playerPos.z);
    const cosP = Math.cos(this.pitch);
    dir.set(-Math.sin(this.yaw) * cosP, Math.sin(this.pitch), -Math.cos(this.yaw) * cosP).normalize();
  }

  startGame(mode: GameMode, startPaused = false) {
    if (this.mode !== mode) {
      this.setMode(mode);
    }
    this.phase = startPaused ? 'paused' : 'playing';
    this.syncCameraVisibility();
    if (!startPaused) {
      this.requestLock();
    }
    this.emitHud();
  }

  resumeGame() {
    this.activeStation = null;
    this.phase = 'playing';
    this.syncCameraVisibility();
    this.requestLock();
    this.emitHud();
  }

  setGraphicsQuality(quality: GraphicsQuality) {
    this.graphicsQuality = quality;
    try {
      localStorage.setItem(GRAPHICS_QUALITY_KEY, quality);
    } catch {
      // ignore storage errors
    }
    this.applyGraphicsQuality(quality, true);
    this.emitHud();
  }

  private applyGraphicsQuality(quality: GraphicsQuality, adjustRenderDistance: boolean) {
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    let targetShadowSize = 2048;
    let enableShadows = !this.isSoftwareGl;

    if (quality === 'low') {
      this.renderer.setPixelRatio(1);
      enableShadows = false;
      if (adjustRenderDistance && this.renderDistance > 4) {
        this.renderDistance = 4;
      }
    } else if (quality === 'medium') {
      this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(dpr, 1.5));
      targetShadowSize = 1024;
    } else {
      this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(dpr, 2));
      targetShadowSize = 2048;
    }

    this.renderer.shadowMap.enabled = enableShadows;
    this.sunLight.castShadow = enableShadows;

    if (!enableShadows) {
      this.sunLight.shadow.map?.dispose();
      this.sunLight.shadow.map = null;
    } else if (this.sunLight.shadow.mapSize.x !== targetShadowSize) {
      this.sunLight.shadow.mapSize.set(targetShadowSize, targetShadowSize);
      this.sunLight.shadow.map?.dispose();
      this.sunLight.shadow.map = null;
    }
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.setSize(
      this.container.clientWidth || window.innerWidth,
      this.container.clientHeight || window.innerHeight
    );
  }

  handleAppBackground() {
    if (this.disposed) return;
    if (this.phase === 'playing') {
      this.pauseGame();
    } else if (this.phase === 'paused' || this.phase === 'dead') {
      this.saveWorld();
    }
    soundEngine.suspendForBackground();
  }

  pauseGame() {
    if (this.phase !== 'playing') return;
    this.phase = 'paused';
    this.syncCameraVisibility();
    this.resetInputState();
    soundEngine.stopAmbience();
    if (document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock();
    }
    this.saveWorld();
    this.emitHud();
  }

  respawnPlayer() {
    this.dismountRiding(true);
    this.hp = this.maxHp;
    this.hunger = 20;
    this.damageFlash = 0;
    this.isUnderwater = false;
    this.isCrouching = false;
    this.touchCrouch = false;
    this.touchDescendHeld = false;
    this.regenAccum = 0;
    this.hungerDrainAccum = 0;
    this.hazardCooldown = 0;
    this.wDoubleTapSprint = false;
    this.lastWPress = 0;
    this.buffs = { speed: 0, jump: 0, nightVision: 0 };
    this.inAbyss =
      Math.hypot(this.spawnPoint.x - ABYSS_CENTER.x, this.spawnPoint.z - ABYSS_CENTER.z) < 75;
    this.world.warmupAround(this.spawnPoint.x, this.spawnPoint.z, 2);
    const safeY = !this.collidesAt(this.spawnPoint.x, this.spawnPoint.y, this.spawnPoint.z, 1.74)
      ? this.spawnPoint.y
      : this.inAbyss
        ? 74.2
        : this.world.getSurfaceHeight(this.spawnPoint.x, this.spawnPoint.z) + 0.5;
    this.playerPos.set(this.spawnPoint.x, safeY, this.spawnPoint.z);
    this.playerVel.set(0, 0, 0);
    this.activeStation = null;
    this.phase = 'playing';
    this.syncCameraVisibility();
    this.requestLock();
    this.emitHud();
  }

  setMode(mode: GameMode) {
    if (this.phase === 'dead' || mode === this.mode) return;
    if (mode === 'creative') {
      // Keep the survival inventory aside so switching back does not inherit
      // creative 99x stacks (or free creative items) in survival.
      if (this.mode === 'survival') {
        this.savedSurvivalInv = {
          hotbar: this.hotbar.map((s) => (s ? { ...s } : null)),
          backpack: this.backpack.map((s) => (s ? { ...s } : null)),
        };
      }
      this.mode = 'creative';
      this.isFlying = true;
      this.playerVel.y = 0;
      this.hp = this.maxHp;
      this.hunger = 20;
      this.hotbar = this.hotbar.map((s, idx) =>
        s ? { blockId: s.blockId, count: 99 } : { blockId: PLACEABLE_BLOCK_IDS[idx % PLACEABLE_BLOCK_IDS.length], count: 99 }
      );
    } else {
      this.mode = 'survival';
      this.isFlying = false;
      if (this.savedSurvivalInv) {
        this.hotbar = this.savedSurvivalInv.hotbar.map((s) => (s ? { ...s } : null));
        this.backpack = this.savedSurvivalInv.backpack.map((s) => (s ? { ...s } : null));
        this.savedSurvivalInv = null;
        this.syncStorageFromInventory();
      } else {
        // Creative-origin world: hand out a fresh survival kit instead of
        // converting the creative catalog into real resources.
        this.resetInventoryForMode('survival');
      }
    }
    this.syncHeldItemMesh();
    this.emitHud();
  }

  setLanguage(lang: Language) {
    this.lang = lang;
    const t = UI_STRINGS[lang];
    this.waypoints = this.waypoints.map((w) =>
      w.id === 'camp' && (w.label === 'Base Camp' || w.label === 'Basislager')
        ? { ...w, label: t.baseCamp }
        : w
    );
    this.emitHud();
  }

  toggleFlying() {
    this.isFlying = !this.isFlying;
    this.isCrouching = false;
    this.touchCrouch = false;
    this.touchDescendHeld = false;
    this.playerVel.y = 0;
    const t = UI_STRINGS[this.lang];
    this.showToast(this.isFlying ? t.toastFlyOn : t.toastFlyOff);
    this.emitHud();
  }

  toggleCameraMode() {
    this.cameraMode =
      this.cameraMode === 'first'
        ? 'third_back'
        : this.cameraMode === 'third_back'
          ? 'third_front'
          : 'first';
    this.syncCameraVisibility();
    const t = UI_STRINGS[this.lang];
    const label =
      this.cameraMode === 'first'
        ? t.camFirst
        : this.cameraMode === 'third_back'
          ? t.camThirdBack
          : t.camThirdFront;
    this.showToast(`${t.cameraLabel}: ${label}`);
  }

  toggleDebugOverlay() {
    this.debugOpen = !this.debugOpen;
    this.emitHud();
  }

  private sanitizeSlot(slot: InventorySlot | null | undefined): InventorySlot | null {
    if (
      !slot ||
      typeof slot.blockId !== 'number' ||
      !BLOCKS[slot.blockId as BlockId] ||
      typeof slot.count !== 'number' ||
      !Number.isFinite(slot.count) ||
      slot.count <= 0
    ) {
      return null;
    }
    return { blockId: slot.blockId, count: Math.floor(slot.count) };
  }

  private findWaterSurfaceY(x: number, y: number, z: number): number | null {
    let wy = Math.floor(y);
    if (this.world.getBlock(x, wy, z) !== BlockId.Water) {
      wy = Math.floor(y - 0.55);
      if (this.world.getBlock(x, wy, z) !== BlockId.Water) return null;
    }
    while (wy + 1 < CHUNK_HEIGHT - 1 && this.world.getBlock(x, wy + 1, z) === BlockId.Water) {
      wy++;
    }
    return wy + 0.62;
  }

  dismountRiding(silent = false, returnBoat = true) {
    if (!this.ridingState) return;
    const wasBoat = this.ridingState.kind === 'boat';
    if (wasBoat && this.ridingState.mesh) {
      this.disposeObjectGroup(this.ridingState.mesh);
      this.scene.remove(this.ridingState.mesh);
      if (returnBoat && this.mode === 'survival') {
        if (!this.addItemToInventory(BlockId.Boat, 1)) {
          this.drops.spawn(BlockId.Boat, this.playerPos.x, this.playerPos.y + 0.5, this.playerPos.z, 1);
        }
      }
    }
    if (!silent && wasBoat && !this.collidesAt(this.playerPos.x, this.playerPos.y + 0.25, this.playerPos.z, 1.74)) {
      this.playerPos.y += 0.25;
    }
    this.ridingState = null;
    if (!silent) this.emitHud();
  }

  enchantUpgrade(key: UpgradeKey): boolean {
    const rec = ENCHANT_RECIPES.find((r) => r.id === key);
    if (!rec) return false;
    const curr = this.upgrades[key] || 0;
    if (curr >= rec.maxLevel) return false;
    const mult = curr + 1;
    if (this.mode === 'survival') {
      for (const ing of rec.baseCost) {
        if ((this.storage.get(ing.id) || 0) < ing.count * mult) return false;
      }
      for (const ing of rec.baseCost) {
        this.consumeFromStorage(ing.id, ing.count * mult);
      }
    }
    this.upgrades[key] = curr + 1;
    soundEngine.playEnchant();
    const t = UI_STRINGS[this.lang];
    const labelMap: Record<UpgradeKey, string> = {
      efficiency: t.upgEfficiency,
      sharpness: t.upgSharpness,
      protection: t.upgProtection,
      fortune: t.upgFortune,
    };
    this.showToast(`${t.toastEnchanted}: ${labelMap[key]} Lv.${this.upgrades[key]}`);
    this.unlockMilestone('arcane_scholar');
    this.saveWorld();
    this.emitHud();
    return true;
  }

  brewPotion(recipeId: string): boolean {
    const rec = BREWING_RECIPES.find((r) => r.id === recipeId);
    if (!rec) return false;
    if (this.mode === 'survival') {
      for (const ing of rec.ingredients) {
        if ((this.storage.get(ing.id) || 0) < ing.count) return false;
      }
      const simHotbar = this.hotbar.map((s) => (s ? { ...s } : null));
      const simPack = this.backpack.map((s) => (s ? { ...s } : null));
      for (const ing of rec.ingredients) {
        let rem = ing.count;
        for (const arr of [simHotbar, simPack]) {
          for (let i = 0; i < arr.length && rem > 0; i++) {
            const s = arr[i];
            if (s && s.blockId === ing.id) {
              const take = Math.min(s.count, rem);
              s.count -= take;
              rem -= take;
              if (s.count <= 0) arr[i] = null;
            }
          }
        }
      }
      if (!this.canFitItem(rec.outputId, rec.outputCount, simHotbar, simPack)) return false;
      this.hotbar = simHotbar;
      this.backpack = simPack;
    }
    this.addItemToInventory(rec.outputId, rec.outputCount);
    soundEngine.playBrew();
    this.unlockMilestone('arcane_scholar');
    this.saveWorld();
    this.emitHud();
    return true;
  }

  tradeOffer(offerId: string): boolean {
    const offer = TRADER_OFFERS.find((o) => o.id === offerId);
    if (!offer) return false;
    if (this.mode === 'survival') {
      if ((this.storage.get(offer.giveId) || 0) < offer.giveCount) return false;
      const simHotbar = this.hotbar.map((s) => (s ? { ...s } : null));
      const simPack = this.backpack.map((s) => (s ? { ...s } : null));
      let rem = offer.giveCount;
      for (const arr of [simHotbar, simPack]) {
        for (let i = 0; i < arr.length && rem > 0; i++) {
          const s = arr[i];
          if (s && s.blockId === offer.giveId) {
            const take = Math.min(s.count, rem);
            s.count -= take;
            rem -= take;
            if (s.count <= 0) arr[i] = null;
          }
        }
      }
      if (!this.canFitItem(offer.receiveId, offer.receiveCount, simHotbar, simPack)) return false;
      this.hotbar = simHotbar;
      this.backpack = simPack;
    }
    this.addItemToInventory(offer.receiveId, offer.receiveCount);
    soundEngine.playPickup();
    this.showToast(UI_STRINGS[this.lang].toastTraded);
    this.unlockMilestone('village_friend');
    this.saveWorld();
    this.emitHud();
    return true;
  }

  private unlockMilestone(id: MilestoneId) {
    if (this.milestones.has(id)) return;
    this.milestones.add(id);
    const t = UI_STRINGS[this.lang];
    const titleMap: Record<MilestoneId, string> = {
      first_harvest: t.msFirstHarvest,
      iron_age: t.msIronAge,
      diamond_finder: t.msDiamondFinder,
      master_chef: t.msMasterChef,
      beast_tamer: t.msBeastTamer,
      architect: t.msArchitect,
      arcane_scholar: t.msArcaneScholar,
      abyss_walker: t.msAbyssWalker,
      dreadlord_slayer: t.msDreadlordSlayer,
      village_friend: t.msVillageFriend,
    };
    soundEngine.playEnchant();
    this.showToast(`${t.milestoneUnlockedToast} ${titleMap[id]}`);
    this.saveWorld();
  }

  private checkItemMilestone(id: BlockId) {
    if (id === BlockId.IronIngot || id === BlockId.CopperIngot) {
      this.unlockMilestone('iron_age');
    } else if (id === BlockId.DiamondOre) {
      this.unlockMilestone('diamond_finder');
    } else if (id === BlockId.CookedMeat || id === BlockId.Bread || id === BlockId.PumpkinPie) {
      this.unlockMilestone('master_chef');
    }
  }

  addWaypoint(label?: string) {
    const t = UI_STRINGS[this.lang];
    const cleanLabel = (label || '').trim() || `${t.markerPrefix} ${this.waypoints.length}`;
    const palette = ['#38bdf8', '#4ade80', '#f472b6', '#fb923c', '#a78bfa'];
    const wp: Waypoint = {
      id: `wp-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      label: cleanLabel,
      x: Math.floor(this.playerPos.x),
      y: Math.floor(this.playerPos.y),
      z: Math.floor(this.playerPos.z),
      color: palette[this.waypoints.length % palette.length],
    };
    this.waypoints = [...this.waypoints, wp];
    this.saveWorld();
    this.showToast(`${t.toastWaypointSavedPrefix}${cleanLabel}${t.toastWaypointSavedSuffix}`);
  }

  removeWaypoint(id: string) {
    if (id === 'camp') return;
    this.waypoints = this.waypoints.filter((w) => w.id !== id);
    this.saveWorld();
    this.emitHud();
  }

  teleportWaypoint(id: string) {
    const wp = this.waypoints.find((w) => w.id === id);
    if (!wp) return;
    if (this.ridingState) {
      this.dismountRiding(false);
    }
    this.world.warmupAround(wp.x, wp.z, 2);
    let safeY = wp.y + 0.2;
    if (this.collidesAt(wp.x + 0.5, safeY, wp.z + 0.5, 1.74)) {
      if (!this.collidesAt(wp.x + 0.5, wp.y + 0.6, wp.z + 0.5, 1.74)) {
        safeY = wp.y + 0.6;
      } else {
        safeY = this.world.getSurfaceHeight(wp.x, wp.z) + 0.5;
      }
    }
    this.playerPos.set(wp.x + 0.5, safeY, wp.z + 0.5);
    this.playerVel.set(0, 0, 0);
    this.inAbyss = Math.hypot(this.playerPos.x - ABYSS_CENTER.x, this.playerPos.z - ABYSS_CENTER.z) < 75;
    this.currentBiome = this.world.getBiomeAt(this.playerPos.x, this.playerPos.z);
    this.updateMinimapSnapshot();
    const t = UI_STRINGS[this.lang];
    this.showToast(`${t.toastWarpedPrefix} ${wp.label}`);
  }

  setRenderDistance(dist: number) {
    this.renderDistance = Math.max(2, Math.min(10, Math.round(dist)));
    this.emitHud();
  }

  setLookSensitivity(val: number) {
    this.lookSensitivity = Math.max(0.4, Math.min(2.2, Math.round(val * 100) / 100));
    try {
      localStorage.setItem(SENSITIVITY_KEY, String(this.lookSensitivity));
    } catch {
      // ignore
    }
    this.emitHud();
  }

  toggleTouchSprintLock() {
    this.touchSprintLock = !this.touchSprintLock;
    this.emitHud();
  }

  toggleAutoJump() {
    this.autoJump = !this.autoJump;
    try {
      localStorage.setItem(AUTOJUMP_KEY, String(this.autoJump));
    } catch {
      // ignore
    }
    const t = UI_STRINGS[this.lang];
    this.showToast(this.autoJump ? t.toastAutoJumpOn : t.toastAutoJumpOff);
  }

  addLookDelta(dx: number, dy: number) {
    if (this.phase !== 'playing') return;
    const touchSensitivity = 0.0042 * this.lookSensitivity;
    this.yaw -= dx * touchSensitivity;
    this.pitch -= dy * touchSensitivity;
    this.pitch = Math.max(-Math.PI / 2 + 0.04, Math.min(Math.PI / 2 - 0.04, this.pitch));
  }

  setTimePreset(timeOfDay: number) {
    this.timeOfDay = ((timeOfDay % 1) + 1) % 1;
    this.emitHud();
  }

  setWeatherMode(mode: WeatherMode) {
    this.weatherMode = mode;
    if (mode === 'clear') {
      this.targetStorm = 0;
    } else if (mode === 'storm') {
      this.targetStorm = 1;
    } else {
      this.weatherTimer = 38;
    }
    this.emitHud();
  }

  setTouchMove(x: number, y: number, sprint = false) {
    this.touchMoveX = Math.max(-1, Math.min(1, x));
    this.touchMoveY = Math.max(-1, Math.min(1, y));
    this.touchSprint = sprint;
  }

  setTouchJump(held: boolean) {
    if (this.phase !== 'playing') {
      this.touchJumpHeld = false;
      return;
    }
    if (held && !this.touchJumpHeld) {
      this.jumpBufferTimer = 0.12;
      const now = performance.now();
      if (this.mode === 'creative' && now - this.lastSpacePress < 300) {
        this.isFlying = !this.isFlying;
        if (this.isFlying) {
          this.isCrouching = false;
          this.touchCrouch = false;
        }
        this.playerVel.y = 0;
        this.emitHud();
      }
      this.lastSpacePress = now;
    }
    this.touchJumpHeld = held;
  }

  toggleTouchCrouch() {
    if (this.phase !== 'playing') return;
    this.touchCrouch = !this.touchCrouch;
    this.emitHud();
  }

  setTouchDescend(held: boolean) {
    if (this.phase !== 'playing') {
      this.touchDescendHeld = false;
      return;
    }
    this.touchDescendHeld = held;
  }

  setTouchMine(held: boolean) {
    if (this.phase !== 'playing') {
      this.touchMineHeld = false;
      return;
    }
    if (held && !this.touchMineHeld) {
      this.touchMineHeld = true;
      this.tryImmediateAction();
    } else if (!held) {
      this.touchMineHeld = false;
      if (!this.mouseLeftHeld && !this.gamepadMineHeld) {
        this.miningProgress = 0;
        this.crackMesh.visible = false;
      }
    }
  }

  setTouchPlace(held: boolean) {
    if (this.phase !== 'playing') {
      this.touchPlaceHeld = false;
      return;
    }
    if (held && !this.touchPlaceHeld) {
      this.touchPlaceHeld = true;
      this.tryInteractOrPlace();
    } else if (!held) {
      this.touchPlaceHeld = false;
    }
  }

  triggerTouchPlace() {
    if (this.phase !== 'playing') return;
    this.tryInteractOrPlace();
  }

  selectSlot(index: number) {
    if (index < 0 || index >= 9) return;
    this.selectedSlot = index;
    this.syncHeldItemMesh();
    this.emitHud();
  }

  assignHotbarSlot(slotIndex: number, blockId: BlockId) {
    if (slotIndex < 0 || slotIndex >= 9) return;
    if (this.mode === 'creative') {
      this.hotbar[slotIndex] = { blockId, count: 99 };
    } else {
      const avail = this.storage.get(blockId) || 0;
      if (avail <= 0) return;
      const existingHotbar = this.hotbar.findIndex((s) => s?.blockId === blockId);
      if (existingHotbar >= 0 && existingHotbar !== slotIndex) {
        const tmp = this.hotbar[slotIndex];
        this.hotbar[slotIndex] = this.hotbar[existingHotbar];
        this.hotbar[existingHotbar] = tmp;
      } else {
        const existingPack = this.backpack.findIndex((s) => s?.blockId === blockId);
        if (existingPack >= 0) {
          const tmp = this.hotbar[slotIndex];
          this.hotbar[slotIndex] = this.backpack[existingPack];
          this.backpack[existingPack] = tmp;
        }
      }
    }
    this.selectedSlot = slotIndex;
    this.syncStorageFromInventory();
    this.syncHeldItemMesh();
    this.emitHud();
  }

  swapInventorySlots(
    areaA: 'hotbar' | 'backpack',
    idxA: number,
    areaB: 'hotbar' | 'backpack',
    idxB: number
  ) {
    if (areaA === areaB && idxA === idxB) return;
    const arrA = areaA === 'hotbar' ? this.hotbar : this.backpack;
    const arrB = areaB === 'hotbar' ? this.hotbar : this.backpack;
    if (idxA < 0 || idxA >= arrA.length || idxB < 0 || idxB >= arrB.length) return;

    const slotA = arrA[idxA];
    const slotB = arrB[idxB];
    if (!slotA && !slotB) return;

    if (this.mode === 'survival' && slotA && slotB && slotA.blockId === slotB.blockId && slotB.count < 64) {
      const add = Math.min(64 - slotB.count, slotA.count);
      slotB.count += add;
      slotA.count -= add;
      if (slotA.count <= 0) arrA[idxA] = null;
    } else {
      arrA[idxA] = slotB;
      arrB[idxB] = slotA;
    }

    this.syncStorageFromInventory();
    this.syncHeldItemMesh();
    soundEngine.playPickup();
    this.saveWorld();
    this.emitHud();
  }

  private sortSlotArray(slots: (InventorySlot | null)[], creativeMode: boolean): (InventorySlot | null)[] {
    const collected: InventorySlot[] = [];
    if (creativeMode) {
      const seen = new Set<BlockId>();
      for (const slot of slots) {
        if (slot && slot.count > 0 && !seen.has(slot.blockId)) {
          seen.add(slot.blockId);
          collected.push({ blockId: slot.blockId, count: 99 });
        }
      }
    } else {
      const totals = new Map<BlockId, number>();
      for (const slot of slots) {
        if (slot && slot.count > 0) {
          totals.set(slot.blockId, (totals.get(slot.blockId) || 0) + slot.count);
        }
      }
      totals.forEach((total, blockId) => {
        let rem = total;
        while (rem > 0) {
          const stack = Math.min(64, rem);
          collected.push({ blockId, count: stack });
          rem -= stack;
        }
      });
    }
    collected.sort((a, b) => compareBlockIdsForSort(a.blockId, b.blockId));
    const out: (InventorySlot | null)[] = new Array(slots.length).fill(null);
    for (let i = 0; i < Math.min(slots.length, collected.length); i++) {
      out[i] = collected[i];
    }
    return out;
  }

  sortInventory(scope: 'hotbar' | 'backpack' | 'all' = 'hotbar') {
    const selectedBlockId = this.hotbar[this.selectedSlot]?.blockId ?? null;
    if (scope === 'hotbar' || scope === 'all') {
      this.hotbar = this.sortSlotArray(this.hotbar, this.mode === 'creative');
      if (selectedBlockId !== null) {
        const nextIdx = this.hotbar.findIndex((s) => s?.blockId === selectedBlockId);
        if (nextIdx >= 0) this.selectedSlot = nextIdx;
      }
      if (!this.hotbar[this.selectedSlot]) {
        this.selectedSlot = 0;
      }
    }
    if (scope === 'backpack' || scope === 'all') {
      this.backpack = this.sortSlotArray(this.backpack, this.mode === 'creative');
    }

    this.syncStorageFromInventory();
    this.syncHeldItemMesh();
    soundEngine.playPickup();
    this.saveWorld();
    this.emitHud();
  }

  sortChest() {
    if (!this.activeStation || this.activeStation.type !== 'chest') return;
    const chestSlots = this.chests.get(this.activeStation.key);
    if (!chestSlots) return;
    const sorted = this.sortSlotArray(chestSlots, false);
    this.chests.set(this.activeStation.key, sorted);
    this.activeStation.slots = sorted.map((s) => (s ? { ...s } : null));
    soundEngine.playPickup();
    this.saveWorld();
    this.emitHud();
  }

  private canFitItem(blockId: BlockId, count: number, ...slotArrays: (InventorySlot | null)[][]): boolean {
    let remaining = count;
    for (const slots of slotArrays) {
      for (let i = 0; i < slots.length && remaining > 0; i++) {
        const s = slots[i];
        if (s && s.blockId === blockId && s.count < 64) {
          remaining -= 64 - s.count;
        }
      }
    }
    for (const slots of slotArrays) {
      for (let i = 0; i < slots.length && remaining > 0; i++) {
        if (!slots[i]) {
          remaining -= 64;
        }
      }
    }
    return remaining <= 0;
  }

  private consumeFromStorage(id: BlockId, count: number, preferredHotbarSlot?: number): boolean {
    if ((this.storage.get(id) || 0) < count) return false;
    let remaining = count;
    if (
      preferredHotbarSlot !== undefined &&
      preferredHotbarSlot >= 0 &&
      preferredHotbarSlot < this.hotbar.length
    ) {
      const pref = this.hotbar[preferredHotbarSlot];
      if (pref && pref.blockId === id) {
        const take = Math.min(pref.count, remaining);
        pref.count -= take;
        remaining -= take;
        if (pref.count <= 0) this.hotbar[preferredHotbarSlot] = null;
      }
    }
    for (let i = 0; i < this.hotbar.length && remaining > 0; i++) {
      const slot = this.hotbar[i];
      if (slot && slot.blockId === id) {
        const take = Math.min(slot.count, remaining);
        slot.count -= take;
        remaining -= take;
        if (slot.count <= 0) this.hotbar[i] = null;
      }
    }
    for (let i = 0; i < this.backpack.length && remaining > 0; i++) {
      const slot = this.backpack[i];
      if (slot && slot.blockId === id) {
        const take = Math.min(slot.count, remaining);
        slot.count -= take;
        remaining -= take;
        if (slot.count <= 0) this.backpack[i] = null;
      }
    }
    this.syncStorageFromInventory();
    this.syncHeldItemMesh();
    return true;
  }

  craftRecipe(recipeId: string): boolean {
    const recipe = CRAFTING_RECIPES.find((r) => r.id === recipeId);
    if (!recipe) return false;

    for (const ing of recipe.ingredients) {
      if ((this.storage.get(ing.id) || 0) < ing.count) return false;
    }

    const simHotbar: (InventorySlot | null)[] = this.hotbar.map((s) => (s ? { ...s } : null));
    const simBackpack: (InventorySlot | null)[] = this.backpack.map((s) => (s ? { ...s } : null));
    for (const ing of recipe.ingredients) {
      let remaining = ing.count;
      for (const arr of [simHotbar, simBackpack]) {
        for (let i = 0; i < arr.length && remaining > 0; i++) {
          const slot = arr[i];
          if (slot && slot.blockId === ing.id) {
            const take = Math.min(slot.count, remaining);
            slot.count -= take;
            remaining -= take;
            if (slot.count <= 0) arr[i] = null;
          }
        }
      }
    }
    if (!this.canFitItem(recipe.outputId, recipe.outputCount, simHotbar, simBackpack)) {
      return false;
    }

    this.hotbar = simHotbar;
    this.backpack = simBackpack;
    this.addItemToInventory(recipe.outputId, recipe.outputCount);
    this.checkItemMilestone(recipe.outputId);
    soundEngine.playPickup();
    this.syncHeldItemMesh();
    this.saveWorld();
    this.emitHud();
    return true;
  }

  smeltRecipe(recipeId: string): boolean {
    const recipe = SMELTING_RECIPES.find((r) => r.id === recipeId);
    if (!recipe) return false;
    const hasInput = (this.storage.get(recipe.inputId) || 0) >= 1;
    const coalCount = this.storage.get(BlockId.CoalOre) || 0;
    const plankIds = [BlockId.OakPlanks, BlockId.BirchPlanks, BlockId.SprucePlanks, BlockId.CherryPlanks];
    const plankCount = plankIds.reduce((sum, id) => sum + (this.storage.get(id) || 0), 0);
    const hasCoal = coalCount >= recipe.fuelCost;
    const hasPlanks = plankCount >= recipe.fuelCost * 2;
    if (!hasInput || (!hasCoal && !hasPlanks)) return false;

    const simHotbar: (InventorySlot | null)[] = this.hotbar.map((s) => (s ? { ...s } : null));
    const simBackpack: (InventorySlot | null)[] = this.backpack.map((s) => (s ? { ...s } : null));
    const takeSim = (id: BlockId, amt: number): number => {
      let rem = amt;
      for (const arr of [simHotbar, simBackpack]) {
        for (let i = 0; i < arr.length && rem > 0; i++) {
          const s = arr[i];
          if (s && s.blockId === id) {
            const t = Math.min(s.count, rem);
            s.count -= t;
            rem -= t;
            if (s.count <= 0) arr[i] = null;
          }
        }
      }
      return amt - rem;
    };
    takeSim(recipe.inputId, 1);
    if (hasCoal) {
      takeSim(BlockId.CoalOre, recipe.fuelCost);
    } else {
      let remFuel = recipe.fuelCost * 2;
      for (const pid of plankIds) {
        if (remFuel <= 0) break;
        remFuel -= takeSim(pid, remFuel);
      }
    }

    if (!this.canFitItem(recipe.outputId, recipe.outputCount, simHotbar, simBackpack)) return false;

    this.hotbar = simHotbar;
    this.backpack = simBackpack;
    this.addItemToInventory(recipe.outputId, recipe.outputCount);
    this.checkItemMilestone(recipe.outputId);
    soundEngine.playSmelt();
    this.syncHeldItemMesh();
    this.saveWorld();
    this.emitHud();
    return true;
  }

  private addItemToSlotArray(slots: (InventorySlot | null)[], blockId: BlockId, count: number): number {
    let remaining = count;
    for (let i = 0; i < slots.length && remaining > 0; i++) {
      const s = slots[i];
      if (s && s.blockId === blockId && s.count < 64) {
        const add = Math.min(64 - s.count, remaining);
        s.count += add;
        remaining -= add;
      }
    }
    for (let i = 0; i < slots.length && remaining > 0; i++) {
      if (!slots[i]) {
        const add = Math.min(64, remaining);
        slots[i] = { blockId, count: add };
        remaining -= add;
      }
    }
    return count - remaining;
  }

  transferHotbarToChest(hotbarIdx: number) {
    if (!this.activeStation || this.activeStation.type !== 'chest') return;
    const chestSlots = this.chests.get(this.activeStation.key);
    const src = this.hotbar[hotbarIdx];
    if (!chestSlots || !src || src.count <= 0) return;

    const moved = this.addItemToSlotArray(chestSlots, src.blockId, src.count);
    if (moved <= 0) return;
    src.count -= moved;
    if (src.count <= 0) this.hotbar[hotbarIdx] = null;
    this.activeStation.slots = chestSlots.map((s) => (s ? { ...s } : null));
    this.syncStorageFromInventory();
    this.syncHeldItemMesh();
    soundEngine.playPickup();
    this.saveWorld();
    this.emitHud();
  }

  transferBackpackToChest(backpackIdx: number) {
    if (!this.activeStation || this.activeStation.type !== 'chest') return;
    const chestSlots = this.chests.get(this.activeStation.key);
    const src = this.backpack[backpackIdx];
    if (!chestSlots || !src || src.count <= 0) return;

    const moved = this.addItemToSlotArray(chestSlots, src.blockId, src.count);
    if (moved <= 0) return;
    src.count -= moved;
    if (src.count <= 0) this.backpack[backpackIdx] = null;
    this.activeStation.slots = chestSlots.map((s) => (s ? { ...s } : null));
    this.syncStorageFromInventory();
    this.syncHeldItemMesh();
    soundEngine.playPickup();
    this.saveWorld();
    this.emitHud();
  }

  transferChestToHotbar(chestIdx: number) {
    if (!this.activeStation || this.activeStation.type !== 'chest') return;
    const chestSlots = this.chests.get(this.activeStation.key);
    if (!chestSlots) return;
    const src = chestSlots[chestIdx];
    if (!src || src.count <= 0) return;

    let moved = this.addItemToSlotArray(this.hotbar, src.blockId, src.count);
    if (moved < src.count) {
      moved += this.addItemToSlotArray(this.backpack, src.blockId, src.count - moved);
    }
    if (moved <= 0) return;
    src.count -= moved;
    if (src.count <= 0) chestSlots[chestIdx] = null;
    this.activeStation.slots = chestSlots.map((s) => (s ? { ...s } : null));
    this.syncStorageFromInventory();
    this.syncHeldItemMesh();
    soundEngine.playPickup();
    this.saveWorld();
    this.emitHud();
  }

  closeStation() {
    this.activeStation = null;
    this.saveWorld();
    this.resumeGame();
  }

  private addItemToInventory(blockId: BlockId, count = 1): boolean {
    if (blockId === BlockId.Air || count <= 0) return true;
    let added = this.addItemToSlotArray(this.hotbar, blockId, count);
    if (added < count) {
      added += this.addItemToSlotArray(this.backpack, blockId, count - added);
    }
    if (added > 0) {
      this.syncStorageFromInventory();
      this.syncHeldItemMesh();
      return true;
    }
    return false;
  }

  private disposeObjectGroup(group: THREE.Object3D) {
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        const disposeMat = (m: THREE.Material) => {
          if (
            m === this.worldMaterials.opaque ||
            m === this.worldMaterials.water ||
            m === this.worldMaterials.glass ||
            m === this.worldMaterials.emissive
          ) {
            return;
          }
          const std = m as THREE.MeshStandardMaterial;
          if (std.map && std.map !== this.textures.atlasTexture) {
            std.map.dispose();
          }
          m.dispose();
        };
        if (Array.isArray(obj.material)) {
          obj.material.forEach(disposeMat);
        } else {
          disposeMat(obj.material);
        }
      }
    });
  }

  private syncHeldItemMesh() {
    const slot = this.hotbar[this.selectedSlot];
    const blockId = slot && slot.count > 0 ? slot.blockId : BlockId.Air;

    if (blockId === this.heldBlockId) return;
    this.heldBlockId = blockId;

    if (this.heldBlockMesh) {
      this.viewmodelRoot.remove(this.heldBlockMesh);
      this.heldBlockMesh.geometry.dispose();
      this.heldBlockMesh = null;
    }
    if (this.heldToolMesh) {
      this.viewmodelRoot.remove(this.heldToolMesh);
      this.disposeObjectGroup(this.heldToolMesh);
      this.heldToolMesh = null;
    }
    if (this.avatarHeldMesh) {
      this.playerAvatar.handItemAnchor.remove(this.avatarHeldMesh);
      this.disposeObjectGroup(this.avatarHeldMesh);
      this.avatarHeldMesh = null;
    }

    const createToolForId = (id: BlockId): THREE.Group | null => {
      if (id === BlockId.WoodPickaxe) return createHeldPickaxe(0x8b5a2b, 0xca8a04);
      if (id === BlockId.StonePickaxe) return createHeldPickaxe(0x78716c, 0x94a3b8);
      if (id === BlockId.IronPickaxe) return createHeldPickaxe(0xd1d5db, 0x38bdf8);
      if (id === BlockId.DiamondPickaxe) return createHeldPickaxe(0x22d3ee, 0xe0f2fe);
      if (id === BlockId.IronAxe) return createHeldAxe(0xd1d5db);
      if (id === BlockId.DiamondAxe) return createHeldAxe(0x22d3ee);
      if (id === BlockId.IronShovel) return createHeldShovel(0xd1d5db);
      if (id === BlockId.DiamondShovel) return createHeldShovel(0x22d3ee);
      if (id === BlockId.Shears) return createHeldShears();
      if (id === BlockId.IronSword) return createHeldSword(0xe2e8f0);
      if (id === BlockId.DiamondSword) return createHeldSword(0x22d3ee);
      if (id === BlockId.CrystalSword) return createHeldSword(0xf43f5e);
      if (id === BlockId.Hoe) return createHeldHoe();
      if (id === BlockId.Bow) return createHeldBow();
      return null;
    };

    if (blockId === BlockId.Air) {
      this.heldPickaxe.visible = true;
      return;
    }

    this.heldPickaxe.visible = false;

    const toolMesh = createToolForId(blockId);
    if (toolMesh) {
      toolMesh.rotation.set(0.25, -0.55, 0.25);
      this.heldToolMesh = toolMesh;
      this.viewmodelRoot.add(toolMesh);

      const avatarTool = createToolForId(blockId);
      if (avatarTool) {
        avatarTool.scale.setScalar(0.85);
        avatarTool.rotation.set(0.55, 0, 0);
        this.avatarHeldMesh = avatarTool;
        this.playerAvatar.handItemAnchor.add(avatarTool);
      }
      return;
    }

    const def = BLOCKS[blockId];
    const useSpriteCard =
      def.isItem ||
      def.shape === 'torch' ||
      def.shape === 'ladder' ||
      def.shape === 'door_closed' ||
      def.shape === 'lever' ||
      def.shape === 'wire' ||
      def.shape === 'fence' ||
      def.shape === 'campfire' ||
      def.shape === 'crop';
    if (useSpriteCard) {
      // Crisp 3D pixel-art sprite card for charms, food, seeds, wheat, arrows, ingots & non-cube items
      const makeItemGroup = () => {
        const itemGroup = new THREE.Group();
        const tex = createItemCanvasTexture(blockId);
        if (tex) {
          const mat = new THREE.MeshStandardMaterial({
            map: tex,
            alphaTest: 0.45,
            side: THREE.DoubleSide,
            roughness: 0.55,
            metalness:
              blockId === BlockId.IronIngot ||
              blockId === BlockId.GoldIngot ||
              blockId === BlockId.CopperIngot ||
              blockId === BlockId.IronArmor
                ? 0.45
                : 0.05,
          });
          const card = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.32), mat);
          itemGroup.add(card);
        } else {
          const mat = new THREE.MeshStandardMaterial({
            color: new THREE.Color(def.particleColor),
            roughness: 0.65,
          });
          const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.18), mat);
          itemGroup.add(mesh);
        }
        return itemGroup;
      };

      const itemGroup = makeItemGroup();
      itemGroup.position.set(0.02, -0.01, 0.02);
      itemGroup.rotation.set(0.12, -0.58, 0.08);
      this.heldToolMesh = itemGroup;
      this.viewmodelRoot.add(this.heldToolMesh);

      const avatarItem = makeItemGroup();
      avatarItem.scale.setScalar(0.75);
      avatarItem.rotation.set(0.35, Math.PI * 0.5, 0);
      this.avatarHeldMesh = avatarItem;
      this.playerAvatar.handItemAnchor.add(avatarItem);
      return;
    }

    const geo = createSingleBlockGeometry(blockId, 0.24);
    const mat = def.emissive ? this.worldMaterials.emissive : this.worldMaterials.opaque;
    this.heldBlockMesh = new THREE.Mesh(geo, mat);
    this.heldBlockMesh.position.set(0.02, -0.02, 0.04);
    this.heldBlockMesh.rotation.set(0.18, -0.55, 0.1);
    this.viewmodelRoot.add(this.heldBlockMesh);

    const avatarBlock = new THREE.Mesh(createSingleBlockGeometry(blockId, 0.2), mat);
    avatarBlock.castShadow = true;
    avatarBlock.rotation.set(0.2, 0.35, 0);
    this.avatarHeldMesh = avatarBlock;
    this.playerAvatar.handItemAnchor.add(avatarBlock);
  }

  requestLock() {
    try {
      const el = this.renderer.domElement;
      if (document.pointerLockElement !== el && el.requestPointerLock) {
        const res = el.requestPointerLock() as unknown as Promise<void> | undefined;
        if (res && typeof res.catch === 'function') {
          res.catch(() => {});
        }
      }
    } catch {
      // fallback drag-to-look remains active
    }
  }

  private bindEvents() {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    window.addEventListener('pagehide', this.handlePageHide);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    window.addEventListener('gamepadconnected', this.handleGamepadConnected);
    window.addEventListener('gamepaddisconnected', this.handleGamepadDisconnected);
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
    document.addEventListener('mousemove', this.handleMouseMove);

    const canvas = this.renderer.domElement;
    canvas.addEventListener('mousedown', this.handleMouseDown);
    window.addEventListener('mouseup', this.handleMouseUp);
    canvas.addEventListener('wheel', this.handleWheel, { passive: true });
    canvas.addEventListener('contextmenu', this.handleContextMenu);
    canvas.addEventListener('webglcontextlost', this.handleContextLost);
    canvas.addEventListener('touchstart', this.handleTouchStart, { passive: false });
    window.addEventListener('touchmove', this.handleTouchMove, { passive: false });
    window.addEventListener('touchend', this.handleTouchEnd);
    window.addEventListener('touchcancel', this.handleTouchEnd);
  }

  private resetInputState() {
    this.heldKeys.clear();
    this.wDoubleTapSprint = false;
    this.mouseLeftHeld = false;
    this.mouseRightHeld = false;
    this.draggingLook = false;
    this.touchMoveX = 0;
    this.touchMoveY = 0;
    this.touchSprint = false;
    this.touchJumpHeld = false;
    this.touchCrouch = false;
    this.touchDescendHeld = false;
    this.touchMineHeld = false;
    this.touchPlaceHeld = false;
    this.lookTouchId = null;
    this.gamepadMoveX = 0;
    this.gamepadMoveY = 0;
    this.gamepadSprintLock = false;
    this.gamepadJumpHeld = false;
    this.gamepadCrouchHeld = false;
    this.gamepadMineHeld = false;
    this.gamepadPlaceHeld = false;
    this.prevGamepadButtons.fill(false);
  }

  private handlePageHide = () => {
    this.handleAppBackground();
  };

  private handleVisibilityChange = () => {
    if (document.visibilityState === 'hidden') {
      this.handleAppBackground();
    }
  };

  private handleContextLost = (e: Event) => {
    e.preventDefault();
  };

  private handleContextMenu = (e: MouseEvent) => {
    e.preventDefault();
  };

  private handleResize = () => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private handleBlur = () => {
    this.resetInputState();
  };

  private handleTouchStart = (e: TouchEvent) => {
    if (this.phase !== 'playing') return;
    if (e.target !== this.renderer.domElement) return;
    e.preventDefault();
    if (this.lookTouchId !== null) return;
    let canvasTouch: Touch | null = null;
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].target === this.renderer.domElement) {
        canvasTouch = e.changedTouches[i];
        break;
      }
    }
    if (!canvasTouch) return;
    this.lookTouchId = canvasTouch.identifier;
    this.lastTouchLookX = canvasTouch.clientX;
    this.lastTouchLookY = canvasTouch.clientY;
  };

  private handleGamepadConnected = (e: GamepadEvent) => {
    this.gamepadConnected = true;
    const rawName = e.gamepad?.id ? e.gamepad.id.split('(')[0].trim() : '';
    this.gamepadName = rawName || 'Controller';
    this.showToast(`${UI_STRINGS[this.lang].toastGamepadConnected}: ${this.gamepadName}`);
  };

  private handleGamepadDisconnected = () => {
    let stillConnected = false;
    let nextName: string | null = null;
    if (typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function') {
      const pads = navigator.getGamepads();
      for (let i = 0; i < pads.length; i++) {
        const gp = pads[i];
        if (gp && gp.connected) {
          stillConnected = true;
          nextName = gp.id ? gp.id.split('(')[0].trim() : 'Controller';
          break;
        }
      }
    }
    if (!stillConnected) {
      this.gamepadConnected = false;
      this.gamepadName = null;
      this.gamepadMoveX = 0;
      this.gamepadMoveY = 0;
      this.gamepadSprintLock = false;
      this.gamepadJumpHeld = false;
      this.gamepadCrouchHeld = false;
      this.gamepadMineHeld = false;
      this.gamepadPlaceHeld = false;
      this.prevGamepadButtons.fill(false);
      this.showToast(UI_STRINGS[this.lang].toastGamepadDisconnected);
    } else {
      this.gamepadName = nextName;
      this.emitHud();
    }
  };

  private handleTouchMove = (e: TouchEvent) => {
    if (this.phase !== 'playing' || this.lookTouchId === null) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier === this.lookTouchId) {
        e.preventDefault();
        const dx = t.clientX - this.lastTouchLookX;
        const dy = t.clientY - this.lastTouchLookY;
        this.lastTouchLookX = t.clientX;
        this.lastTouchLookY = t.clientY;
        this.addLookDelta(dx, dy);
        break;
      }
    }
  };

  private handleTouchEnd = (e: TouchEvent) => {
    if (this.lookTouchId === null) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === this.lookTouchId) {
        this.lookTouchId = null;
        break;
      }
    }
  };

  private handlePointerLockChange = () => {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    this.emitHud();
  };

  private handleKeyDown = (e: KeyboardEvent) => {
    if (this.phase === 'title') return;
    if (document.activeElement?.tagName === 'INPUT') return;

    if (e.code === 'Escape') {
      if (e.repeat) return;
      if (this.activeStation) {
        this.closeStation();
        return;
      }
      if (this.phase === 'playing' || this.phase === 'paused') {
        this.onTogglePause();
      }
      return;
    }

    if (e.code === 'KeyE') {
      if (e.repeat) return;
      if (this.activeStation) {
        this.closeStation();
        return;
      }
      if (this.phase === 'playing' || this.phase === 'paused') {
        this.onOpenInventory();
      }
      return;
    }

    if (e.code === 'F3' && !e.repeat) {
      e.preventDefault();
      this.toggleDebugOverlay();
      return;
    }

    if (this.phase !== 'playing') return;

    if (e.code.startsWith('Digit')) {
      const n = parseInt(e.code.replace('Digit', ''), 10);
      if (n >= 1 && n <= 9) {
        this.selectSlot(n - 1);
      }
    }

    if (e.code === 'KeyV' && !e.repeat) {
      this.toggleFlying();
    }

    if (e.code === 'F5' && !e.repeat) {
      e.preventDefault();
      this.toggleCameraMode();
    }

    if (e.code === 'KeyB' && !e.repeat) {
      this.addWaypoint();
    }

    if (
      e.code === 'Space' ||
      e.code === 'ArrowUp' ||
      e.code === 'ArrowDown' ||
      e.code === 'ArrowLeft' ||
      e.code === 'ArrowRight'
    ) {
      e.preventDefault();
    }

    if (e.code === 'Space' && !e.repeat) {
      this.jumpBufferTimer = 0.12;
      const now = performance.now();
      if (this.mode === 'creative' && now - this.lastSpacePress < 280) {
        this.isFlying = !this.isFlying;
        if (this.isFlying) {
          this.isCrouching = false;
          this.touchCrouch = false;
        }
        this.playerVel.y = 0;
        this.emitHud();
      }
      this.lastSpacePress = now;
    }

    if (e.code === 'KeyW' && !e.repeat) {
      const now = performance.now();
      if (now - this.lastWPress < 280) {
        this.wDoubleTapSprint = true;
      }
      this.lastWPress = now;
    }

    if (e.code === 'KeyF' && !e.repeat) {
      this.tryInteractOrPlace();
    }

    this.heldKeys.add(e.code);
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    this.heldKeys.delete(e.code);
    if (e.code === 'KeyW') {
      this.wDoubleTapSprint = false;
    }
  };

  private handleMouseDown = (e: MouseEvent) => {
    if (this.phase !== 'playing') return;

    if (!this.pointerLocked) {
      this.requestLock();
      this.draggingLook = true;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    }

    if (e.button === 0) {
      this.mouseLeftHeld = true;
      this.tryImmediateAction();
    } else if (e.button === 2) {
      this.mouseRightHeld = true;
      this.tryInteractOrPlace();
    }
  };

  private handleMouseUp = (e: MouseEvent) => {
    if (e.button === 0) {
      this.mouseLeftHeld = false;
      if (!this.touchMineHeld && !this.gamepadMineHeld) {
        this.miningProgress = 0;
        this.crackMesh.visible = false;
      }
    }
    if (e.button === 2) {
      this.mouseRightHeld = false;
    }
    this.draggingLook = false;
  };

  private handleMouseMove = (e: MouseEvent) => {
    if (this.phase !== 'playing') return;
    const sensitivity = 0.0022 * this.lookSensitivity;

    if (this.pointerLocked) {
      this.yaw -= e.movementX * sensitivity;
      this.pitch -= e.movementY * sensitivity;
      this.pitch = Math.max(-Math.PI / 2 + 0.04, Math.min(Math.PI / 2 - 0.04, this.pitch));
    } else if (this.draggingLook) {
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.yaw -= dx * sensitivity * 1.4;
      this.pitch -= dy * sensitivity * 1.4;
      this.pitch = Math.max(-Math.PI / 2 + 0.04, Math.min(Math.PI / 2 - 0.04, this.pitch));
    }
  };

  private handleWheel = (e: WheelEvent) => {
    if (this.phase !== 'playing') return;
    const dir = e.deltaY > 0 ? 1 : -1;
    this.selectSlot((this.selectedSlot + dir + 9) % 9);
  };

  private tryImmediateAction() {
    this.swingTimer = 0.22;
    this.getPlayerAimRay(_rayOrigin, _rayDir);

    const voxelHit = this.world.raycastVoxel(_rayOrigin, _rayDir, 6.5);
    const maxMobReach = voxelHit ? Math.min(4.6, voxelHit.distance + 0.05) : 4.6;
    const hitMob = this.mobs.hitMobAtRay(_rayOrigin, _rayDir, maxMobReach);
    if (hitMob && !hitMob.tamed && hitMob.kind !== 'villager') {
      const knock = _rayDir.clone().setY(0).normalize();
      const baseDmg = this.heldBlockId !== BlockId.Air ? BLOCKS[this.heldBlockId]?.attackDamage ?? 3 : 3;
      let dmg = baseDmg + this.upgrades.sharpness * 2;
      const isCrit = !this.onGround && !this.isFlying && this.playerVel.y < -0.7;
      if (isCrit) {
        dmg = Math.round(dmg * 1.5);
        this.particles.burst(hitMob.pos.x, hitMob.pos.y + 1.1, hitMob.pos.z, '#facc15', 14, 3.8);
        soundEngine.playCritHit();
      } else {
        soundEngine.playDamage();
      }
      const killed = this.mobs.damageMob(hitMob, dmg, knock, this.particles, this.drops);
      this.hitstopTimer = isCrit ? 0.065 : 0.045;
      this.shakeTimer = 0.14;
      this.shakeIntensity = isCrit ? 0.065 : 0.045;
      if (killed && hitMob.kind === 'dreadlord') {
        this.showToast(UI_STRINGS[this.lang].toastDreadlordSlain);
        this.unlockMilestone('dreadlord_slayer');
      }
      return;
    }

    if (this.mode === 'creative' && voxelHit) {
      this.breakTargetBlock(voxelHit, false);
      this.mineCooldown = 0.18;
    } else if (!voxelHit) {
      soundEngine.playSwing();
    }
  }

  private breakTargetBlock(hit: VoxelHit, spawnDrop: boolean) {
    const def = BLOCKS[hit.blockId];
    if (!Number.isFinite(def.hardness)) return;

    if (hit.blockId === BlockId.BlastKeg) {
      this.activeExplosives = this.activeExplosives.filter(
        (t) => !(t.x === hit.x && t.y === hit.y && t.z === hit.z)
      );
    }
    if (hit.blockId === BlockId.PressurePlate) {
      this.pressedPlates.delete(`${hit.x},${hit.y},${hit.z}`);
    }

    // If breaking a Chest, spill contents (including unopened dungeon loot) into drops
    if (hit.blockId === BlockId.Chest) {
      this.spillAndClearChest(hit.x, hit.y, hit.z);
    }

    this.world.setBlock(hit.x, hit.y, hit.z, BlockId.Air);
    if (
      hit.blockId === BlockId.LeverOn ||
      hit.blockId === BlockId.LeverOff ||
      hit.blockId === BlockId.PressurePlate ||
      hit.blockId === BlockId.WireOn ||
      hit.blockId === BlockId.WireOff ||
      hit.blockId === BlockId.SignalLampOn ||
      hit.blockId === BlockId.SignalLampOff
    ) {
      const wasActive =
        hit.blockId === BlockId.LeverOn ||
        hit.blockId === BlockId.PressurePlate ||
        hit.blockId === BlockId.WireOn ||
        hit.blockId === BlockId.SignalLampOn;
      this.refreshCircuitsAround(hit.x, hit.y, hit.z, wasActive);
    }
    soundEngine.playBreak(def.sound);
    this.particles.burst(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5, def.particleColor, 14, 3.6);
    this.shakeTimer = 0.1;
    this.shakeIntensity = 0.025;
    this.blocksBroken++;
    if (this.blocksBroken >= 10) {
      this.unlockMilestone('first_harvest');
    }

    const fortuneChance = this.upgrades.fortune * 0.25;
    const fortuneBonus = fortuneChance > 0 && Math.random() < fortuneChance ? 1 : 0;

    if (spawnDrop && def.dropId !== BlockId.Air) {
      if (hit.blockId === BlockId.WheatMature) {
        this.drops.spawn(
          BlockId.Wheat,
          hit.x + 0.5,
          hit.y + 0.45,
          hit.z + 0.5,
          (Math.random() < 0.45 ? 2 : 1) + fortuneBonus
        );
        this.drops.spawn(BlockId.WheatSeeds, hit.x + 0.5, hit.y + 0.45, hit.z + 0.5, Math.random() < 0.5 ? 2 : 1);
      } else {
        const isFortuneOre =
          hit.blockId === BlockId.CoalOre ||
          hit.blockId === BlockId.IronOre ||
          hit.blockId === BlockId.CopperOre ||
          hit.blockId === BlockId.GoldOre ||
          hit.blockId === BlockId.DiamondOre;
        this.drops.spawn(
          def.dropId,
          hit.x + 0.5,
          hit.y + 0.45,
          hit.z + 0.5,
          1 + (isFortuneOre ? fortuneBonus : 0)
        );
        if ((hit.blockId === BlockId.OakLeaves || hit.blockId === BlockId.CherryLeaves) && Math.random() < 0.22) {
          this.drops.spawn(BlockId.Apple, hit.x + 0.5, hit.y + 0.45, hit.z + 0.5);
        } else if (hit.blockId === BlockId.Grass && Math.random() < 0.18) {
          this.drops.spawn(BlockId.WheatSeeds, hit.x + 0.5, hit.y + 0.45, hit.z + 0.5);
        } else if (hit.blockId === BlockId.TallGrass && Math.random() < 0.35) {
          this.drops.spawn(BlockId.WheatSeeds, hit.x + 0.5, hit.y + 0.45, hit.z + 0.5);
        }
      }
    }

    // Break unsupported crops, foliage, or floor circuits directly above removed block
    this.breakUnsupportedAbove(hit.x, hit.y, hit.z, spawnDrop, fortuneBonus);

    this.miningProgress = 0;
    this.miningBlockKey = '';
    this.crackMesh.visible = false;
    this.emitHud();
  }

  private breakUnsupportedAbove(bx: number, by: number, bz: number, spawnDrop: boolean, fortuneBonus: number) {
    const ay = by + 1;
    if (ay >= CHUNK_HEIGHT) return;
    const aboveId = this.world.getBlock(bx, ay, bz);
    if (
      aboveId !== BlockId.WheatStage1 &&
      aboveId !== BlockId.WheatMature &&
      aboveId !== BlockId.TallGrass &&
      aboveId !== BlockId.Wildflower &&
      aboveId !== BlockId.PressurePlate &&
      aboveId !== BlockId.WireOff &&
      aboveId !== BlockId.WireOn
    ) {
      return;
    }

    if (aboveId === BlockId.PressurePlate) {
      this.pressedPlates.delete(`${bx},${ay},${bz}`);
    }
    const wasActiveCircuit = aboveId === BlockId.PressurePlate || aboveId === BlockId.WireOn;
    this.world.setBlock(bx, ay, bz, BlockId.Air);
    if (wasActiveCircuit || aboveId === BlockId.WireOff) {
      this.refreshCircuitsAround(bx, ay, bz, wasActiveCircuit);
    }

    this.particles.burst(bx + 0.5, ay + 0.4, bz + 0.5, BLOCKS[aboveId].particleColor, 8, 2.5);
    if (!spawnDrop) return;

    if (aboveId === BlockId.WheatMature) {
      this.drops.spawn(BlockId.Wheat, bx + 0.5, ay + 0.35, bz + 0.5, 1 + fortuneBonus);
      this.drops.spawn(BlockId.WheatSeeds, bx + 0.5, ay + 0.35, bz + 0.5, 1);
    } else if (aboveId === BlockId.WheatStage1) {
      this.drops.spawn(BlockId.WheatSeeds, bx + 0.5, ay + 0.35, bz + 0.5, 1);
    } else if (aboveId === BlockId.TallGrass) {
      if (Math.random() < 0.35) {
        this.drops.spawn(BlockId.WheatSeeds, bx + 0.5, ay + 0.35, bz + 0.5, 1);
      }
    } else {
      const dropId = BLOCKS[aboveId].dropId;
      if (dropId !== BlockId.Air) {
        this.drops.spawn(dropId, bx + 0.5, ay + 0.35, bz + 0.5, 1);
      }
    }
  }

  private spillAndClearChest(x: number, y: number, z: number) {
    const key = `${x},${y},${z}`;
    const slots = this.world.lootChestCoords.has(key)
      ? this.getOrCreateChestSlots(key)
      : this.chests.get(key);
    if (slots) {
      for (const s of slots) {
        if (s && s.count > 0) {
          this.drops.spawn(s.blockId, x + 0.5, y + 0.5, z + 0.5, s.count);
        }
      }
      this.chests.delete(key);
    }
    this.world.lootChestCoords.delete(key);
  }

  private getOrCreateChestSlots(key: string): (InventorySlot | null)[] {
    let slots = this.chests.get(key);
    if (!slots) {
      slots = new Array(18).fill(null);
      if (this.world.lootChestCoords.has(key)) {
        // Pre-populate temple/dungeon loot chest
        slots[0] = { blockId: BlockId.IronIngot, count: 4 };
        slots[1] = { blockId: BlockId.GoldIngot, count: 3 };
        slots[2] = { blockId: BlockId.DiamondOre, count: 2 };
        slots[3] = { blockId: BlockId.Apple, count: 5 };
        slots[4] = { blockId: BlockId.Torch, count: 8 };
        slots[5] = { blockId: BlockId.Crystal, count: 2 };
      }
      this.chests.set(key, slots);
    }
    return slots;
  }

  private igniteBlastKeg(x: number, y: number, z: number, fuse = 3.0) {
    if (this.activeExplosives.some((t) => t.x === x && t.y === y && t.z === z)) return;
    this.activeExplosives.push({ x, y, z, timer: fuse });
    soundEngine.playLever();
    this.particles.burst(x + 0.5, y + 1.05, z + 0.5, '#fb923c', 12, 3.2);
    if (fuse >= 2.0) {
      this.showToast(UI_STRINGS[this.lang].toastBlastKegLit);
    }
  }

  private detonateBlastKeg(tx: number, ty: number, tz: number) {
    if (this.world.getBlock(tx, ty, tz) === BlockId.BlastKeg) {
      this.world.setBlock(tx, ty, tz, BlockId.Air);
    }
    soundEngine.playExplosion();
    this.particles.burst(tx + 0.5, ty + 0.6, tz + 0.5, '#f97316', 32, 7.5);
    this.particles.burst(tx + 0.5, ty + 0.6, tz + 0.5, '#e2e8f0', 22, 5.5);
    this.shakeTimer = 0.45;
    this.shakeIntensity = 0.14;

    const r = 3;
    const circuitSourcesToTurnOff: [number, number, number][] = [];
    const destroyedCoords: [number, number, number][] = [];
    for (let dy = -r; dy <= r; dy++) {
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.hypot(dx, dy, dz) > 3.2) continue;
          const bx = tx + dx;
          const by = ty + dy;
          const bz = tz + dz;
          if (by <= 0 || by >= CHUNK_HEIGHT) continue;
          const b = this.world.getBlock(bx, by, bz);
          if (
            b === BlockId.Air ||
            b === BlockId.Bedrock ||
            b === BlockId.Obsidian ||
            b === BlockId.Water ||
            b === BlockId.Lava ||
            b === BlockId.PortalBlock
          ) {
            continue;
          }
          if (b === BlockId.BlastKeg) {
            this.igniteBlastKeg(bx, by, bz, 0.25);
            continue;
          }
          if (b === BlockId.PressurePlate) {
            this.pressedPlates.delete(`${bx},${by},${bz}`);
          }
          if (b === BlockId.Chest) {
            this.spillAndClearChest(bx, by, bz);
          }
          if (
            b === BlockId.LeverOn ||
            b === BlockId.PressurePlate ||
            b === BlockId.WireOn ||
            b === BlockId.SignalLampOn
          ) {
            circuitSourcesToTurnOff.push([bx, by, bz]);
          }
          this.world.setBlock(bx, by, bz, BlockId.Air);
          destroyedCoords.push([bx, by, bz]);
          const def = BLOCKS[b];
          if (def.dropId !== BlockId.Air && Math.random() < 0.45) {
            this.drops.spawn(def.dropId, bx + 0.5, by + 0.4, bz + 0.5, 1);
          }
        }
      }
    }
    for (const [cx, cy, cz] of circuitSourcesToTurnOff) {
      this.refreshCircuitsAround(cx, cy, cz, true);
    }
    for (const [bx, by, bz] of destroyedCoords) {
      this.breakUnsupportedAbove(bx, by, bz, Math.random() < 0.45, 0);
    }

    const blastCenter = new THREE.Vector3(tx + 0.5, ty + 0.5, tz + 0.5);
    for (let i = this.mobs.mobs.length - 1; i >= 0; i--) {
      const m = this.mobs.mobs[i];
      if (m.kind === 'villager') continue;
      const dist = m.pos.distanceTo(blastCenter);
      if (dist <= 5.5) {
        const dir = m.pos.clone().sub(blastCenter).setY(0);
        if (dir.lengthSq() < 0.001) dir.set(0, 0, 1);
        dir.normalize();
        const dmg = Math.max(4, Math.round(20 * (1 - dist / 6)));
        this.mobs.damageMob(m, dmg, dir, this.particles, this.drops);
      }
    }

    const pDist = this.playerPos.distanceTo(blastCenter);
    if (pDist <= 5.5) {
      const dx = this.playerPos.x - blastCenter.x;
      const dz = this.playerPos.z - blastCenter.z;
      const len = Math.max(0.01, Math.hypot(dx, dz));
      const pDmg = Math.max(2, Math.round(14 * (1 - pDist / 6)));
      this.damagePlayer(pDmg, dx / len, dz / len, true);
    }
  }

  private isSignalSourceActive(x: number, y: number, z: number): boolean {
    const b = this.world.getBlock(x, y, z);
    if (b === BlockId.LeverOn) return true;
    if (b === BlockId.PressurePlate && this.pressedPlates.has(`${x},${y},${z}`)) return true;
    return false;
  }

  private isConductiveCircuitBlock(b: BlockId): boolean {
    return (
      b === BlockId.WireOff ||
      b === BlockId.WireOn ||
      b === BlockId.SignalLampOff ||
      b === BlockId.SignalLampOn
    );
  }

  private refreshCircuitsAround(sx: number, sy: number, sz: number, allowDoorClose = false) {
    const dirs: [number, number, number][] = [
      [1, 0, 0],
      [-1, 0, 0],
      [0, 1, 0],
      [0, -1, 0],
      [0, 0, 1],
      [0, 0, -1],
    ];
    const seeds: [number, number, number][] = [[sx, sy, sz]];
    for (const [dx, dy, dz] of dirs) {
      const nx = sx + dx;
      const ny = sy + dy;
      const nz = sz + dz;
      if (ny > 0 && ny < CHUNK_HEIGHT) {
        seeds.push([nx, ny, nz]);
      }
    }

    const evaluatedConductors = new Set<string>();
    const actuatorCoords = new Map<string, [number, number, number]>();
    let anyComponentWasPowered = false;

    for (const [seedX, seedY, seedZ] of seeds) {
      if (seedY <= 0 || seedY >= CHUNK_HEIGHT) continue;
      const seedKey = `${seedX},${seedY},${seedZ}`;
      const seedBlock = this.world.getBlock(seedX, seedY, seedZ);

      if (
        seedBlock === BlockId.DoorClosed ||
        seedBlock === BlockId.DoorOpen ||
        seedBlock === BlockId.BlastKeg
      ) {
        actuatorCoords.set(seedKey, [seedX, seedY, seedZ]);
        continue;
      }

      if (!this.isConductiveCircuitBlock(seedBlock) || evaluatedConductors.has(seedKey)) {
        continue;
      }

      const queue: [number, number, number][] = [[seedX, seedY, seedZ]];
      const component: [number, number, number, BlockId][] = [];
      evaluatedConductors.add(seedKey);
      let powered = false;
      let hadPoweredNode = false;
      let head = 0;

      while (head < queue.length && component.length < 96) {
        const [cx, cy, cz] = queue[head++];
        const cb = this.world.getBlock(cx, cy, cz);
        component.push([cx, cy, cz, cb]);
        if (cb === BlockId.WireOn || cb === BlockId.SignalLampOn) {
          hadPoweredNode = true;
        }

        for (const [dx, dy, dz] of dirs) {
          const nx = cx + dx;
          const ny = cy + dy;
          const nz = cz + dz;
          if (ny <= 0 || ny >= CHUNK_HEIGHT) continue;
          if (this.isSignalSourceActive(nx, ny, nz)) {
            powered = true;
            continue;
          }
          const nb = this.world.getBlock(nx, ny, nz);
          if (nb === BlockId.DoorClosed || nb === BlockId.DoorOpen || nb === BlockId.BlastKeg) {
            actuatorCoords.set(`${nx},${ny},${nz}`, [nx, ny, nz]);
            continue;
          }
          if (this.isConductiveCircuitBlock(nb)) {
            const nk = `${nx},${ny},${nz}`;
            if (!evaluatedConductors.has(nk)) {
              evaluatedConductors.add(nk);
              queue.push([nx, ny, nz]);
            }
          }
        }
      }

      if (hadPoweredNode) {
        anyComponentWasPowered = true;
      }

      for (const [cx, cy, cz, cb] of component) {
        if (cb === BlockId.WireOff || cb === BlockId.WireOn) {
          const target = powered ? BlockId.WireOn : BlockId.WireOff;
          if (cb !== target) this.world.setBlock(cx, cy, cz, target);
        } else if (cb === BlockId.SignalLampOff || cb === BlockId.SignalLampOn) {
          const target = powered ? BlockId.SignalLampOn : BlockId.SignalLampOff;
          if (cb !== target) this.world.setBlock(cx, cy, cz, target);
        }
      }
    }

    const canCloseDoors = allowDoorClose || anyComponentWasPowered;
    for (const [ax, ay, az] of actuatorCoords.values()) {
      const ab = this.world.getBlock(ax, ay, az);
      if (ab !== BlockId.DoorClosed && ab !== BlockId.DoorOpen && ab !== BlockId.BlastKeg) continue;
      let actuatorPowered = false;
      for (const [dx, dy, dz] of dirs) {
        const nx = ax + dx;
        const ny = ay + dy;
        const nz = az + dz;
        if (ny <= 0 || ny >= CHUNK_HEIGHT) continue;
        if (this.isSignalSourceActive(nx, ny, nz)) {
          actuatorPowered = true;
          break;
        }
        const nb = this.world.getBlock(nx, ny, nz);
        if (nb === BlockId.WireOn || nb === BlockId.SignalLampOn) {
          actuatorPowered = true;
          break;
        }
      }

      if (ab === BlockId.BlastKeg) {
        if (actuatorPowered) {
          this.igniteBlastKeg(ax, ay, az);
        }
      } else if (ab === BlockId.DoorClosed && actuatorPowered) {
        this.world.setBlock(ax, ay, az, BlockId.DoorOpen);
        soundEngine.playDoor();
      } else if (ab === BlockId.DoorOpen && !actuatorPowered && canCloseDoors) {
        this.world.setBlock(ax, ay, az, BlockId.DoorClosed);
        soundEngine.playDoor();
      }
    }
  }

  private stepExplosivesAndPlates(dt: number) {
    for (let i = this.activeExplosives.length - 1; i >= 0; i--) {
      const t = this.activeExplosives[i];
      t.timer -= dt;
      if (Math.random() < dt * 9) {
        this.particles.burst(t.x + 0.5, t.y + 1.05, t.z + 0.5, '#facc15', 3, 2.2);
      }
      if (t.timer <= 0) {
        this.activeExplosives.splice(i, 1);
        this.detonateBlastKeg(t.x, t.y, t.z);
      }
    }

    const px = Math.floor(this.playerPos.x);
    const py = Math.floor(this.playerPos.y + 0.05);
    const pz = Math.floor(this.playerPos.z);
    if (this.world.getBlock(px, py, pz) === BlockId.PressurePlate) {
      const k = `${px},${py},${pz}`;
      const wasPressed = this.pressedPlates.has(k);
      this.pressedPlates.set(k, 0.45);
      if (!wasPressed) {
        soundEngine.playLever();
        this.refreshCircuitsAround(px, py, pz, false);
      }
    }

    for (const [k, rem] of this.pressedPlates.entries()) {
      const next = rem - dt;
      if (next <= 0) {
        this.pressedPlates.delete(k);
        const [kx, ky, kz] = k.split(',').map(Number);
        if (this.world.getBlock(kx, ky, kz) === BlockId.PressurePlate) {
          soundEngine.playLever();
          this.refreshCircuitsAround(kx, ky, kz, true);
        }
      } else {
        this.pressedPlates.set(k, next);
      }
    }
  }

  private tryIgnitePortal(hx: number, hy: number, hz: number, nx: number, ny: number, nz: number): boolean {
    const startX = hx + nx;
    const startY = hy + ny;
    const startZ = hz + nz;
    const candidates: [number, number, number][] = [
      [startX, startY, startZ],
      [hx, hy + 1, hz],
    ];

    const isEmpty = (id: BlockId) => id === BlockId.Air || id === BlockId.PortalBlock;

    for (const [sx, sy, sz] of candidates) {
      if (!isEmpty(this.world.getBlock(sx, sy, sz))) continue;

      for (const plane of ['xy', 'zy'] as const) {
        const getAt = (u: number, v: number) =>
          plane === 'xy' ? this.world.getBlock(u, v, sz) : this.world.getBlock(sx, v, u);
        const centerU = plane === 'xy' ? sx : sz;

        let minU = centerU;
        let maxU = centerU;
        while (minU - 1 >= centerU - 6 && isEmpty(getAt(minU - 1, sy))) minU--;
        while (maxU + 1 <= centerU + 6 && isEmpty(getAt(maxU + 1, sy))) maxU++;
        const width = maxU - minU + 1;
        if (width < 1 || width > 6) continue;

        let minY = sy;
        let maxY = sy;
        while (minY - 1 >= sy - 6 && isEmpty(getAt(centerU, minY - 1))) minY--;
        while (maxY + 1 <= sy + 6 && isEmpty(getAt(centerU, maxY + 1))) maxY++;
        const height = maxY - minY + 1;
        if (height < 2 || height > 6) continue;

        let valid = true;
        for (let u = minU; u <= maxU && valid; u++) {
          if (getAt(u, minY - 1) !== BlockId.Obsidian || getAt(u, maxY + 1) !== BlockId.Obsidian) {
            valid = false;
          }
        }
        for (let v = minY; v <= maxY && valid; v++) {
          if (getAt(minU - 1, v) !== BlockId.Obsidian || getAt(maxU + 1, v) !== BlockId.Obsidian) {
            valid = false;
          }
          for (let u = minU; u <= maxU && valid; u++) {
            if (!isEmpty(getAt(u, v))) valid = false;
          }
        }
        if (!valid) continue;

        const facing = plane === 'xy' ? 0 : 1;
        for (let v = minY; v <= maxY; v++) {
          for (let u = minU; u <= maxU; u++) {
            const px = plane === 'xy' ? u : sx;
            const pz = plane === 'xy' ? sz : u;
            this.world.setFacing(px, v, pz, facing);
            this.world.setBlock(px, v, pz, BlockId.PortalBlock);
          }
        }
        soundEngine.playPortal();
        this.particles.burst(sx + 0.5, sy + 0.5, sz + 0.5, '#a855f7', 28, 4.5);
        this.showToast(UI_STRINGS[this.lang].toastPortalLit);
        return true;
      }
    }
    return false;
  }

  private checkPortalWarp(dt: number) {
    if (this.portalCooldown > 0) {
      this.portalCooldown = Math.max(0, this.portalCooldown - dt);
      return;
    }
    const bFeet = this.world.getBlock(this.playerPos.x, this.playerPos.y + 0.3, this.playerPos.z);
    const bTorso = this.world.getBlock(this.playerPos.x, this.playerPos.y + 1.1, this.playerPos.z);
    if (bFeet !== BlockId.PortalBlock && bTorso !== BlockId.PortalBlock) return;

    this.portalCooldown = 4.0;
    this.dismountRiding(true);
    soundEngine.playPortal();
    this.particles.burst(this.playerPos.x, this.playerPos.y + 1.0, this.playerPos.z, '#c084fc', 26, 4.6);

    const nearAbyss =
      this.inAbyss || Math.hypot(this.playerPos.x - ABYSS_CENTER.x, this.playerPos.z - ABYSS_CENTER.z) < 60;

    if (!nearAbyss) {
      this.prePortalPos = { x: this.playerPos.x, y: this.playerPos.y, z: this.playerPos.z };
      this.inAbyss = true;
      const destX = ABYSS_CENTER.x + 0.5;
      const destY = 74.2;
      const destZ = ABYSS_CENTER.z + 9.0;
      this.world.warmupAround(destX, destZ, 2);
      this.playerPos.set(destX, destY, destZ);
      this.playerVel.set(0, 0, 0);
      this.yaw = 0;

      const hasBoss = this.mobs.mobs.some(
        (m) => m.kind === 'dreadlord' && Math.hypot(m.pos.x - ABYSS_CENTER.x, m.pos.z - ABYSS_CENTER.z) < 50
      );
      if (!hasBoss) {
        this.mobs.spawnMob('dreadlord', ABYSS_CENTER.x + 0.5, 74.2, ABYSS_CENTER.z - 6.5);
      }
      this.showToast(UI_STRINGS[this.lang].toastEnteredAbyss);
      this.unlockMilestone('abyss_walker');
    } else {
      this.inAbyss = false;
      const candidateDest = this.prePortalPos ?? this.spawnPoint;
      const candidateInAbyss =
        Math.hypot(candidateDest.x - ABYSS_CENTER.x, candidateDest.z - ABYSS_CENTER.z) < 75;
      let dest = candidateDest;
      if (candidateInAbyss) {
        this.world.warmupAround(0.5, 0.5, 2);
        dest = { x: 0.5, y: this.world.getSurfaceHeight(0.5, 0.5) + 0.5, z: 0.5 };
      } else {
        this.world.warmupAround(dest.x, dest.z, 2);
      }
      let safeX = dest.x;
      let safeZ = dest.z;
      if (this.world.getBlock(safeX, dest.y + 0.5, safeZ) === BlockId.PortalBlock) {
        for (const [ox, oz] of [
          [0, 1.5],
          [0, -1.5],
          [1.5, 0],
          [-1.5, 0],
        ] as const) {
          if (
            this.world.getBlock(dest.x + ox, dest.y + 0.5, dest.z + oz) === BlockId.Air &&
            !this.collidesAt(dest.x + ox, dest.y, dest.z + oz, 1.74)
          ) {
            safeX = dest.x + ox;
            safeZ = dest.z + oz;
            break;
          }
        }
      }
      this.playerPos.set(safeX, dest.y, safeZ);
      this.playerVel.set(0, 0, 0);
      this.showToast(UI_STRINGS[this.lang].toastReturnedValley);
    }
    this.saveWorld();
    this.emitHud();
  }

  private tryInteractOrPlace(isRepeat = false) {
    if (this.placeCooldown > 0) return;

    this.getPlayerAimRay(_rayOrigin, _rayDir);
    const slot = this.hotbar[this.selectedSlot];
    const t = UI_STRINGS[this.lang];

    if (!isRepeat) {
      // 1. Check mob interactions (villager trade, saddle/ride stag, shear sheep, tame, breed)
      const voxelHit = this.world.raycastVoxel(_rayOrigin, _rayDir, 6.5);
      const maxMobReach = voxelHit ? Math.min(4.6, voxelHit.distance + 0.05) : 4.6;
      const hitMob = this.mobs.hitMobAtRay(_rayOrigin, _rayDir, maxMobReach);
      if (hitMob) {
        if (hitMob.kind === 'villager') {
          this.placeCooldown = 0.28;
          this.activeStation = { type: 'trader', key: 'village-trader', slots: [] };
          soundEngine.playChest();
          this.pauseGame();
          return;
        }
        if (slot?.blockId === BlockId.Saddle && hitMob.kind === 'stag' && hitMob.tamed && !hitMob.isBaby && !hitMob.saddled) {
          if (this.mobs.setStagSaddled(hitMob)) {
            soundEngine.playTame();
            this.placeCooldown = 0.28;
            if (this.mode === 'survival') {
              this.consumeFromStorage(BlockId.Saddle, 1, this.selectedSlot);
            }
            this.showToast(t.toastSaddled);
            return;
          }
        }
        if (hitMob.kind === 'stag' && hitMob.saddled && !this.ridingState) {
          this.dismountRiding(true);
          this.ridingState = {
            kind: 'stag',
            x: hitMob.pos.x,
            y: hitMob.pos.y,
            z: hitMob.pos.z,
            yaw: this.yaw + Math.PI,
            mob: hitMob,
          };
          this.playerPos.copy(hitMob.pos);
          this.isCrouching = false;
          this.touchCrouch = false;
          this.isFlying = false;
          this.placeCooldown = 0.3;
          soundEngine.playJump();
          this.emitHud();
          return;
        }
        if (slot?.blockId === BlockId.Shears && hitMob.kind === 'sheep') {
          if (this.mobs.shearSheep(hitMob, this.particles)) {
            this.drops.spawn(BlockId.Wool, hitMob.pos.x, hitMob.pos.y + 0.7, hitMob.pos.z, 2);
            soundEngine.playShear();
            this.swingTimer = 0.2;
            this.placeCooldown = 0.3;
            this.showToast(t.toastSheared);
            return;
          }
        }
        if (slot && slot.count > 0 && !hitMob.tamed && this.mobs.canTameWith(hitMob, slot.blockId)) {
          if (this.mobs.tameMob(hitMob, this.particles)) {
            soundEngine.playTame();
            this.placeCooldown = 0.28;
            if (this.mode === 'survival') {
              this.consumeFromStorage(slot.blockId, 1, this.selectedSlot);
            }
            this.showToast(`${getMobLabel(hitMob.kind, this.lang)} ${t.toastTamedSuffix}`);
            this.unlockMilestone('beast_tamer');
            return;
          }
        }
        if (slot && slot.count > 0 && hitMob.tamed) {
          const breedRes = this.mobs.tryBreedFeed(hitMob, slot.blockId, this.particles);
          if (breedRes) {
            soundEngine.playTame();
            this.placeCooldown = 0.28;
            if (this.mode === 'survival') {
              this.consumeFromStorage(slot.blockId, 1, this.selectedSlot);
            }
            this.showToast(breedRes === 'bred' ? t.toastBred : t.toastFedBreed);
            return;
          }
        }
      }

      // 2. Check interacting with targeted functional block
      if (this.currentHit) {
        const hit = this.currentHit;
        const targetDef = BLOCKS[hit.blockId];
        if (targetDef.interactable) {
          this.placeCooldown = 0.25;
          if (targetDef.interactable === 'door') {
            const nextId = hit.blockId === BlockId.DoorClosed ? BlockId.DoorOpen : BlockId.DoorClosed;
            this.world.setBlock(hit.x, hit.y, hit.z, nextId);
            soundEngine.playDoor();
            this.swingTimer = 0.16;
            this.emitHud();
            return;
          }
          if (targetDef.interactable === 'bed') {
            this.spawnPoint = { x: hit.x + 0.5, y: hit.y + 0.6, z: hit.z + 0.5 };
            const isNightOrDusk = this.timeOfDay < 0.22 || this.timeOfDay > 0.72;
            if (isNightOrDusk) {
              this.timeOfDay = 0.25;
              this.dayCount++;
              this.hp = this.maxHp;
              this.showToast(t.toastRestedDawn);
            } else {
              this.showToast(t.toastRespawnBed);
            }
            this.saveWorld();
            return;
          }
          if (targetDef.interactable === 'chest') {
            const key = `${hit.x},${hit.y},${hit.z}`;
            const slots = this.getOrCreateChestSlots(key);
            this.activeStation = {
              type: 'chest',
              key,
              slots: slots.map((s) => (s ? { ...s } : null)),
            };
            soundEngine.playChest();
            this.pauseGame();
            return;
          }
          if (targetDef.interactable === 'furnace') {
            const key = `${hit.x},${hit.y},${hit.z}`;
            this.activeStation = {
              type: 'furnace',
              key,
              slots: [],
            };
            soundEngine.playChest();
            this.pauseGame();
            return;
          }
          if (targetDef.interactable === 'enchant') {
            this.activeStation = {
              type: 'enchant',
              key: `${hit.x},${hit.y},${hit.z}`,
              slots: [],
            };
            soundEngine.playEnchant();
            this.pauseGame();
            return;
          }
          if (targetDef.interactable === 'brewing') {
            this.activeStation = {
              type: 'brewing',
              key: `${hit.x},${hit.y},${hit.z}`,
              slots: [],
            };
            soundEngine.playBrew();
            this.pauseGame();
            return;
          }
          if (targetDef.interactable === 'lever') {
            const nextId = hit.blockId === BlockId.LeverOff ? BlockId.LeverOn : BlockId.LeverOff;
            const active = nextId === BlockId.LeverOn;
            this.world.setBlock(hit.x, hit.y, hit.z, nextId);
            soundEngine.playLever();
            this.swingTimer = 0.16;
            this.refreshCircuitsAround(hit.x, hit.y, hit.z, !active);
            this.emitHud();
            return;
          }
          if (targetDef.interactable === 'explosive') {
            this.igniteBlastKeg(hit.x, hit.y, hit.z);
            this.swingTimer = 0.18;
            this.emitHud();
            return;
          }
          if (targetDef.interactable === 'campfire') {
            if (slot && slot.count > 0 && slot.blockId === BlockId.RawMeat) {
              if (this.mode === 'survival') {
                this.consumeFromStorage(BlockId.RawMeat, 1, this.selectedSlot);
              }
              if (!this.addItemToInventory(BlockId.CookedMeat, 1)) {
                this.drops.spawn(BlockId.CookedMeat, hit.x + 0.5, hit.y + 0.55, hit.z + 0.5, 1);
              }
              soundEngine.playSmelt();
              this.swingTimer = 0.2;
              this.particles.burst(hit.x + 0.5, hit.y + 0.48, hit.z + 0.5, '#fb923c', 12, 3.0);
              this.showToast(t.toastCampfireCooked);
              this.unlockMilestone('master_chef');
            } else {
              this.particles.burst(hit.x + 0.5, hit.y + 0.45, hit.z + 0.5, '#fb923c', 8, 2.4);
              this.showToast(t.toastCampfireWarm);
            }
            this.emitHud();
            return;
          }
        }

        // 2b. Check igniting an Obsidian portal frame with Crystal or FireCharm
        if (
          hit.blockId === BlockId.Obsidian &&
          slot &&
          slot.count > 0 &&
          (slot.blockId === BlockId.Crystal || slot.blockId === BlockId.FireCharm)
        ) {
          if (this.tryIgnitePortal(hit.x, hit.y, hit.z, hit.nx, hit.ny, hit.nz)) {
            this.placeCooldown = 0.35;
            this.swingTimer = 0.2;
            if (this.mode === 'survival' && slot.blockId === BlockId.Crystal) {
              this.consumeFromStorage(BlockId.Crystal, 1, this.selectedSlot);
            }
            this.emitHud();
            return;
          }
          if (slot.blockId === BlockId.FireCharm) {
            this.placeCooldown = 0.35;
            this.showToast(t.toastPortalNoFrame);
            return;
          }
        }
      }

      // 3. Check launching a Boat on/near Water
      if (slot && slot.count > 0 && slot.blockId === BlockId.Boat && !this.ridingState) {
        let waterPos: { x: number; y: number; z: number } | null = null;
        for (let d = 1.0; d <= 5.5; d += 0.5) {
          const sx = _rayOrigin.x + _rayDir.x * d;
          const sy = _rayOrigin.y + _rayDir.y * d;
          const sz = _rayOrigin.z + _rayDir.z * d;
          const surfaceY = this.findWaterSurfaceY(sx, sy, sz);
          if (surfaceY !== null) {
            waterPos = { x: Math.floor(sx) + 0.5, y: surfaceY, z: Math.floor(sz) + 0.5 };
            break;
          }
        }
        if (!waterPos) {
          const selfSurfaceY = this.findWaterSurfaceY(this.playerPos.x, this.playerPos.y + 0.1, this.playerPos.z);
          if (selfSurfaceY !== null) {
            waterPos = { x: this.playerPos.x, y: selfSurfaceY, z: this.playerPos.z };
          }
        }
        if (waterPos && !this.collidesAt(waterPos.x, waterPos.y, waterPos.z, 1.74)) {
          const boatMesh = createBoatMesh();
          boatMesh.position.set(waterPos.x, waterPos.y, waterPos.z);
          boatMesh.rotation.y = this.yaw;
          this.scene.add(boatMesh);
          this.ridingState = {
            kind: 'boat',
            x: waterPos.x,
            y: waterPos.y,
            z: waterPos.z,
            yaw: this.yaw,
            mesh: boatMesh,
          };
          this.playerPos.set(waterPos.x, waterPos.y + 0.02, waterPos.z);
          this.isCrouching = false;
          this.touchCrouch = false;
          this.isFlying = false;
          if (this.mode === 'survival') {
            this.consumeFromStorage(BlockId.Boat, 1, this.selectedSlot);
          }
          soundEngine.playSplash();
          this.placeCooldown = 0.35;
          this.emitHud();
          return;
        }
      }

      // 3b. Check drinking Potions
      if (slot && slot.count > 0 && BLOCKS[slot.blockId].potionEffect) {
        const eff = BLOCKS[slot.blockId].potionEffect;
        if (eff === 'heal') {
          if (this.mode === 'survival' && this.hp >= this.maxHp) return;
          this.hp = Math.min(this.maxHp, this.hp + 10);
        } else if (eff === 'speed') {
          this.buffs.speed = 45;
        } else if (eff === 'jump') {
          this.buffs.jump = 45;
        } else if (eff === 'nightvision') {
          this.buffs.nightVision = 60;
        }
        soundEngine.playBrew();
        this.swingTimer = 0.22;
        this.placeCooldown = 0.32;
        if (this.mode === 'survival') {
          this.consumeFromStorage(slot.blockId, 1, this.selectedSlot);
        }
        this.showToast(`${t.toastPotionDrunk} ${getBlockName(slot.blockId, this.lang)}`);
        this.emitHud();
        return;
      }

      // 4. Check firing Hunting Bow
      if (slot && slot.count > 0 && slot.blockId === BlockId.Bow) {
        const hasArrows = this.mode === 'creative' || (this.storage.get(BlockId.Arrow) || 0) > 0;
        if (!hasArrows) {
          this.placeCooldown = 0.35;
          this.showToast(t.toastNoArrows);
          return;
        }
        if (this.mode === 'survival') {
          this.consumeFromStorage(BlockId.Arrow, 1);
        }
        const spawnOrigin = _rayOrigin.clone().addScaledVector(_rayDir, 0.55);
        this.projectiles.spawn('arrow', spawnOrigin, _rayDir, 27, 7 + this.upgrades.sharpness * 2);
        soundEngine.playBowShoot();
        this.swingTimer = 0.2;
        this.placeCooldown = 0.34;
        this.emitHud();
        return;
      }

      // 5. Check Garden Hoe tilling Grass/Dirt -> Farmland
      if (slot && slot.count > 0 && slot.blockId === BlockId.Hoe && this.currentHit) {
        const hit = this.currentHit;
        if (
          (hit.blockId === BlockId.Grass || hit.blockId === BlockId.Dirt) &&
          this.world.getBlock(hit.x, hit.y + 1, hit.z) === BlockId.Air
        ) {
          this.world.setBlock(hit.x, hit.y, hit.z, BlockId.Farmland);
          soundEngine.playPlace('dirt');
          this.particles.burst(hit.x + 0.5, hit.y + 1.0, hit.z + 0.5, '#5c3c22', 8, 2.2);
          if (hit.blockId === BlockId.Grass && Math.random() < 0.28) {
            this.drops.spawn(BlockId.WheatSeeds, hit.x + 0.5, hit.y + 1.1, hit.z + 0.5, 1);
          }
          this.swingTimer = 0.2;
          this.placeCooldown = 0.24;
          this.emitHud();
          return;
        }
      }

      // 6. Check planting WheatSeeds on Farmland
      if (slot && slot.count > 0 && slot.blockId === BlockId.WheatSeeds && this.currentHit) {
        const hit = this.currentHit;
        const plantX = hit.blockId === BlockId.Farmland ? hit.x : hit.x + hit.nx;
        const plantY = hit.blockId === BlockId.Farmland ? hit.y + 1 : hit.y + hit.ny;
        const plantZ = hit.blockId === BlockId.Farmland ? hit.z : hit.z + hit.nz;
        if (
          this.world.getBlock(plantX, plantY - 1, plantZ) === BlockId.Farmland &&
          this.world.getBlock(plantX, plantY, plantZ) === BlockId.Air
        ) {
          this.world.setBlock(plantX, plantY, plantZ, BlockId.WheatStage1);
          soundEngine.playPlace('grass');
          this.swingTimer = 0.16;
          this.placeCooldown = 0.22;
          if (this.mode === 'survival') {
            this.consumeFromStorage(BlockId.WheatSeeds, 1, this.selectedSlot);
          }
          this.emitHud();
          return;
        }
      }

      // 7. Check eating held food in Survival
      if (slot && slot.count > 0) {
        const def = BLOCKS[slot.blockId];
        if (def.foodHunger && (this.mode === 'survival' && (this.hunger < 20 || this.hp < this.maxHp))) {
          this.hunger = Math.min(20, this.hunger + def.foodHunger);
          if (def.foodHeal) {
            this.hp = Math.min(this.maxHp, this.hp + def.foodHeal);
          }
          soundEngine.playEat();
          this.swingTimer = 0.22;
          this.placeCooldown = 0.28;
          this.consumeFromStorage(slot.blockId, 1, this.selectedSlot);
          const itemLabel = getBlockName(slot.blockId, this.lang);
          const eatMsg = `${t.toastAtePrefix ? `${t.toastAtePrefix} ` : ''}${itemLabel}${t.toastAteSuffix}`;
          this.showToast(eatMsg);
          return;
        }
      }
    }

    // 8. Standard block placement (with directional facing)
    if (!this.currentHit || !slot || slot.count <= 0) return;
    if (this.currentHit.nx === 0 && this.currentHit.ny === 0 && this.currentHit.nz === 0) return;
    const def = BLOCKS[slot.blockId];
    if (!def.placeable) return;

    const tx = this.currentHit.x + this.currentHit.nx;
    const ty = this.currentHit.y + this.currentHit.ny;
    const tz = this.currentHit.z + this.currentHit.nz;
    if (ty <= 0 || ty >= CHUNK_HEIGHT) return;

    if (
      slot.blockId === BlockId.TallGrass ||
      slot.blockId === BlockId.Wildflower ||
      slot.blockId === BlockId.PressurePlate ||
      slot.blockId === BlockId.WireOff
    ) {
      const below = this.world.getBlock(tx, ty - 1, tz);
      if (!BLOCKS[below].solid) return;
    }

    if (def.solid) {
      const pxMin = this.playerPos.x - 0.3;
      const pxMax = this.playerPos.x + 0.3;
      const pyMin = this.playerPos.y;
      const pyMax = this.playerPos.y + (this.isCrouching ? 1.46 : 1.74);
      const pzMin = this.playerPos.z - 0.3;
      const pzMax = this.playerPos.z + 0.3;
      const solidTop =
        def.shape === 'fence'
          ? ty + 1.25
          : def.shape === 'slab'
            ? ty + 0.5
            : def.shape === 'bed'
              ? ty + 0.55
              : def.shape === 'campfire'
                ? ty + 0.34
                : ty + 1;

      if (tx + 1 > pxMin && tx < pxMax && solidTop > pyMin && ty < pyMax && tz + 1 > pzMin && tz < pzMax) {
        return;
      }
    }

    const facing = ((Math.round(this.yaw / (Math.PI / 2)) % 4) + 4) % 4;
    if (
      slot.blockId === BlockId.Chest ||
      slot.blockId === BlockId.Furnace ||
      slot.blockId === BlockId.DoorClosed ||
      slot.blockId === BlockId.Ladder ||
      slot.blockId === BlockId.LeverOff ||
      slot.blockId === BlockId.OakStairs ||
      slot.blockId === BlockId.StoneStairs ||
      slot.blockId === BlockId.EnchantTable ||
      slot.blockId === BlockId.BrewingStand ||
      slot.blockId === BlockId.JackOLantern
    ) {
      this.world.setFacing(tx, ty, tz, facing);
    }

    if (this.world.setBlock(tx, ty, tz, slot.blockId)) {
      soundEngine.playPlace(def.sound);
      this.swingTimer = 0.2;
      this.placeCooldown = 0.16;
      this.blocksPlaced++;
      if (this.blocksPlaced >= 100) {
        this.unlockMilestone('architect');
      }

      if (
        slot.blockId === BlockId.WireOff ||
        slot.blockId === BlockId.SignalLampOff ||
        slot.blockId === BlockId.DoorClosed ||
        slot.blockId === BlockId.BlastKeg
      ) {
        this.refreshCircuitsAround(tx, ty, tz, false);
      }

      if (this.mode === 'survival') {
        slot.count--;
        if (slot.count <= 0) {
          this.hotbar[this.selectedSlot] = null;
        }
        this.syncStorageFromInventory();
        this.syncHeldItemMesh();
      }
      this.emitHud();
    }
  }

  private getBlockCollisionTopOffsetAt(
    id: BlockId,
    bx: number,
    by: number,
    bz: number,
    px: number,
    pz: number,
    radius = 0.3
  ): number {
    const s = BLOCKS[id].shape;
    if (s === 'slab') return 0.5;
    if (s === 'bed') return 0.55;
    if (s === 'fence') return 1.25;
    if (s === 'campfire') return 0.34;
    if (s === 'stairs') {
      const facing = this.world.getFacing(bx, by, bz);
      let ux0 = 0;
      let uz0 = 0;
      let ux1 = 1;
      let uz1 = 0.5;
      if (facing === 1) {
        ux0 = 0;
        uz0 = 0;
        ux1 = 0.5;
        uz1 = 1;
      } else if (facing === 2) {
        ux0 = 0;
        uz0 = 0.5;
        ux1 = 1;
        uz1 = 1;
      } else if (facing === 3) {
        ux0 = 0.5;
        uz0 = 0;
        ux1 = 1;
        uz1 = 1;
      }
      const overlapsUpper =
        px + radius > bx + ux0 &&
        px - radius < bx + ux1 &&
        pz + radius > bz + uz0 &&
        pz - radius < bz + uz1;
      return overlapsUpper ? 1.0 : 0.5;
    }
    return 1.0;
  }

  private collidesAt(x: number, y: number, z: number, height = 1.74): boolean {
    const r = 0.3;
    const minX = Math.floor(x - r);
    const maxX = Math.floor(x + r);
    const minY = Math.max(0, Math.floor(y + 0.002) - 1);
    const maxY = Math.floor(y + height);
    const minZ = Math.floor(z - r);
    const maxZ = Math.floor(z + r);

    for (let by = minY; by <= maxY; by++) {
      for (let bz = minZ; bz <= maxZ; bz++) {
        for (let bx = minX; bx <= maxX; bx++) {
          const b = this.world.getBlock(bx, by, bz);
          if (BLOCKS[b].solid) {
            const topY = by + this.getBlockCollisionTopOffsetAt(b, bx, by, bz, x, z, r);
            if (y < topY - 0.001 && y + height > by + 0.001) {
              return true;
            }
          }
        }
      }
    }
    return false;
  }

  private hasFloorSupport(x: number, y: number, z: number): boolean {
    const r = 0.28;
    const maxBy = Math.floor(y - 0.05);
    const minBy = Math.max(0, maxBy - 1);
    const minX = Math.floor(x - r);
    const maxX = Math.floor(x + r);
    const minZ = Math.floor(z - r);
    const maxZ = Math.floor(z + r);
    for (let by = minBy; by <= maxBy; by++) {
      for (let bz = minZ; bz <= maxZ; bz++) {
        for (let bx = minX; bx <= maxX; bx++) {
          const b = this.world.getBlock(bx, by, bz);
          if (BLOCKS[b].solid) {
            const top = by + this.getBlockCollisionTopOffsetAt(b, bx, by, bz, x, z, r);
            if (top >= y - 0.08 && top <= y + 0.08) return true;
          }
        }
      }
    }
    return false;
  }

  private getHighestSupportingY(x: number, nextY: number, z: number): number {
    const r = 0.3;
    const baseMinBy = Math.floor(nextY + 0.002);
    const minBy = Math.max(0, baseMinBy - 1);
    const maxBy = Math.max(baseMinBy, Math.floor(this.playerPos.y + 0.1));
    const minX = Math.floor(x - r);
    const maxX = Math.floor(x + r);
    const minZ = Math.floor(z - r);
    const maxZ = Math.floor(z + r);
    let highest = baseMinBy + 1;
    let found = false;
    for (let by = minBy; by <= maxBy; by++) {
      for (let bz = minZ; bz <= maxZ; bz++) {
        for (let bx = minX; bx <= maxX; bx++) {
          const b = this.world.getBlock(bx, by, bz);
          if (BLOCKS[b].solid) {
            const top = by + this.getBlockCollisionTopOffsetAt(b, bx, by, bz, x, z, r);
            if (nextY < top - 0.001 && top <= this.playerPos.y + 0.2 && (!found || top > highest)) {
              highest = top;
              found = true;
            }
          }
        }
      }
    }
    return found ? highest : baseMinBy + 1;
  }

  private findStepUpSurfaceY(x: number, baseY: number, z: number, height: number, maxStep = 0.56): number | null {
    const r = 0.3;
    const minBy = Math.max(0, Math.floor(baseY + 0.002) - 1);
    const maxBy = Math.floor(baseY + maxStep);
    const minX = Math.floor(x - r);
    const maxX = Math.floor(x + r);
    const minZ = Math.floor(z - r);
    const maxZ = Math.floor(z + r);
    let bestTop: number | null = null;
    for (let by = minBy; by <= maxBy; by++) {
      for (let bz = minZ; bz <= maxZ; bz++) {
        for (let bx = minX; bx <= maxX; bx++) {
          const b = this.world.getBlock(bx, by, bz);
          if (BLOCKS[b].solid) {
            const top = by + this.getBlockCollisionTopOffsetAt(b, bx, by, bz, x, z, r);
            if (top > baseY + 0.001 && top <= baseY + maxStep) {
              if (bestTop === null || top > bestTop) {
                bestTop = top;
              }
            }
          }
        }
      }
    }
    if (bestTop === null) return null;
    return !this.collidesAt(x, bestTop, z, height) ? bestTop : null;
  }

  private updatePlayerPhysics(dt: number) {
    const keyLookSpeed = 2.0;
    if (this.heldKeys.has('ArrowLeft')) this.yaw += keyLookSpeed * dt;
    if (this.heldKeys.has('ArrowRight')) this.yaw -= keyLookSpeed * dt;
    if (this.heldKeys.has('ArrowUp')) this.pitch = Math.min(Math.PI / 2 - 0.05, this.pitch + keyLookSpeed * 0.7 * dt);
    if (this.heldKeys.has('ArrowDown')) this.pitch = Math.max(-Math.PI / 2 + 0.05, this.pitch - keyLookSpeed * 0.7 * dt);

    _forward.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    _right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));

    let moveF = this.touchMoveY + this.gamepadMoveY;
    let moveR = this.touchMoveX + this.gamepadMoveX;
    if (this.heldKeys.has('KeyW')) moveF += 1;
    if (this.heldKeys.has('KeyS')) moveF -= 1;
    if (this.heldKeys.has('KeyD')) moveR += 1;
    if (this.heldKeys.has('KeyA')) moveR -= 1;

    const rawLen = Math.hypot(moveF, moveR);
    if (rawLen > 1) {
      moveF /= rawLen;
      moveR /= rawLen;
    }

    // Dismount Boat / Stag if crouching or pressing Shift while riding
    if (
      this.ridingState &&
      (this.heldKeys.has('KeyC') ||
        this.heldKeys.has('ShiftLeft') ||
        this.heldKeys.has('ShiftRight') ||
        this.touchCrouch ||
        this.gamepadCrouchHeld)
    ) {
      this.dismountRiding();
      this.touchCrouch = false;
    }

    const wantCrouch =
      !this.ridingState &&
      (this.heldKeys.has('KeyC') || this.touchCrouch || this.gamepadCrouchHeld) &&
      !this.isFlying;
    if (!wantCrouch && this.isCrouching && this.collidesAt(this.playerPos.x, this.playerPos.y, this.playerPos.z, 1.74)) {
      this.isCrouching = true;
    } else {
      this.isCrouching = wantCrouch;
    }

    const speedBuffMult = this.buffs.speed > 0 ? 1.35 : 1.0;
    const jumpVel = this.ridingState?.kind === 'stag' ? 9.4 : this.buffs.jump > 0 ? 11.2 : 8.45;
    const canSprint = this.mode === 'creative' || this.hunger > 4;
    const keySprint = this.heldKeys.has('ShiftLeft') || this.heldKeys.has('ShiftRight') || this.wDoubleTapSprint;
    const sprinting =
      canSprint &&
      (keySprint ||
        ((this.touchSprint || this.touchSprintLock || this.gamepadSprintLock) && moveF > 0.25)) &&
      !this.isFlying &&
      !this.isCrouching &&
      !this.ridingState &&
      rawLen > 0.1;
    this.isSprinting = sprinting;

    const initialBoatWaterY =
      this.ridingState?.kind === 'boat'
        ? this.findWaterSurfaceY(this.playerPos.x, this.playerPos.y + 0.1, this.playerPos.z)
        : null;
    const boatInWaterInit = initialBoatWaterY !== null;
    const baseSpeed =
      this.ridingState?.kind === 'boat'
        ? (boatInWaterInit ? 9.4 : 2.3)
        : this.ridingState?.kind === 'stag'
          ? 8.9 * speedBuffMult
          : (this.isFlying ? 11.5 : this.isCrouching ? 2.45 : sprinting ? 7.4 : 4.9) * speedBuffMult;

    const targetFov = this.isFlying ? 78 : sprinting || this.ridingState ? 80 : 72;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 10, dt);
      this.camera.updateProjectionMatrix();
    }

    const targetEye = this.ridingState?.kind === 'stag' ? 2.08 : this.ridingState?.kind === 'boat' ? 1.48 : this.isCrouching ? 1.28 : 1.54;
    this.eyeHeight = THREE.MathUtils.damp(this.eyeHeight, targetEye, 16, dt);
    this.landingDip = THREE.MathUtils.damp(this.landingDip, 0, 14, dt);

    const wishX = (_forward.x * moveF + _right.x * moveR) * baseSpeed;
    const wishZ = (_forward.z * moveF + _right.z * moveR) * baseSpeed;

    const subSteps = Math.max(1, Math.min(8, Math.ceil(dt / 0.0125)));
    const stepDt = dt / subSteps;
    const playerRadius = 0.3;
    const playerHeight = this.isCrouching ? 1.46 : 1.74;
    const stepMax = this.ridingState?.kind === 'stag' ? 1.05 : 0.56;

    for (let s = 0; s < subSteps; s++) {
      for (const mob of this.mobs.mobs) {
        if (this.ridingState?.mob === mob) continue;
        if (MOB_SPECS[mob.kind].aquatic && mob.kind === 'fish') continue;
        const dx = this.playerPos.x - mob.pos.x;
        const dz = this.playerPos.z - mob.pos.z;
        const d2 = dx * dx + dz * dz;
        const minSep = 0.66;
        if (d2 > 0.0001 && d2 < minSep * minSep && Math.abs(this.playerPos.y - mob.pos.y) < 1.6) {
          const d = Math.sqrt(d2);
          const push = (minSep - d) * 14 * stepDt;
          this.playerVel.x += (dx / d) * push;
          this.playerVel.z += (dz / d) * push;
        }
      }

      const feetBlock = this.world.getBlock(this.playerPos.x, this.playerPos.y + 0.2, this.playerPos.z);
      const belowFeetBlock = this.world.getBlock(this.playerPos.x, this.playerPos.y - 0.12, this.playerPos.z);
      const waistBlock = this.world.getBlock(this.playerPos.x, this.playerPos.y + 0.85, this.playerPos.z);
      const headBlock = this.world.getBlock(this.playerPos.x, this.playerPos.y + Math.min(1.6, this.eyeHeight), this.playerPos.z);
      const inWater = (feetBlock === BlockId.Water || waistBlock === BlockId.Water) && this.ridingState?.kind !== 'boat';
      const jumpInputHeld = this.heldKeys.has('Space') || this.touchJumpHeld || this.gamepadJumpHeld;
      const downInputHeld =
        this.heldKeys.has('KeyC') || this.touchCrouch || this.touchDescendHeld || this.gamepadCrouchHeld;
      const climbInput = jumpInputHeld || downInputHeld;
      const onLadder =
        !this.isFlying &&
        !this.ridingState &&
        (BLOCKS[feetBlock].climbable || BLOCKS[waistBlock].climbable || (climbInput && BLOCKS[belowFeetBlock].climbable));
      const wasUnderwater = this.isUnderwater;
      this.isUnderwater = headBlock === BlockId.Water;
      if (inWater && !wasUnderwater && this.playerVel.y < -4) {
        soundEngine.playSplash();
      }

      const accel = this.isFlying ? 14 : this.ridingState?.kind === 'boat' ? 7 : inWater ? 8 : onLadder ? 14 : this.onGround ? 18 : 6.5;
      this.playerVel.x = THREE.MathUtils.damp(this.playerVel.x, wishX, accel, stepDt);
      this.playerVel.z = THREE.MathUtils.damp(this.playerVel.z, wishZ, accel, stepDt);

      const boatWaterY =
        this.ridingState?.kind === 'boat'
          ? this.findWaterSurfaceY(this.playerPos.x, this.playerPos.y + 0.1, this.playerPos.z)
          : null;
      if (this.ridingState?.kind === 'boat') {
        if (boatWaterY !== null) {
          this.playerVel.y = (boatWaterY - this.playerPos.y) * 9;
          this.onGround = true;
        } else {
          this.playerVel.y = Math.max(-38, this.playerVel.y - 24 * stepDt);
        }
      } else if (this.isFlying) {
        let flyY = 0;
        if (jumpInputHeld) flyY += 8.5;
        if (this.heldKeys.has('ShiftLeft') || this.heldKeys.has('ShiftRight') || downInputHeld) flyY -= 8.5;
        this.playerVel.y = THREE.MathUtils.damp(this.playerVel.y, flyY, 12, stepDt);
      } else if (onLadder) {
        let climbY = 0;
        if (jumpInputHeld) climbY = 5.4;
        else if (downInputHeld) climbY = -3.8;
        this.playerVel.y = THREE.MathUtils.damp(this.playerVel.y, climbY, 14, stepDt);
      } else if (inWater) {
        const waterDrag = Math.exp(-4.2 * stepDt);
        this.playerVel.x *= waterDrag;
        this.playerVel.z *= waterDrag;

        const isAtSurface = waistBlock === BlockId.Water && headBlock === BlockId.Air;
        if (jumpInputHeld) {
          const movingIntoShore = Math.abs(moveF) > 0.1 || Math.abs(moveR) > 0.1;
          const targetSwimY = isAtSurface ? (movingIntoShore ? 6.2 : 2.5) : 5.1;
          this.playerVel.y = THREE.MathUtils.damp(this.playerVel.y, targetSwimY, 10, stepDt);
        } else {
          this.playerVel.y -= 7.2 * stepDt;
          this.playerVel.y = Math.max(-3.6, this.playerVel.y);
        }
      } else {
        this.playerVel.y = Math.max(-38, this.playerVel.y - 24 * stepDt);
        if (this.onGround) {
          this.coyoteTimer = 0.1;
        } else {
          this.coyoteTimer = Math.max(0, this.coyoteTimer - stepDt);
        }
        if (this.jumpBufferTimer > 0) {
          this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - stepDt);
          if (this.coyoteTimer > 0) {
            this.playerVel.y = jumpVel;
            this.onGround = false;
            this.coyoteTimer = 0;
            this.jumpBufferTimer = 0;
            soundEngine.playJump();
          }
        }
      }

      const prevYVel = this.playerVel.y;
      let steppedThisSubstep = false;

      // X axis + single-step slab/stairs/stag step-up + optional Auto-Jump for 1m ledges
      const nextX = this.playerPos.x + this.playerVel.x * stepDt;
      if (!this.collidesAt(nextX, this.playerPos.y, this.playerPos.z, playerHeight)) {
        if (
          this.isCrouching &&
          this.onGround &&
          this.hasFloorSupport(this.playerPos.x, this.playerPos.y, this.playerPos.z) &&
          !this.hasFloorSupport(nextX, this.playerPos.y, this.playerPos.z)
        ) {
          this.playerVel.x = 0;
        } else {
          this.playerPos.x = nextX;
        }
      } else {
        const stepY =
          this.onGround || onLadder
            ? this.findStepUpSurfaceY(nextX, this.playerPos.y, this.playerPos.z, playerHeight, stepMax)
            : null;
        if (stepY !== null) {
          this.playerPos.x = nextX;
          this.playerPos.y = stepY;
          steppedThisSubstep = true;
        } else {
          if (
            this.autoJump &&
            this.onGround &&
            !this.isFlying &&
            !this.isCrouching &&
            !inWater &&
            !onLadder &&
            rawLen > 0.25 &&
            Math.abs(wishX) > 0.5 &&
            !this.collidesAt(this.playerPos.x, this.playerPos.y + 1.05, this.playerPos.z, playerHeight) &&
            !this.collidesAt(nextX, this.playerPos.y + 1.05, this.playerPos.z, playerHeight)
          ) {
            this.playerVel.y = jumpVel;
            this.onGround = false;
            this.coyoteTimer = 0;
            soundEngine.playJump();
          }
          if (!this.collidesAt(this.playerPos.x, this.playerPos.y, this.playerPos.z, playerHeight)) {
            if (this.playerVel.x > 0) {
              const snapX = Math.floor(nextX + playerRadius) - playerRadius - 0.001;
              if (snapX > this.playerPos.x && snapX <= nextX && !this.collidesAt(snapX, this.playerPos.y, this.playerPos.z, playerHeight)) {
                this.playerPos.x = snapX;
              }
            } else if (this.playerVel.x < 0) {
              const snapX = Math.floor(nextX - playerRadius) + 1 + playerRadius + 0.001;
              if (snapX < this.playerPos.x && snapX >= nextX && !this.collidesAt(snapX, this.playerPos.y, this.playerPos.z, playerHeight)) {
                this.playerPos.x = snapX;
              }
            }
          }
          this.playerVel.x = 0;
        }
      }

      // Z axis + single-step slab/stairs/stag step-up + optional Auto-Jump (never double-launch diagonally)
      const nextZ = this.playerPos.z + this.playerVel.z * stepDt;
      if (!this.collidesAt(this.playerPos.x, this.playerPos.y, nextZ, playerHeight)) {
        if (
          this.isCrouching &&
          this.onGround &&
          this.hasFloorSupport(this.playerPos.x, this.playerPos.y, this.playerPos.z) &&
          !this.hasFloorSupport(this.playerPos.x, this.playerPos.y, nextZ)
        ) {
          this.playerVel.z = 0;
        } else {
          this.playerPos.z = nextZ;
        }
      } else {
        const stepY =
          !steppedThisSubstep && (this.onGround || onLadder)
            ? this.findStepUpSurfaceY(this.playerPos.x, this.playerPos.y, nextZ, playerHeight, stepMax)
            : null;
        if (stepY !== null) {
          this.playerPos.z = nextZ;
          this.playerPos.y = stepY;
        } else {
          if (
            this.autoJump &&
            this.onGround &&
            !this.isFlying &&
            !this.isCrouching &&
            !inWater &&
            !onLadder &&
            rawLen > 0.25 &&
            Math.abs(wishZ) > 0.5 &&
            !this.collidesAt(this.playerPos.x, this.playerPos.y + 1.05, this.playerPos.z, playerHeight) &&
            !this.collidesAt(this.playerPos.x, this.playerPos.y + 1.05, nextZ, playerHeight)
          ) {
            this.playerVel.y = jumpVel;
            this.onGround = false;
            this.coyoteTimer = 0;
            soundEngine.playJump();
          }
          if (!this.collidesAt(this.playerPos.x, this.playerPos.y, this.playerPos.z, playerHeight)) {
            if (this.playerVel.z > 0) {
              const snapZ = Math.floor(nextZ + playerRadius) - playerRadius - 0.001;
              if (snapZ > this.playerPos.z && snapZ <= nextZ && !this.collidesAt(this.playerPos.x, this.playerPos.y, snapZ, playerHeight)) {
                this.playerPos.z = snapZ;
              }
            } else if (this.playerVel.z < 0) {
              const snapZ = Math.floor(nextZ - playerRadius) + 1 + playerRadius + 0.001;
              if (snapZ < this.playerPos.z && snapZ >= nextZ && !this.collidesAt(this.playerPos.x, this.playerPos.y, snapZ, playerHeight)) {
                this.playerPos.z = snapZ;
              }
            }
          }
          this.playerVel.z = 0;
        }
      }

      // Y axis with slab/stair-aware landing snap
      const nextY = this.playerPos.y + this.playerVel.y * stepDt;
      if (!this.collidesAt(this.playerPos.x, nextY, this.playerPos.z, playerHeight)) {
        this.playerPos.y = nextY;
        if (this.ridingState?.kind !== 'boat' || boatWaterY === null) {
          this.onGround = false;
        }
      } else {
        if (this.playerVel.y < 0) {
          const wasAirborne = !this.onGround;
          this.onGround = true;
          this.playerPos.y = this.getHighestSupportingY(this.playerPos.x, nextY, this.playerPos.z);
          if (wasAirborne && prevYVel < -4.5) {
            this.landingDip = Math.min(0.18, (-prevYVel - 3.5) * 0.012);
            let groundB = this.world.getBlock(this.playerPos.x, this.playerPos.y - 0.25, this.playerPos.z);
            if (groundB === BlockId.Air) {
              groundB = this.world.getBlock(this.playerPos.x, this.playerPos.y - 0.45, this.playerPos.z);
            }
            soundEngine.playStep(inWater ? 'water' : BLOCKS[groundB].sound);
          }
          if (this.mode === 'survival' && !inWater && prevYVel < -14 && this.ridingState?.kind !== 'stag') {
            const rawFall = Math.max(1, Math.floor((-prevYVel - 13) * 0.9));
            const dmg = this.buffs.jump > 0 ? Math.max(1, Math.floor(rawFall * 0.5)) : rawFall;
            this.damagePlayer(dmg, 0, 0);
          }
        } else if (this.playerVel.y > 0) {
          this.playerPos.y = Math.floor(nextY + playerHeight) - playerHeight - 0.002;
        }
        this.playerVel.y = 0;
      }
    }

    const distAbyss = Math.hypot(this.playerPos.x - ABYSS_CENTER.x, this.playerPos.z - ABYSS_CENTER.z);
    this.inAbyss = distAbyss < 75;
    if (this.inAbyss && this.playerPos.y < 12) {
      this.dismountRiding(true);
      if (this.mode === 'survival') {
        this.damagePlayer(this.hp, 0, 0, true, true);
      } else {
        this.playerPos.set(ABYSS_CENTER.x + 0.5, 74.2, ABYSS_CENTER.z + 9.0);
      }
      this.playerVel.y = 0;
    } else if (!this.inAbyss && this.playerPos.y < 0.5) {
      this.playerPos.y = this.world.getSurfaceHeight(this.playerPos.x, this.playerPos.z) + 1;
      this.playerVel.y = 0;
    }

    // Environmental hazards: Lava & Cactus
    if (this.hazardCooldown > 0) this.hazardCooldown -= dt;
    if (this.mode === 'survival' && this.hazardCooldown <= 0) {
      const feetB = this.world.getBlock(this.playerPos.x, this.playerPos.y + 0.2, this.playerPos.z);
      const belowB = this.world.getBlock(this.playerPos.x, this.playerPos.y - 0.1, this.playerPos.z);
      if (feetB === BlockId.Lava || belowB === BlockId.Lava) {
        this.hazardCooldown = 0.7;
        if (!this.hasFireImmunity()) {
          this.particles.burst(this.playerPos.x, this.playerPos.y + 0.5, this.playerPos.z, '#f97316', 10, 2.8);
          this.damagePlayer(2, 0, 0);
        }
      } else {
        // Cactus prick check
        const nearBlocks = [
          this.world.getBlock(this.playerPos.x + 0.36, this.playerPos.y + 0.5, this.playerPos.z),
          this.world.getBlock(this.playerPos.x - 0.36, this.playerPos.y + 0.5, this.playerPos.z),
          this.world.getBlock(this.playerPos.x, this.playerPos.y + 0.5, this.playerPos.z + 0.36),
          this.world.getBlock(this.playerPos.x, this.playerPos.y + 0.5, this.playerPos.z - 0.36),
        ];
        if (nearBlocks.includes(BlockId.Cactus)) {
          this.hazardCooldown = 0.75;
          this.damagePlayer(1, 0, 0);
        }
      }
    }

    // Footstep sound & viewmodel bob
    const horizSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);
    if (this.onGround && horizSpeed > 0.6 && !this.isFlying) {
      this.walkBobPhase += dt * horizSpeed * 2.1;
      this.stepDistAccum += horizSpeed * dt;
      if (this.stepDistAccum >= 1.85) {
        this.stepDistAccum = 0;
        let groundB = this.world.getBlock(this.playerPos.x, this.playerPos.y - 0.25, this.playerPos.z);
        if (groundB === BlockId.Air) {
          groundB = this.world.getBlock(this.playerPos.x, this.playerPos.y - 0.45, this.playerPos.z);
        }
        const feetB = this.world.getBlock(this.playerPos.x, this.playerPos.y + 0.2, this.playerPos.z);
        soundEngine.playStep(feetB === BlockId.Water ? 'water' : BLOCKS[groundB].sound);
      }
    } else {
      this.walkBobPhase = THREE.MathUtils.damp(this.walkBobPhase, Math.round(this.walkBobPhase / Math.PI) * Math.PI, 8, dt);
    }

    // Survival hunger drain & hunger-driven health regeneration
    if (this.mode === 'survival' && this.hp > 0) {
      const activity = horizSpeed > 5.8 ? 2.4 : horizSpeed > 0.8 ? 0.8 : 0.25;
      this.hungerDrainAccum += dt * activity;
      if (this.hungerDrainAccum >= 22) {
        this.hungerDrainAccum = 0;
        if (this.hunger > 0) this.hunger--;
      }

      if (this.hunger >= 14 && this.hp < this.maxHp) {
        this.regenAccum += dt;
        if (this.regenAccum >= 4.5) {
          this.regenAccum = 0;
          this.hp = Math.min(this.maxHp, this.hp + 1);
        }
      } else if (this.hunger <= 0 && this.hp > 1) {
        this.regenAccum += dt;
        if (this.regenAccum >= 5.0) {
          this.regenAccum = 0;
          this.damagePlayer(1, 0, 0);
        }
      }
    }
  }

  private damagePlayer(dmg: number, dirX: number, dirZ: number, isShadowOrFire = false, bypassArmor = false) {
    if (this.mode !== 'survival' || this.phase !== 'playing') return;
    let finalDmg = Math.max(1, Math.round(dmg));
    if (!bypassArmor) {
      const armor = this.getArmorValue();
      let reduction = Math.min(0.74, armor * 0.065 + this.upgrades.protection * 0.08);
      if (isShadowOrFire && this.hasFireImmunity()) {
        reduction = Math.min(0.88, reduction + 0.35);
      }
      finalDmg = Math.max(1, Math.round(dmg * (1 - reduction)));
    }

    this.hp = Math.max(0, this.hp - finalDmg);
    this.damageFlash = 1.0;
    this.shakeTimer = 0.22;
    this.shakeIntensity = 0.08;
    soundEngine.playDamage();
    if (dirX !== 0 || dirZ !== 0) {
      this.playerVel.x += dirX * 6;
      this.playerVel.y = Math.max(this.playerVel.y, 4.2);
      this.playerVel.z += dirZ * 6;
    }
    if (this.hp <= 0) {
      this.dismountRiding(true);
      this.isCrouching = false;
      this.touchCrouch = false;
      this.phase = 'dead';
      this.resetInputState();
      soundEngine.stopAmbience();
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock();
      }
    }
    this.emitHud();
  }

  private getActiveWeatherKind(): WeatherKind {
    if (this.weatherIntensity <= 0.05) return 'clear';
    if (this.currentBiome === 'desert') return 'clear';
    if (this.currentBiome === 'peaks' || this.playerPos.y >= 52) return 'snow';
    if (this.currentBiome === 'volcanic') return 'clear';
    return 'rain';
  }

  private updateWeather(dt: number, playAudio: boolean) {
    this.currentBiome = this.world.getBiomeAt(this.playerPos.x, this.playerPos.z);

    if (this.weatherMode === 'clear') {
      this.targetStorm = 0;
    } else if (this.weatherMode === 'storm') {
      this.targetStorm = 1;
    } else {
      this.weatherTimer -= dt;
      if (this.weatherTimer <= 0) {
        this.targetStorm = this.targetStorm > 0.5 ? 0 : 1;
        this.weatherTimer = this.targetStorm > 0.5 ? 28 + Math.random() * 18 : 44 + Math.random() * 28;
      }
    }

    this.weatherIntensity = THREE.MathUtils.damp(this.weatherIntensity, this.targetStorm, 0.85, dt);
    const kind = this.getActiveWeatherKind();
    this.weatherSystem.update(dt, this.world, this.camera.position, kind, this.weatherIntensity);

    const sheltered = playAudio
      ? this.world.getColumnTopSolidY(this.playerPos.x, this.playerPos.z) > this.playerPos.y + 2.2
      : false;

    if (playAudio && kind === 'rain' && !this.isUnderwater) {
      soundEngine.setRainAmbience(this.weatherIntensity * (sheltered ? 0.52 : 1.0));
    } else {
      soundEngine.setRainAmbience(0);
    }

    soundEngine.updateAmbience({
      active: playAudio,
      dt,
      timeOfDay: this.timeOfDay,
      weatherIntensity: this.weatherIntensity,
      isSnow: kind === 'snow',
      isUnderwater: this.isUnderwater,
      sheltered,
      altitude: this.playerPos.y,
    });
  }

  private updateDayNightAndAtmosphere(dt: number) {
    this.timeOfDay += dt / 240;
    if (this.timeOfDay >= 1) {
      this.timeOfDay -= 1;
      this.dayCount++;
    }

    const angle = (this.timeOfDay - 0.25) * Math.PI * 2;
    const sunY = Math.sin(angle);
    const sunX = Math.cos(angle);
    const dist = 85;

    this.sunLight.position.set(
      this.playerPos.x + sunX * dist,
      this.playerPos.y + Math.max(22, sunY * dist),
      this.playerPos.z + 28
    );
    this.sunLight.target.position.copy(this.playerPos);
    this.sunLight.target.updateMatrixWorld();

    const camPos = this.camera.position;
    this.sunDisc.position.set(camPos.x + sunX * 190, camPos.y + sunY * 190, camPos.z - 30);
    this.sunDisc.lookAt(camPos);
    this.sunDisc.visible = sunY > -0.25 && this.weatherIntensity < 0.72;

    this.moonDisc.position.set(camPos.x - sunX * 190, camPos.y - sunY * 190, camPos.z - 30);
    this.moonDisc.lookAt(camPos);
    this.moonDisc.visible = sunY < 0.25 && this.weatherIntensity < 0.78;

    const palette = BIOME_PALETTES[this.currentBiome];
    const biomeBlend = 1 - Math.exp(-2.0 * dt);
    _currBiomeSky.lerp(palette.sky, biomeBlend);
    _currBiomeFog.lerp(palette.fog, biomeBlend);
    _currHemiGround.lerp(palette.ground, biomeBlend);
    _sunBiomeTarget.copy(palette.sun);
    _currSunBiomeTint.lerp(_sunBiomeTarget, biomeBlend);
    this.currentFogDensity = THREE.MathUtils.damp(this.currentFogDensity, palette.fogDensity, 2.2, dt);

    const dayFactor = THREE.MathUtils.clamp((sunY + 0.15) / 0.45, 0, 1);
    const sunsetFactor = Math.max(0, 1 - Math.abs(sunY) * 4.2) * (1 - this.weatherIntensity * 0.7);
    const isSnowy = this.currentBiome === 'peaks' || this.playerPos.y >= 52;

    _currSky.copy(_skyNight).lerp(_currBiomeSky, dayFactor).lerp(_skySunset, sunsetFactor * 0.72);
    _currFog.copy(_fogNight).lerp(_currBiomeFog, dayFactor).lerp(_fogSunset, sunsetFactor * 0.75);

    if (this.weatherIntensity > 0.01 && this.currentBiome !== 'desert') {
      const stormDay = isSnowy ? _snowSkyDay : _stormSkyDay;
      const stormNight = isSnowy ? _snowSkyNight : _stormSkyNight;
      _stormTarget.copy(stormNight).lerp(stormDay, dayFactor);
      _currSky.lerp(_stormTarget, this.weatherIntensity * 0.78);
      _currFog.lerp(_stormTarget, this.weatherIntensity * 0.82);
    }

    const inAbyssZone = Math.hypot(this.playerPos.x - ABYSS_CENTER.x, this.playerPos.z - ABYSS_CENTER.z) < 75;

    if (inAbyssZone) {
      _currSky.set('#110c24');
      _currFog.set('#1d1238');
      (this.scene.fog as THREE.FogExp2).density = 0.0085;
      (this.scene.background as THREE.Color).copy(_currSky);
      (this.scene.fog as THREE.FogExp2).color.copy(_currFog);
      this.sunLight.intensity = this.buffs.nightVision > 0 ? 1.55 : 0.88;
      this.sunLight.color.set('#c4b5fd');
      this.hemiLight.intensity = this.buffs.nightVision > 0 ? 1.05 : 0.62;
      this.hemiLight.groundColor.set('#271946');
      this.sunDisc.visible = false;
      this.moonDisc.visible = true;
      this.stars.position.copy(camPos);
      (this.stars.material as THREE.PointsMaterial).opacity = 0.92;
      _cloudTint.set('#3b2366');
      this.clouds.update(performance.now() * 0.001, this.playerPos.x, this.playerPos.z, _cloudTint);
      return;
    }

    if (this.isUnderwater) {
      _currSky.set('#14477a');
      _currFog.set('#14477a');
      (this.scene.fog as THREE.FogExp2).density = 0.065;
    } else {
      const weatherFogBoost =
        this.currentBiome === 'desert' ? 0 : (isSnowy ? 0.0085 : 0.0115) * this.weatherIntensity;
      (this.scene.fog as THREE.FogExp2).density = this.currentFogDensity + weatherFogBoost;
    }

    (this.scene.background as THREE.Color).copy(_currSky);
    (this.scene.fog as THREE.FogExp2).color.copy(_currFog);

    const nightBoost = this.buffs.nightVision > 0 ? 0.85 : 0;
    const sunDim = 1 - this.weatherIntensity * 0.54;
    this.sunLight.intensity = Math.max((dayFactor * 1.85 + 0.12) * sunDim, nightBoost + 0.12);
    this.sunLight.color.copy(_sunDayTint).lerp(_currSunBiomeTint, 0.55).lerp(_sunSunsetTint, sunsetFactor * 0.65);

    this.hemiLight.intensity = Math.max(0.28 + dayFactor * 0.58 - this.weatherIntensity * 0.12, nightBoost);
    this.hemiLight.groundColor.copy(_currHemiGround);

    this.stars.position.copy(camPos);
    (this.stars.material as THREE.PointsMaterial).opacity =
      Math.max(0, (1 - dayFactor) * 0.85) * (1 - this.weatherIntensity * 0.85);

    _cloudTint
      .set('#ffffff')
      .lerp(_cloudNightTint, (1 - dayFactor) * 0.8)
      .lerp(_cloudStormTint, this.weatherIntensity * (isSnowy ? 0.35 : 0.72));
    this.clouds.update(performance.now() * 0.001, this.playerPos.x, this.playerPos.z, _cloudTint);
  }

  private updateMiningAndTarget(dt: number) {
    if (this.mineCooldown > 0) this.mineCooldown -= dt;
    if (this.placeCooldown > 0) this.placeCooldown -= dt;

    this.getPlayerAimRay(_rayOrigin, _rayDir);

    const hit = this.world.raycastVoxel(_rayOrigin, _rayDir, 6.5);
    this.currentHit = hit;

    const maxMobReach = hit ? Math.min(4.6, hit.distance + 0.05) : 4.6;
    const hitMob = this.mobs.hitMobAtRay(_rayOrigin, _rayDir, maxMobReach);
    const heldSlot = this.hotbar[this.selectedSlot];
    const heldDef = heldSlot ? BLOCKS[heldSlot.blockId] : null;
    const canTame = hitMob && heldSlot && !hitMob.tamed && this.mobs.canTameWith(hitMob, heldSlot.blockId);
    const t = UI_STRINGS[this.lang];
    const mobLabel = hitMob ? getMobLabel(hitMob.kind, this.lang) : null;
    this.targetMobLabel =
      hitMob && mobLabel
        ? `${mobLabel}${hitMob.tamed ? ' ★' : ''} (${Math.max(0, Math.ceil(hitMob.hp))}/${hitMob.maxHp} ${t.hpShort})`
        : null;

    if (hitMob?.kind === 'villager') {
      this.targetInteractHint = t.hintTrade;
    } else if (hitMob?.kind === 'stag' && hitMob.tamed && !hitMob.saddled && heldSlot?.blockId === BlockId.Saddle) {
      this.targetInteractHint = t.hintSaddle;
    } else if (hitMob?.kind === 'stag' && hitMob.saddled && !this.ridingState) {
      this.targetInteractHint = t.hintRideStag;
    } else if (hitMob?.kind === 'sheep' && heldSlot?.blockId === BlockId.Shears && (hitMob.shearedTimer ?? 0) <= 0) {
      this.targetInteractHint = t.hintShear;
    } else if (canTame && mobLabel) {
      this.targetInteractHint = `${t.hintTamePrefix} ${mobLabel}`;
    } else if (
      hitMob?.tamed &&
      !hitMob.isBaby &&
      (hitMob.breedCooldown ?? 0) <= 0 &&
      heldSlot &&
      (hitMob.kind === 'sheep' || hitMob.kind === 'stag' || hitMob.kind === 'fox') &&
      MOB_SPECS[hitMob.kind].tameItem === heldSlot.blockId
    ) {
      this.targetInteractHint = t.hintBreed;
    } else if (hit && BLOCKS[hit.blockId].interactable) {
      const kind = BLOCKS[hit.blockId].interactable;
      this.targetInteractHint =
        kind === 'chest'
          ? t.hintOpenChest
          : kind === 'furnace'
            ? t.hintUseFurnace
            : kind === 'enchant'
              ? t.hintOpenEnchant
              : kind === 'brewing'
                ? t.hintOpenBrewing
                : kind === 'lever'
                  ? t.hintToggleLever
                  : kind === 'explosive'
                    ? t.hintIgniteBlastKeg
                    : kind === 'bed'
                      ? t.hintSleepBed
                      : kind === 'campfire'
                        ? t.hintCampfireCook
                        : t.hintToggleDoor;
    } else if (
      hit &&
      hit.blockId === BlockId.Obsidian &&
      (heldSlot?.blockId === BlockId.Crystal || heldSlot?.blockId === BlockId.FireCharm)
    ) {
      this.targetInteractHint = t.hintPortalIgnite;
    } else if (heldSlot?.blockId === BlockId.Boat && !this.ridingState) {
      this.targetInteractHint = t.hintLaunchBoat;
    } else if (heldDef?.potionEffect) {
      this.targetInteractHint = t.hintDrinkPotion;
    } else if (heldSlot?.blockId === BlockId.Bow) {
      this.targetInteractHint = t.hintShootBow;
    } else if (
      heldSlot?.blockId === BlockId.Hoe &&
      hit &&
      (hit.blockId === BlockId.Grass || hit.blockId === BlockId.Dirt)
    ) {
      this.targetInteractHint = t.hintTillHoe;
    } else if (heldSlot?.blockId === BlockId.WheatSeeds && hit && hit.blockId === BlockId.Farmland) {
      this.targetInteractHint = t.hintPlantSeeds;
    } else if (this.ridingState) {
      this.targetInteractHint = t.hintExitMount;
    } else {
      this.targetInteractHint = null;
    }

    if (hit) {
      this.targetBox.visible = true;
      this.targetBox.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
    } else {
      this.targetBox.visible = false;
      this.miningProgress = 0;
      this.crackMesh.visible = false;
    }

    let activelyMining = false;
    if ((this.mouseLeftHeld || this.touchMineHeld || this.gamepadMineHeld) && hit) {
      const def = BLOCKS[hit.blockId];
      if (this.mode === 'creative') {
        activelyMining = true;
        if (this.mineCooldown <= 0) {
          this.swingTimer = 0.2;
          this.breakTargetBlock(hit, false);
          this.mineCooldown = 0.18;
        }
      } else if (Number.isFinite(def.hardness)) {
        activelyMining = true;
        const key = `${hit.x},${hit.y},${hit.z}`;
        if (key !== this.miningBlockKey) {
          this.miningBlockKey = key;
          this.miningProgress = 0;
        }
        const heldItemDef = this.heldBlockId !== BlockId.Air ? BLOCKS[this.heldBlockId] : null;
        const baseToolSpeed = heldItemDef?.mineSpeed ?? 1;
        const preferredBonus =
          def.preferredTool && heldItemDef?.toolKind === def.preferredTool ? 2.4 : 1.0;
        const effMult = 1 + this.upgrades.efficiency * 0.3;
        const toolSpeed = baseToolSpeed * preferredBonus * effMult;
        const prevStep = Math.floor(this.miningProgress * 5);
        this.miningProgress += (dt * toolSpeed) / Math.max(0.1, def.hardness);
        const currStep = Math.floor(this.miningProgress * 5);
        if (currStep > prevStep && this.miningProgress < 1) {
          soundEngine.playMineHit(def.sound);
          this.particles.burst(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5, def.particleColor, 4, 2.2);
          this.swingTimer = 0.22;
        }

        if (this.miningProgress >= 1) {
          this.breakTargetBlock(hit, true);
        } else {
          const texIdx = Math.min(4, Math.max(0, currStep));
          this.crackMat.map = this.textures.crackTextures[texIdx];
          this.crackMat.needsUpdate = true;
          this.crackMesh.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
          this.crackMesh.visible = true;
        }
      }
    } else {
      this.miningProgress = 0;
      this.crackMesh.visible = false;
    }
    this.isActivelyMining = activelyMining;

    if ((this.mouseRightHeld || this.touchPlaceHeld || this.gamepadPlaceHeld) && this.placeCooldown <= 0) {
      this.tryInteractOrPlace(true);
    }
  }

  private updateViewmodel(dt: number) {
    if (this.swingTimer > 0) {
      this.swingTimer = Math.max(0, this.swingTimer - dt);
    }
    const swingNorm = this.swingTimer / 0.22;
    const swingAngle = Math.sin(swingNorm * Math.PI) * 0.95;

    const bobX = Math.cos(this.walkBobPhase * 0.5) * 0.018;
    const bobY = Math.abs(Math.sin(this.walkBobPhase)) * 0.022;

    this.viewmodelRoot.position.set(0.42 + bobX, -0.34 - bobY, -0.58 - swingAngle * 0.14);
    this.viewmodelRoot.rotation.set(-swingAngle * 0.7, swingAngle * 0.25, swingAngle * 0.2);

    const isEmissive = this.heldBlockId !== BlockId.Air && Boolean(BLOCKS[this.heldBlockId]?.emissive);
    const targetIntensity = isEmissive && this.phase === 'playing' ? 1.85 : 0;
    this.heldLight.intensity = THREE.MathUtils.damp(this.heldLight.intensity, targetIntensity, 12, dt);
    if (isEmissive) {
      this.heldLight.color.setHex(this.heldBlockId === BlockId.Crystal ? 0x38bdf8 : 0xffbd59);
    }
  }

  private animatePlayerAvatar(dt: number, seatOffset: number) {
    const rig = this.playerAvatar;
    rig.armorGroup.visible = this.mode === 'survival' && (this.storage.get(BlockId.IronArmor) || 0) > 0;
    rig.group.position.set(this.playerPos.x, this.playerPos.y + seatOffset, this.playerPos.z);
    rig.group.rotation.y = this.yaw;

    const horizSpd = Math.hypot(this.playerVel.x, this.playerVel.z);
    const miningNow = this.isActivelyMining || this.swingTimer > 0;
    const targetMove = !this.ridingState && horizSpd > 0.35 ? Math.min(1, horizSpd / (this.isSprinting ? 7.2 : 4.8)) : 0;
    const targetSprint = !this.ridingState && this.isSprinting && horizSpd > 4.2 ? 1 : 0;
    const targetMine = miningNow ? 1 : 0;
    const targetCrouch = !this.ridingState && this.isCrouching ? 1 : 0;
    const targetAir = !this.ridingState && !this.onGround && !this.isFlying ? 1 : 0;

    this.animMoveBlend = THREE.MathUtils.damp(this.animMoveBlend, targetMove, 14, dt);
    this.animSprintBlend = THREE.MathUtils.damp(this.animSprintBlend, targetSprint, 10, dt);
    this.animMineBlend = THREE.MathUtils.damp(this.animMineBlend, targetMine, 18, dt);
    this.animCrouchBlend = THREE.MathUtils.damp(this.animCrouchBlend, targetCrouch, 14, dt);
    this.animAirBlend = THREE.MathUtils.damp(this.animAirBlend, targetAir, 12, dt);

    this.animIdlePhase += dt * 1.8;
    if (this.isActivelyMining) {
      this.animMiningPhase += dt * 13.0;
    } else if (this.swingTimer <= 0) {
      this.animMiningPhase = 0;
    }

    const chopWave = this.isActivelyMining
      ? 0.5 - 0.5 * Math.cos(this.animMiningPhase)
      : Math.sin(Math.min(1, Math.max(0, this.swingTimer / 0.22)) * Math.PI);

    if (this.ridingState) {
      const mountBob = Math.min(0.03, horizSpd * 0.004) * Math.abs(Math.sin(this.walkBobPhase));
      rig.torso.position.y = 0.74 + mountBob;
      const mineTwist = (chopWave - 0.35) * 0.24 * this.animMineBlend;
      rig.torso.rotation.set(-0.08 - chopWave * 0.1 * this.animMineBlend, mineTwist, 0);
      rig.head.rotation.set(this.pitch * 0.65 + 0.06, -mineTwist * 0.5, 0);

      rig.legL.rotation.set(1.05, 0, -0.06);
      rig.legR.rotation.set(1.05, 0, 0.06);
      rig.shinL.rotation.x = -0.95;
      rig.shinR.rotation.x = -0.95;

      rig.armL.rotation.set(0.55, 0, -0.08);
      rig.forearmL.rotation.x = 0.45;

      const mineArmRX = 0.45 + chopWave * 1.45;
      const mineElbowR = 0.85 - chopWave * 0.55;
      rig.armR.rotation.set(
        THREE.MathUtils.lerp(0.55, mineArmRX, this.animMineBlend),
        0,
        THREE.MathUtils.lerp(0.08, -0.18 + chopWave * 0.14, this.animMineBlend)
      );
      rig.forearmR.rotation.x = THREE.MathUtils.lerp(0.45, mineElbowR, this.animMineBlend);
      return;
    }

    const phase = this.walkBobPhase;
    const sSin = Math.sin(phase);
    const sCos = Math.cos(phase);

    const strideAmp = THREE.MathUtils.lerp(0.56, 0.96, this.animSprintBlend) * this.animMoveBlend;
    const kneeSwingAmp = THREE.MathUtils.lerp(0.45, 0.98, this.animSprintBlend) * this.animMoveBlend;
    const armSwingAmp = THREE.MathUtils.lerp(0.52, 1.02, this.animSprintBlend) * this.animMoveBlend;

    // Legs (hips + knees; negative shin X bends lower leg backward)
    const legLX = sSin * strideAmp + this.animCrouchBlend * 0.32 + this.animAirBlend * 0.24;
    const legRX = -sSin * strideAmp + this.animCrouchBlend * 0.32 - this.animAirBlend * 0.16;
    const kneeL =
      -(Math.max(0, sCos) * kneeSwingAmp + Math.max(0, -sSin) * 0.28 * kneeSwingAmp) -
      this.animCrouchBlend * 0.45 -
      this.animAirBlend * 0.35;
    const kneeR =
      -(Math.max(0, -sCos) * kneeSwingAmp + Math.max(0, sSin) * 0.28 * kneeSwingAmp) -
      this.animCrouchBlend * 0.45 -
      this.animAirBlend * 0.25;

    rig.legL.rotation.set(legLX, 0, -0.02);
    rig.legR.rotation.set(legRX, 0, 0.02);
    rig.shinL.rotation.x = kneeL;
    rig.shinR.rotation.x = kneeR;

    // Arms (shoulders + elbows; positive forearm X bends forearm forward)
    const idleSway = (1 - this.animMoveBlend) * Math.sin(this.animIdlePhase) * 0.025;
    let armLX = -sSin * armSwingAmp - this.animAirBlend * 0.2;
    let armRX = sSin * armSwingAmp + this.animAirBlend * 0.2;
    let elbowL =
      0.14 +
      Math.max(0, -sSin) * (0.28 + 0.58 * this.animSprintBlend) * this.animMoveBlend +
      this.animSprintBlend * 0.28;
    let elbowR =
      0.16 +
      Math.max(0, sSin) * (0.28 + 0.58 * this.animSprintBlend) * this.animMoveBlend +
      this.animSprintBlend * 0.28;

    let armLZ = -0.05 - idleSway - this.animSprintBlend * 0.06 - this.animAirBlend * 0.18;
    let armRZ = 0.05 + idleSway + this.animSprintBlend * 0.06 + this.animAirBlend * 0.18;

    // Blend in overhead-to-forward mining / attack chop
    if (this.animMineBlend > 0.005) {
      const mineArmRX = 0.45 + chopWave * 1.45;
      const mineElbowR = 0.85 - chopWave * 0.55;
      armRX = THREE.MathUtils.lerp(armRX, mineArmRX, this.animMineBlend);
      elbowR = THREE.MathUtils.lerp(elbowR, mineElbowR, this.animMineBlend);
      armRZ = THREE.MathUtils.lerp(armRZ, -0.18 + chopWave * 0.14, this.animMineBlend);

      armLX = THREE.MathUtils.lerp(armLX, 0.28 - chopWave * 0.12, this.animMineBlend * 0.65);
      elbowL = THREE.MathUtils.lerp(elbowL, 0.48, this.animMineBlend * 0.65);
      armLZ = THREE.MathUtils.lerp(armLZ, -0.1, this.animMineBlend * 0.5);
    }

    rig.armL.rotation.set(armLX, 0, armLZ);
    rig.forearmL.rotation.x = elbowL;
    rig.armR.rotation.set(armRX, 0, armRZ);
    rig.forearmR.rotation.x = elbowR;

    // Spine / torso bounce, sprint forward lean, crouch sink, and twist
    const strideBounce = Math.abs(sSin) * (0.025 + 0.045 * this.animSprintBlend) * this.animMoveBlend;
    const idleBreath = Math.sin(this.animIdlePhase) * 0.01 * (1 - this.animMoveBlend);
    rig.torso.position.y = 0.76 + strideBounce + idleBreath - this.animCrouchBlend * 0.18;

    const mineLean = -chopWave * 0.14 * this.animMineBlend;
    rig.torso.rotation.x = -0.22 * this.animSprintBlend - 0.22 * this.animCrouchBlend + mineLean;

    const walkTwist = sSin * (0.06 + 0.09 * this.animSprintBlend) * this.animMoveBlend;
    const mineTwist = (chopWave - 0.35) * 0.28 * this.animMineBlend;
    rig.torso.rotation.y = THREE.MathUtils.lerp(walkTwist, mineTwist, this.animMineBlend * 0.8);
    rig.torso.rotation.z = sCos * 0.045 * this.animSprintBlend * this.animMoveBlend;

    // Head tracks pitch and counter-rotates against torso lean/twist
    rig.head.rotation.x = this.pitch * 0.65 - rig.torso.rotation.x * 0.72;
    rig.head.rotation.y = -rig.torso.rotation.y * 0.55;
  }

  private updateMinimapSnapshot() {
    const half = Math.floor(MINIMAP_SIZE / 2);
    const px = Math.floor(this.playerPos.x);
    const pz = Math.floor(this.playerPos.z);

    let idx = 0;
    for (let rz = -half; rz <= half; rz++) {
      for (let rx = -half; rx <= half; rx++) {
        this.minimapData.grid[idx++] = this.world.getMinimapSample(
          px + rx * MINIMAP_STEP,
          pz + rz * MINIMAP_STEP
        );
      }
    }
    this.minimapData.playerYaw = this.yaw;

    const range = half * MINIMAP_STEP;
    const mobDots: MinimapMobDot[] = [];
    for (const m of this.mobs.mobs) {
      const dx = m.pos.x - this.playerPos.x;
      const dz = m.pos.z - this.playerPos.z;
      if (Math.abs(dx) <= range && Math.abs(dz) <= range) {
        mobDots.push({
          dx,
          dz,
          hostile: MOB_SPECS[m.kind].hostile,
          tamed: m.tamed,
          isBoss: m.kind === 'dreadlord',
        });
      }
    }
    this.minimapData.mobs = mobDots;
  }

  private getFacingLabel(): string {
    const dirs = ['N', 'NW', 'W', 'SW', 'S', 'SE', 'E', 'NE'];
    const deg = (((this.yaw * 180) / Math.PI) % 360 + 360) % 360;
    const idx = Math.round(deg / 45) % 8;
    return dirs[idx];
  }

  private emitHud() {
    const totalMinutes = Math.floor(this.timeOfDay * 24 * 60);
    const hrs = Math.floor(totalMinutes / 60) % 24;
    const mins = totalMinutes % 60;
    const timeString = `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
    const isNight = this.timeOfDay < 0.21 || this.timeOfDay > 0.79;

    const storageObj: Record<number, number> = {};
    this.storage.forEach((v, k) => {
      storageObj[k] = v;
    });

    const weather = this.getActiveWeatherKind();
    const weatherLabel =
      weather === 'snow' ? 'Snowfall' : weather === 'rain' ? 'Rain' : this.weatherIntensity > 0.02 ? 'Overcast' : 'Clear';

    this.onHudUpdate({
      phase: this.phase,
      mode: this.mode,
      hp: this.hp,
      maxHp: this.maxHp,
      hunger: this.hunger,
      armor: this.getArmorValue(),
      fireImmune: this.hasFireImmunity(),
      isFlying: this.isFlying,
      isUnderwater: this.isUnderwater,
      isCrouching: this.isCrouching,
      isNight,
      cameraMode: this.cameraMode,
      upgrades: { ...this.upgrades },
      buffs: {
        speed: Math.ceil(this.buffs.speed),
        jump: Math.ceil(this.buffs.jump),
        nightVision: Math.ceil(this.buffs.nightVision),
      },
      ridingKind: this.ridingState ? this.ridingState.kind : null,
      inAbyss:
        this.inAbyss || Math.hypot(this.playerPos.x - ABYSS_CENTER.x, this.playerPos.z - ABYSS_CENTER.z) < 75,
      dayCount: this.dayCount,
      timeString,
      timeOfDay: this.timeOfDay,
      biome: this.currentBiome,
      biomeLabel: BIOME_LABELS[this.currentBiome],
      weather,
      weatherLabel,
      weatherMode: this.weatherMode,
      coords: {
        x: Math.floor(this.playerPos.x),
        y: Math.floor(this.playerPos.y),
        z: Math.floor(this.playerPos.z),
      },
      spawnPoint: { ...this.spawnPoint },
      hotbar: this.hotbar.map((s) => (s ? { ...s } : null)),
      backpack: this.backpack.map((s) => (s ? { ...s } : null)),
      selectedSlot: this.selectedSlot,
      storage: storageObj,
      targetBlockId: this.currentHit ? this.currentHit.blockId : null,
      targetBlockName: this.currentHit ? BLOCKS[this.currentHit.blockId].name : null,
      targetMobLabel: this.targetMobLabel,
      targetInteractHint: this.targetInteractHint,
      facingLabel: this.getFacingLabel(),
      mineProgress: Math.min(1, this.miningProgress),
      pointerLocked: this.pointerLocked,
      damageFlash: this.damageFlash,
      blocksBroken: this.blocksBroken,
      blocksPlaced: this.blocksPlaced,
      seed: this.world.getSeed(),
      activeWorldId: this.activeWorldId,
      savedWorlds: this.savedWorlds.map((w) => ({ ...w })),
      lookSensitivity: this.lookSensitivity,
      touchSprintLock: this.touchSprintLock,
      autoJump: this.autoJump,
      gamepadConnected: this.gamepadConnected,
      gamepadName: this.gamepadName,
      renderDistance: this.renderDistance,
      graphicsQuality: this.graphicsQuality,
      waypoints: this.waypoints.map((w) => ({ ...w })),
      toastMessage: this.toastMessage,
      activeStation: this.activeStation
        ? {
            ...this.activeStation,
            slots: this.activeStation.slots.map((s) => (s ? { ...s } : null)),
          }
        : null,
      minimapData: {
        size: this.minimapData.size,
        step: this.minimapData.step,
        grid: this.minimapData.grid,
        playerYaw: this.yaw,
        mobs: this.minimapData.mobs,
      },
      debugOpen: this.debugOpen,
      debug: this.buildDebugTelemetry(),
      milestones: Array.from(this.milestones),
    });
  }

  private buildDebugTelemetry(): DebugTelemetry {
    const perfMem = (
      performance as unknown as {
        memory?: { usedJSHeapSize: number; totalJSHeapSize: number; jsHeapSizeLimit: number };
      }
    ).memory;
    const toMb = (bytes: number) => Number((bytes / (1024 * 1024)).toFixed(1));
    const worldStats = this.world.getDebugClimateAndTerrain(this.playerPos.x, this.playerPos.z);
    const bx = Math.floor(this.playerPos.x);
    const bz = Math.floor(this.playerPos.z);
    const lx = ((bx % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
    const lz = ((bz % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
    const yawDeg = Math.round((((this.yaw * 180) / Math.PI) % 360 + 360) % 360);
    const pitchDeg = Math.round((this.pitch * 180) / Math.PI);

    return {
      fps: this.currentFps,
      frameTimeMs: this.currentFrameTimeMs,
      heapUsedMB: perfMem ? toMb(perfMem.usedJSHeapSize) : null,
      heapTotalMB: perfMem ? toMb(perfMem.totalJSHeapSize) : null,
      heapLimitMB: perfMem ? toMb(perfMem.jsHeapSizeLimit) : null,
      loadedChunks: worldStats.loadedChunks,
      drawCalls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      geometries: this.renderer.info.memory.geometries,
      textures: this.renderer.info.memory.textures,
      entities: this.mobs.mobs.length,
      exactCoords: {
        x: Number(this.playerPos.x.toFixed(2)),
        y: Number(this.playerPos.y.toFixed(2)),
        z: Number(this.playerPos.z.toFixed(2)),
      },
      chunkCoords: {
        cx: worldStats.chunkX,
        cz: worldStats.chunkZ,
        lx,
        lz,
      },
      yawDeg,
      pitchDeg,
      speed: Number(Math.hypot(this.playerVel.x, this.playerVel.z).toFixed(1)),
      biomeId: worldStats.biome,
      biomeTemp: worldStats.temperature,
      biomeCherry: worldStats.cherry,
      terrainHeight: worldStats.terrainHeight,
    };
  }

  private startLoop() {
    const tick = () => {
      if (this.disposed) return;
      const now = performance.now();
      const rawDt = Math.max(0.0001, (now - this.lastTime) / 1000);
      this.lastTime = now;
      const dt = Math.min(rawDt, 0.05);

      this.fpsAccum += rawDt;
      this.fpsFrames++;
      if (this.fpsAccum >= 0.25) {
        this.currentFps = Math.max(1, Math.round(this.fpsFrames / this.fpsAccum));
        this.currentFrameTimeMs = Number(((this.fpsAccum / this.fpsFrames) * 1000).toFixed(1));
        this.fpsAccum = 0;
        this.fpsFrames = 0;
      }

      if (this.hitstopTimer > 0) {
        this.hitstopTimer -= dt;
      } else {
        this.stepSimulation(dt);
      }

      this.renderer.render(this.scene, this.camera);

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    if (this.isSoftwareGl) {
      this.frameId = window.setTimeout(tick, 16);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private pollGamepad(dt: number) {
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return;
    const pads = navigator.getGamepads();
    let pad: Gamepad | null = null;
    for (let i = 0; i < pads.length; i++) {
      const gp = pads[i];
      if (gp && gp.connected) {
        pad = gp;
        break;
      }
    }
    if (!pad) {
      if (this.gamepadConnected) {
        this.gamepadConnected = false;
        this.gamepadName = null;
        this.gamepadMoveX = 0;
        this.gamepadMoveY = 0;
        this.gamepadSprintLock = false;
        this.gamepadJumpHeld = false;
        this.gamepadCrouchHeld = false;
        this.gamepadMineHeld = false;
        this.gamepadPlaceHeld = false;
        this.prevGamepadButtons.fill(false);
        this.emitHud();
      }
      return;
    }

    if (!this.gamepadConnected) {
      this.gamepadConnected = true;
      this.gamepadName = pad.id ? pad.id.split('(')[0].trim() : 'Controller';
      this.emitHud();
    }

    const b = pad.buttons;
    const pressed = (idx: number): boolean => {
      const btn = b[idx];
      if (!btn) return false;
      return btn.pressed || btn.value > 0.35;
    };
    const justPressed = (idx: number): boolean => pressed(idx) && !this.prevGamepadButtons[idx];

    const wasPlaying = this.phase === 'playing';

    // Pause / Station / Inventory controls work in both playing & paused phases
    if (justPressed(9)) {
      if (this.activeStation) {
        this.closeStation();
      } else if (this.phase === 'playing' || this.phase === 'paused') {
        this.onTogglePause();
      }
    } else if (justPressed(3)) {
      if (this.activeStation) {
        this.closeStation();
      } else if (this.phase === 'playing' || this.phase === 'paused') {
        this.onOpenInventory();
      }
    } else if (this.phase === 'paused' && justPressed(1)) {
      if (this.activeStation) {
        this.closeStation();
      } else {
        this.onTogglePause();
      }
    }

    if (!wasPlaying || this.phase !== 'playing' || this.activeStation) {
      this.gamepadMoveX = 0;
      this.gamepadMoveY = 0;
      this.gamepadJumpHeld = false;
      this.gamepadCrouchHeld = false;
      this.gamepadMineHeld = false;
      this.gamepadPlaceHeld = false;
      for (let i = 0; i < 17; i++) {
        this.prevGamepadButtons[i] = pressed(i);
      }
      return;
    }

    // Left stick (movement with radial deadzone + smooth response curve)
    const lx = pad.axes[0] ?? 0;
    const ly = pad.axes[1] ?? 0;
    const lMag = Math.hypot(lx, ly);
    if (lMag > 0.16) {
      const adj = Math.min(1, (lMag - 0.16) / (1 - 0.16));
      const curved = Math.pow(adj, 1.35);
      this.gamepadMoveX = (lx / lMag) * curved;
      this.gamepadMoveY = (-ly / lMag) * curved;
    } else {
      this.gamepadMoveX = 0;
      this.gamepadMoveY = 0;
      this.gamepadSprintLock = false;
    }

    // L3 toggles Sprint Lock
    if (justPressed(10)) {
      this.gamepadSprintLock = !this.gamepadSprintLock;
    }

    // Right stick (smooth camera look with radial deadzone + curve)
    const rx = pad.axes[2] ?? 0;
    const ry = pad.axes[3] ?? 0;
    const rMag = Math.hypot(rx, ry);
    if (rMag > 0.14) {
      const rAdj = Math.min(1, (rMag - 0.14) / (1 - 0.14));
      const rCurved = Math.pow(rAdj, 1.55);
      const lookRate = 2.6 * this.lookSensitivity * dt;
      this.yaw -= (rx / rMag) * rCurved * lookRate;
      this.pitch -= (ry / rMag) * rCurved * lookRate;
      this.pitch = Math.max(-Math.PI / 2 + 0.04, Math.min(Math.PI / 2 - 0.04, this.pitch));
    }

    // A = Jump / Swim / Creative Double-Tap Fly
    const jumpDown = pressed(0);
    if (jumpDown && !this.prevGamepadButtons[0]) {
      this.jumpBufferTimer = 0.12;
      const now = performance.now();
      if (this.mode === 'creative' && now - this.lastGamepadJumpPress < 300) {
        this.isFlying = !this.isFlying;
        if (this.isFlying) {
          this.isCrouching = false;
          this.touchCrouch = false;
        }
        this.playerVel.y = 0;
        this.emitHud();
      }
      this.lastGamepadJumpPress = now;
    }
    this.gamepadJumpHeld = jumpDown;

    // B = Crouch / Fly Down
    this.gamepadCrouchHeld = pressed(1);

    // X = Interact / Place
    if (justPressed(2)) {
      this.tryInteractOrPlace(false);
    }

    // LB / D-Pad Left = Prev Slot, RB / D-Pad Right = Next Slot
    if (justPressed(4) || justPressed(14)) {
      this.selectSlot((this.selectedSlot + 8) % 9);
    }
    if (justPressed(5) || justPressed(15)) {
      this.selectSlot((this.selectedSlot + 1) % 9);
    }

    // R3 = Toggle Fly, D-Pad Up = Drop Waypoint, D-Pad Down = Cycle Camera
    if (justPressed(11)) {
      this.toggleFlying();
    }
    if (justPressed(12)) {
      this.addWaypoint();
    }
    if (justPressed(13)) {
      this.toggleCameraMode();
    }

    // RT = Mine / Attack
    const rtDown = pressed(7);
    if (rtDown && !this.gamepadMineHeld) {
      this.gamepadMineHeld = true;
      this.tryImmediateAction();
    } else if (!rtDown && this.gamepadMineHeld) {
      this.gamepadMineHeld = false;
      if (!this.mouseLeftHeld && !this.touchMineHeld) {
        this.miningProgress = 0;
        this.crackMesh.visible = false;
      }
    }

    // LT = Place / Use (Holdable)
    const ltDown = pressed(6);
    if (ltDown && !this.gamepadPlaceHeld) {
      this.gamepadPlaceHeld = true;
      this.tryInteractOrPlace();
    } else if (!ltDown) {
      this.gamepadPlaceHeld = false;
    }

    for (let i = 0; i < 17; i++) {
      this.prevGamepadButtons[i] = pressed(i);
    }
  }

  private stepSimulation(dt: number) {
    if (this.damageFlash > 0) {
      this.damageFlash = Math.max(0, this.damageFlash - dt * 2.8);
    }
    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    }
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) {
        this.toastMessage = null;
        this.emitHud();
      }
    }

    if (this.phase === 'title') {
      this.viewmodelRoot.visible = false;
      this.playerAvatar.group.visible = false;
      this.targetBox.visible = false;
      this.crackMesh.visible = false;
      this.titleOrbitAngle += dt * 0.14;
      const r = 30;
      const cx = this.playerPos.x + Math.cos(this.titleOrbitAngle) * r;
      const cz = this.playerPos.z + Math.sin(this.titleOrbitAngle) * r;
      const groundH = this.world.getSurfaceHeight(cx, cz);
      const centerGroundH = this.world.getSurfaceHeight(this.playerPos.x, this.playerPos.z);
      this.camera.position.set(cx, Math.max(groundH + 14, 52), cz);
      this.camera.lookAt(this.playerPos.x, centerGroundH + 3, this.playerPos.z);
      this.world.updateChunks(this.playerPos.x, this.playerPos.z, Math.min(5, this.renderDistance), 4);
      this.updateWeather(dt, false);
      this.updateDayNightAndAtmosphere(dt * 0.2);
      this.mobs.update(dt, this.world, this.playerPos, false, false, () => {});
      return;
    }

    this.pollGamepad(dt);

    if (this.phase === 'playing') {
      if (this.buffs.speed > 0) this.buffs.speed = Math.max(0, this.buffs.speed - dt);
      if (this.buffs.jump > 0) this.buffs.jump = Math.max(0, this.buffs.jump - dt);
      if (this.buffs.nightVision > 0) this.buffs.nightVision = Math.max(0, this.buffs.nightVision - dt);

      const isFirstPerson = this.cameraMode === 'first';
      this.viewmodelRoot.visible = isFirstPerson;
      this.playerAvatar.group.visible = !isFirstPerson;

      this.updatePlayerPhysics(dt);
      this.stepExplosivesAndPlates(dt);
      this.checkPortalWarp(dt);
      this.world.updateChunks(this.playerPos.x, this.playerPos.z, this.renderDistance, 5);

      if (this.ridingState?.kind === 'boat' && this.ridingState.mesh) {
        this.ridingState.x = this.playerPos.x;
        this.ridingState.y = this.playerPos.y;
        this.ridingState.z = this.playerPos.z;
        this.ridingState.yaw = this.yaw;
        this.ridingState.mesh.position.set(this.playerPos.x, this.playerPos.y + 0.05, this.playerPos.z);
        this.ridingState.mesh.rotation.y = this.yaw;
      }

      this.fluidAccum += dt;
      if (this.fluidAccum >= 0.22) {
        this.fluidAccum = 0;
        this.world.stepFluids(16);
      }
      this.world.stepCrops(dt);

      this.autosaveAccum += dt;
      if (this.autosaveAccum >= 30) {
        this.autosaveAccum = 0;
        this.saveWorld();
      }

      this.updateWeather(dt, true);
      this.updateDayNightAndAtmosphere(dt);

      const shakeX = this.shakeTimer > 0 ? (Math.random() - 0.5) * this.shakeIntensity : 0;
      const shakeY = this.shakeTimer > 0 ? (Math.random() - 0.5) * this.shakeIntensity : 0;

      const eyeY = this.playerPos.y + this.eyeHeight - this.landingDip + shakeY;
      if (isFirstPerson) {
        this.camera.position.set(this.playerPos.x + shakeX, eyeY, this.playerPos.z);
        this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
      } else {
        // Animate articulated 3D player skeleton & position camera with solid-block pullback
        const seatOffset =
          this.ridingState?.kind === 'stag' ? 0.78 : this.ridingState?.kind === 'boat' ? 0.24 : 0;
        this.animatePlayerAvatar(dt, seatOffset);

        this.camTargetVec.set(this.playerPos.x + shakeX, eyeY - 0.12, this.playerPos.z);
        const dirSign = this.cameraMode === 'third_back' ? 1 : -1;
        const cosP = Math.cos(this.pitch);
        this.camDirVec
          .set(
            Math.sin(this.yaw) * cosP * dirSign,
            -Math.sin(this.pitch) * dirSign + 0.12,
            Math.cos(this.yaw) * cosP * dirSign
          )
          .normalize();
        const hitBack = this.world.raycastVoxel(this.camTargetVec, this.camDirVec, 4.4);
        const camDist = hitBack ? Math.max(0.85, hitBack.distance - 0.35) : 4.2;
        this.camera.position.copy(this.camTargetVec).addScaledVector(this.camDirVec, camDist);
        this.camera.lookAt(this.camTargetVec);
      }

      this.campfireEmberAccum += dt;
      if (this.campfireEmberAccum >= 0.38) {
        this.campfireEmberAccum = 0;
        const px = Math.floor(this.playerPos.x);
        const py = Math.floor(this.playerPos.y);
        const pz = Math.floor(this.playerPos.z);
        for (let dy = -3; dy <= 3; dy++) {
          for (let dz = -5; dz <= 5; dz++) {
            for (let dx = -5; dx <= 5; dx++) {
              if (this.world.getBlock(px + dx, py + dy, pz + dz) === BlockId.Campfire) {
                this.particles.burst(px + dx + 0.5, py + dy + 0.45, pz + dz + 0.5, '#fb923c', 2, 1.35);
              }
            }
          }
        }
      }

      this.updateMiningAndTarget(dt);
      this.updateViewmodel(dt);
      this.particles.update(dt, this.world);
      this.drops.update(dt, this.world, this.playerPos, (id, count) => {
        let added = this.addItemToSlotArray(this.hotbar, id, count);
        if (added < count) {
          added += this.addItemToSlotArray(this.backpack, id, count - added);
        }
        if (added > 0) {
          this.syncStorageFromInventory();
          this.syncHeldItemMesh();
          this.checkItemMilestone(id);
          soundEngine.playPickup();
        }
        return added;
      });

      const isNight = this.timeOfDay < 0.21 || this.timeOfDay > 0.79;
      this.mobs.update(
        dt,
        this.world,
        this.playerPos,
        isNight,
        this.mode === 'survival',
        (dmg, dx, dz, isShadowOrFire) => {
          this.damagePlayer(dmg, dx, dz, Boolean(isShadowOrFire));
        },
        this.particles,
        this.drops,
        (origin, dir) => {
          this.projectiles.spawn('shadow_bolt', origin, dir, 16, 4);
        },
        (pos) => {
          soundEngine.playBossWave();
          this.particles.burst(pos.x, pos.y + 0.8, pos.z, '#e11d48', 22, 5.2);
          this.shakeTimer = 0.26;
          this.shakeIntensity = 0.08;
        }
      );

      if (this.ridingState?.kind === 'stag') {
        const stag = this.ridingState.mob;
        if (!stag || stag.hp <= 0 || !this.mobs.mobs.includes(stag)) {
          this.dismountRiding(true);
        } else {
          stag.pos.copy(this.playerPos);
          stag.vel.set(0, 0, 0);
          stag.yaw = this.yaw + Math.PI;
          stag.group.position.copy(stag.pos);
          stag.group.rotation.y = stag.yaw;
        }
      }

      this.projectiles.update(
        dt,
        this.world,
        this.mobs,
        this.playerPos,
        this.particles,
        this.drops,
        (mob, killed) => {
          soundEngine.playArrowHit();
          if (killed && mob.kind === 'dreadlord') {
            this.showToast(UI_STRINGS[this.lang].toastDreadlordSlain);
            this.unlockMilestone('dreadlord_slayer');
          }
        },
        (dmg, dx, dz) => {
          this.damagePlayer(dmg, dx, dz, true);
        },
        () => {
          soundEngine.playArrowHit();
        }
      );

      this.minimapAccum += dt;
      if (this.minimapAccum >= 0.35) {
        this.minimapAccum = 0;
        this.updateMinimapSnapshot();
      }

      this.hudEmitAccum += dt;
      if (this.hudEmitAccum >= 0.08) {
        this.hudEmitAccum = 0;
        this.emitHud();
      }
    }
  }

  dispose() {
    this.disposed = true;
    if (this.isSoftwareGl) {
      clearTimeout(this.frameId);
    } else {
      cancelAnimationFrame(this.frameId);
    }
    this.saveWorld();
    soundEngine.dispose();

    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    window.removeEventListener('pagehide', this.handlePageHide);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    window.removeEventListener('gamepadconnected', this.handleGamepadConnected);
    window.removeEventListener('gamepaddisconnected', this.handleGamepadDisconnected);
    window.removeEventListener('mouseup', this.handleMouseUp);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);
    document.removeEventListener('mousemove', this.handleMouseMove);

    const canvas = this.renderer.domElement;
    canvas.removeEventListener('mousedown', this.handleMouseDown);
    canvas.removeEventListener('wheel', this.handleWheel);
    canvas.removeEventListener('contextmenu', this.handleContextMenu);
    canvas.removeEventListener('webglcontextlost', this.handleContextLost);
    canvas.removeEventListener('touchstart', this.handleTouchStart);
    window.removeEventListener('touchmove', this.handleTouchMove);
    window.removeEventListener('touchend', this.handleTouchEnd);
    window.removeEventListener('touchcancel', this.handleTouchEnd);

    if (this.heldToolMesh) {
      this.disposeObjectGroup(this.heldToolMesh);
    }
    if (this.heldBlockMesh) {
      this.heldBlockMesh.geometry.dispose();
    }
    this.disposeObjectGroup(this.heldPickaxe);
    this.disposeObjectGroup(this.playerAvatar.group);
    this.targetBox.geometry.dispose();
    (this.targetBox.material as THREE.Material).dispose();
    this.crackMesh.geometry.dispose();
    this.crackMat.dispose();
    this.sunDisc.geometry.dispose();
    (this.sunDisc.material as THREE.Material).dispose();
    this.moonDisc.geometry.dispose();
    (this.moonDisc.material as THREE.Material).dispose();
    this.stars.geometry.dispose();
    (this.stars.material as THREE.Material).dispose();
    if (this.ridingState?.mesh) {
      this.disposeObjectGroup(this.ridingState.mesh);
    }
    this.world.dispose();
    this.particles.dispose();
    this.drops.dispose();
    this.projectiles.dispose();
    this.mobs.clear();
    this.clouds.dispose();
    this.weatherSystem.dispose();
    this.textures.dispose();
    this.worldMaterials.opaque.dispose();
    this.worldMaterials.water.dispose();
    this.worldMaterials.glass.dispose();
    this.worldMaterials.emissive.dispose();
    this.renderer.dispose();
    if (canvas.parentElement === this.container) {
      this.container.removeChild(canvas);
    }
  }
}
