import * as THREE from 'three';
import { ATLAS_COLS, ATLAS_ROWS, BLOCKS, BlockId, TILE } from './blocks';

const TILE_PX = 16;

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function setPixel(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  x: number,
  y: number,
  r: number,
  g: number,
  b: number,
  a = 1
) {
  ctx.fillStyle = a < 1 ? `rgba(${clampByte(r)},${clampByte(g)},${clampByte(b)},${a})` : `rgb(${clampByte(r)},${clampByte(g)},${clampByte(b)})`;
  ctx.fillRect(ox + x, oy + y, 1, 1);
}

function fillNoiseTile(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  baseHex: string,
  variance: number,
  seed: number,
  speckHex?: string,
  speckChance = 0
) {
  const rand = seededRand(seed);
  const [br, bg, bb] = hexToRgb(baseHex);
  const [sr, sg, sb] = speckHex ? hexToRgb(speckHex) : [0, 0, 0];

  for (let y = 0; y < TILE_PX; y++) {
    for (let x = 0; x < TILE_PX; x++) {
      if (speckHex && rand() < speckChance) {
        const d = (rand() - 0.5) * 14;
        setPixel(ctx, ox, oy, x, y, sr + d, sg + d, sb + d);
      } else {
        const d = (rand() - 0.5) * variance;
        setPixel(ctx, ox, oy, x, y, br + d, bg + d, bb + d);
      }
    }
  }
}

function drawOreTile(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  oreHex: string,
  highlightHex: string,
  seed: number
) {
  fillNoiseTile(ctx, ox, oy, '#7f8489', 24, seed, '#686d72', 0.16);
  const rand = seededRand(seed + 999);
  const [or, og, ob] = hexToRgb(oreHex);
  const [hr, hg, hb] = hexToRgb(highlightHex);
  const clusters = [
    [3, 3],
    [10, 4],
    [6, 9],
    [11, 11],
    [3, 12],
  ];
  for (const [cx, cy] of clusters) {
    for (let dy = 0; dy < 2; dy++) {
      for (let dx = 0; dx < 2; dx++) {
        if (dx === 1 && dy === 1 && rand() > 0.5) continue;
        const hi = dx === 0 && dy === 0 && rand() > 0.35;
        setPixel(ctx, ox, oy, cx + dx, cy + dy, hi ? hr : or, hi ? hg : og, hi ? hb : ob);
      }
    }
  }
}

function drawTile(ctx: CanvasRenderingContext2D, tileIndex: number) {
  const col = tileIndex % ATLAS_COLS;
  const row = Math.floor(tileIndex / ATLAS_COLS);
  const ox = col * TILE_PX;
  const oy = row * TILE_PX;

  switch (tileIndex) {
    case TILE.GRASS_TOP: {
      fillNoiseTile(ctx, ox, oy, '#589d3e', 26, 101, '#498632', 0.22);
      const rand = seededRand(102);
      for (let i = 0; i < 16; i++) {
        setPixel(ctx, ox, oy, Math.floor(rand() * 16), Math.floor(rand() * 16), 116, 190, 74);
      }
      break;
    }
    case TILE.GRASS_SIDE: {
      fillNoiseTile(ctx, ox, oy, '#825739', 24, 201, '#6c462c', 0.18);
      const rand = seededRand(202);
      for (let x = 0; x < 16; x++) {
        const depth = 3 + Math.floor(rand() * 3);
        for (let y = 0; y < depth; y++) {
          const d = (rand() - 0.5) * 20;
          setPixel(ctx, ox, oy, x, y, 88 + d, 158 + d, 62 + d);
        }
        // subtle shadow under overhang
        setPixel(ctx, ox, oy, x, depth, 92, 60, 40);
      }
      break;
    }
    case TILE.DIRT:
      fillNoiseTile(ctx, ox, oy, '#825739', 26, 301, '#68442a', 0.2);
      break;
    case TILE.STONE: {
      fillNoiseTile(ctx, ox, oy, '#80858a', 22, 401, '#6a6f74', 0.18);
      const rand = seededRand(402);
      for (let i = 0; i < 12; i++) {
        const x = Math.floor(rand() * 13);
        const y = Math.floor(rand() * 16);
        setPixel(ctx, ox, oy, x, y, 106, 110, 115);
        setPixel(ctx, ox, oy, x + 1, y, 106, 110, 115);
      }
      break;
    }
    case TILE.COBBLESTONE: {
      fillNoiseTile(ctx, ox, oy, '#585c61', 12, 501);
      const stones = [
        [0, 0, 7, 5, '#7e8388'],
        [8, 0, 8, 4, '#6d7278'],
        [0, 6, 5, 5, '#6a6e74'],
        [6, 5, 6, 6, '#84898f'],
        [13, 5, 3, 6, '#71767b'],
        [0, 12, 8, 4, '#797e83'],
        [9, 12, 7, 4, '#6a6f75'],
      ] as const;
      const rand = seededRand(502);
      for (const [sx, sy, sw, sh, hex] of stones) {
        const [r, g, b] = hexToRgb(hex);
        for (let y = sy + 1; y < sy + sh; y++) {
          for (let x = sx + 1; x < sx + sw; x++) {
            const hi = y === sy + 1 || x === sx + 1 ? 14 : 0;
            const d = (rand() - 0.5) * 14 + hi;
            setPixel(ctx, ox, oy, x, y, r + d, g + d, b + d);
          }
        }
      }
      break;
    }
    case TILE.OAK_LOG_SIDE: {
      const rand = seededRand(601);
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const groove = x % 4 === 0 ? -18 : x % 4 === 2 ? 10 : 0;
          const d = (rand() - 0.5) * 14 + groove;
          setPixel(ctx, ox, oy, x, y, 102 + d, 74 + d, 48 + d);
        }
      }
      break;
    }
    case TILE.OAK_LOG_TOP: {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const isBark = x === 0 || x === 15 || y === 0 || y === 15;
          if (isBark) {
            setPixel(ctx, ox, oy, x, y, 92, 65, 42);
          } else {
            const dist = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
            const ring = Math.floor(dist) % 2 === 0 ? 12 : -10;
            setPixel(ctx, ox, oy, x, y, 184 + ring, 145 + ring, 96 + ring);
          }
        }
      }
      break;
    }
    case TILE.OAK_PLANKS: {
      const rand = seededRand(801);
      for (let y = 0; y < 16; y++) {
        const seamY = y % 4 === 0;
        const plankRow = Math.floor(y / 4);
        const offsetX = (plankRow % 2) * 8;
        for (let x = 0; x < 16; x++) {
          const seamX = (x + offsetX) % 8 === 0;
          if (seamY || seamX) {
            setPixel(ctx, ox, oy, x, y, 134, 96, 55);
          } else {
            const grain = (rand() - 0.5) * 14 + (y % 4 === 1 ? 10 : 0);
            setPixel(ctx, ox, oy, x, y, 188 + grain, 142 + grain, 86 + grain);
          }
        }
      }
      break;
    }
    case TILE.OAK_LEAVES: {
      const rand = seededRand(901);
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const gap = rand() < 0.16;
          if (gap) {
            // transparent leaf gap
            ctx.clearRect(ox + x, oy + y, 1, 1);
          } else {
            const shade = rand() < 0.35 ? -22 : rand() > 0.7 ? 18 : 0;
            const d = (rand() - 0.5) * 14 + shade;
            setPixel(ctx, ox, oy, x, y, 64 + d, 126 + d, 44 + d);
          }
        }
      }
      break;
    }
    case TILE.SAND:
      fillNoiseTile(ctx, ox, oy, '#e2d29b', 18, 1001, '#cfc085', 0.22);
      break;
    case TILE.SANDSTONE_TOP:
      fillNoiseTile(ctx, ox, oy, '#dac88c', 16, 1101, '#cbb77a', 0.18);
      break;
    case TILE.SANDSTONE_SIDE: {
      const rand = seededRand(1201);
      for (let y = 0; y < 16; y++) {
        const band = y < 3 ? 12 : y === 6 || y === 12 ? -14 : 0;
        for (let x = 0; x < 16; x++) {
          const d = (rand() - 0.5) * 12 + band;
          setPixel(ctx, ox, oy, x, y, 214 + d, 195 + d, 136 + d);
        }
      }
      break;
    }
    case TILE.WATER: {
      const rand = seededRand(1301);
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const wave = Math.sin((x + y * 0.5) * 0.8) * 14;
          const d = (rand() - 0.5) * 10 + wave;
          setPixel(ctx, ox, oy, x, y, 42 + d * 0.5, 128 + d, 218 + d * 0.6, 0.78);
        }
      }
      break;
    }
    case TILE.GLASS: {
      ctx.clearRect(ox, oy, 16, 16);
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const border = x === 0 || x === 15 || y === 0 || y === 15;
          const innerBorder = x === 1 || x === 14 || y === 1 || y === 14;
          const glint = (x + y === 5 || x + y === 6 || (x === 11 && y === 11) || (x === 12 && y === 10));
          if (border) {
            setPixel(ctx, ox, oy, x, y, 168, 218, 240, 0.92);
          } else if (innerBorder) {
            setPixel(ctx, ox, oy, x, y, 210, 240, 252, 0.55);
          } else if (glint) {
            setPixel(ctx, ox, oy, x, y, 245, 252, 255, 0.72);
          } else {
            setPixel(ctx, ox, oy, x, y, 185, 232, 250, 0.16);
          }
        }
      }
      break;
    }
    case TILE.BRICK: {
      const rand = seededRand(1501);
      for (let y = 0; y < 16; y++) {
        const mortarY = y % 4 === 0;
        const rowIdx = Math.floor(y / 4);
        const shift = (rowIdx % 2) * 4;
        for (let x = 0; x < 16; x++) {
          const mortarX = (x + shift) % 8 === 0;
          if (mortarY || mortarX) {
            setPixel(ctx, ox, oy, x, y, 198, 194, 186);
          } else {
            const d = (rand() - 0.5) * 20;
            setPixel(ctx, ox, oy, x, y, 162 + d, 76 + d * 0.6, 58 + d * 0.5);
          }
        }
      }
      break;
    }
    case TILE.COAL_ORE:
      drawOreTile(ctx, ox, oy, '#24272c', '#3c4048', 1601);
      break;
    case TILE.IRON_ORE:
      drawOreTile(ctx, ox, oy, '#c79f7d', '#e4c2a3', 1701);
      break;
    case TILE.GOLD_ORE:
      drawOreTile(ctx, ox, oy, '#eab308', '#fef08a', 1801);
      break;
    case TILE.DIAMOND_ORE:
      drawOreTile(ctx, ox, oy, '#2dd4bf', '#a5f3fc', 1901);
      break;
    case TILE.SUNSTONE: {
      const rand = seededRand(2001);
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const edge = x === 0 || x === 15 || y === 0 || y === 15;
          if (edge) {
            setPixel(ctx, ox, oy, x, y, 186, 128, 48);
          } else {
            const d = (rand() - 0.5) * 30;
            const hot = rand() > 0.65 ? 25 : 0;
            setPixel(ctx, ox, oy, x, y, 250 + d * 0.2, 205 + d + hot, 95 + d + hot * 2);
          }
        }
      }
      break;
    }
    case TILE.SNOW:
      fillNoiseTile(ctx, ox, oy, '#eef4f8', 12, 2101, '#dbe8f2', 0.2);
      break;
    case TILE.BEDROCK:
      fillNoiseTile(ctx, ox, oy, '#2d3036', 38, 2201, '#191b1f', 0.3);
      break;
    case TILE.BIRCH_LOG_SIDE: {
      const rand = seededRand(2301);
      fillNoiseTile(ctx, ox, oy, '#e4e1d8', 14, 2302);
      for (let i = 0; i < 10; i++) {
        const y = Math.floor(rand() * 15);
        const x = Math.floor(rand() * 13);
        const len = 2 + Math.floor(rand() * 3);
        for (let dx = 0; dx < len; dx++) {
          setPixel(ctx, ox, oy, (x + dx) % 16, y, 52, 50, 48);
        }
      }
      break;
    }
    case TILE.BIRCH_LOG_TOP: {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const isBark = x === 0 || x === 15 || y === 0 || y === 15;
          if (isBark) {
            setPixel(ctx, ox, oy, x, y, 224, 220, 210);
          } else {
            const dist = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
            const ring = Math.floor(dist) % 2 === 0 ? 10 : -10;
            setPixel(ctx, ox, oy, x, y, 204 + ring, 178 + ring, 128 + ring);
          }
        }
      }
      break;
    }
    case TILE.BIRCH_LEAVES: {
      const rand = seededRand(2401);
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const gap = rand() < 0.16;
          if (gap) {
            ctx.clearRect(ox + x, oy + y, 1, 1);
          } else {
            const shade = rand() < 0.35 ? -18 : rand() > 0.7 ? 16 : 0;
            const d = (rand() - 0.5) * 14 + shade;
            setPixel(ctx, ox, oy, x, y, 96 + d, 152 + d, 68 + d);
          }
        }
      }
      break;
    }
    case TILE.SPRUCE_LOG_SIDE: {
      const rand = seededRand(2501);
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const groove = x % 3 === 0 ? -14 : x % 3 === 1 ? 8 : 0;
          const d = (rand() - 0.5) * 12 + groove;
          setPixel(ctx, ox, oy, x, y, 68 + d, 46 + d, 30 + d);
        }
      }
      break;
    }
    case TILE.SPRUCE_LOG_TOP: {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const isBark = x === 0 || x === 15 || y === 0 || y === 15;
          if (isBark) {
            setPixel(ctx, ox, oy, x, y, 62, 42, 28);
          } else {
            const dist = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
            const ring = Math.floor(dist) % 2 === 0 ? 10 : -8;
            setPixel(ctx, ox, oy, x, y, 152 + ring, 114 + ring, 74 + ring);
          }
        }
      }
      break;
    }
    case TILE.SPRUCE_LEAVES: {
      const rand = seededRand(2701);
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const gap = rand() < 0.14;
          if (gap) {
            ctx.clearRect(ox + x, oy + y, 1, 1);
          } else {
            const shade = rand() < 0.4 ? -16 : rand() > 0.72 ? 14 : 0;
            const d = (rand() - 0.5) * 12 + shade;
            setPixel(ctx, ox, oy, x, y, 34 + d, 78 + d, 48 + d);
          }
        }
      }
      break;
    }
    case TILE.MOSSY_COBBLE: {
      fillNoiseTile(ctx, ox, oy, '#585c61', 12, 2801);
      const rand = seededRand(2802);
      const stones = [
        [0, 0, 7, 5, '#7a8085'],
        [8, 0, 8, 4, '#6a7075'],
        [0, 6, 5, 5, '#686e73'],
        [6, 5, 6, 6, '#82888e'],
        [13, 5, 3, 6, '#6d7378'],
        [0, 12, 8, 4, '#767c82'],
        [9, 12, 7, 4, '#676d73'],
      ] as const;
      for (const [sx, sy, sw, sh, hex] of stones) {
        const [r, g, b] = hexToRgb(hex);
        for (let y = sy + 1; y < sy + sh; y++) {
          for (let x = sx + 1; x < sx + sw; x++) {
            const d = (rand() - 0.5) * 14;
            setPixel(ctx, ox, oy, x, y, r + d, g + d, b + d);
          }
        }
      }
      for (let i = 0; i < 42; i++) {
        const mx = Math.floor(rand() * 16);
        const my = Math.floor(rand() * 16);
        const d = (rand() - 0.5) * 20;
        setPixel(ctx, ox, oy, mx, my, 74 + d, 134 + d, 58 + d);
      }
      break;
    }
    case TILE.BASALT: {
      const rand = seededRand(2901);
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const streak = x % 4 === 0 ? -10 : x % 4 === 2 ? 8 : 0;
          const d = (rand() - 0.5) * 14 + streak;
          setPixel(ctx, ox, oy, x, y, 56 + d, 60 + d, 68 + d);
        }
      }
      break;
    }
    case TILE.LANTERN: {
      const rand = seededRand(3001);
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const frame = x <= 1 || x >= 14 || y <= 1 || y >= 14 || x === 7 || x === 8;
          if (frame && (x <= 1 || x >= 14 || y <= 1 || y >= 14)) {
            setPixel(ctx, ox, oy, x, y, 48, 54, 64);
          } else if ((x === 2 || x === 13) && (y === 2 || y === 13)) {
            setPixel(ctx, ox, oy, x, y, 68, 76, 88);
          } else {
            const centerGlow = Math.max(0, 1 - Math.hypot(x - 7.5, y - 7.5) / 8);
            const d = (rand() - 0.5) * 14;
            setPixel(ctx, ox, oy, x, y, 245 + centerGlow * 10, 175 + centerGlow * 65 + d, 60 + centerGlow * 95 + d);
          }
        }
      }
      break;
    }
    case TILE.CLAY:
      fillNoiseTile(ctx, ox, oy, '#9aa5b2', 16, 3101, '#84909e', 0.24);
      break;
    case TILE.ICE: {
      const rand = seededRand(3201);
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const streak = (x + y) % 7 === 0 || (x === 3 && y > 2 && y < 10) ? 28 : 0;
          const d = (rand() - 0.5) * 14 + streak;
          setPixel(ctx, ox, oy, x, y, 138 + d, 202 + d, 245 + d * 0.5);
        }
      }
      break;
    }
    case TILE.SPRUCE_PLANKS: {
      const rand = seededRand(3301);
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const seam = y % 4 === 0 || (x % 8 === 0 && Math.floor(y / 4) % 2 === 0);
          if (seam) {
            setPixel(ctx, ox, oy, x, y, 66, 44, 28);
          } else {
            const grain = Math.sin(x * 0.65 + y * 0.1) * 7 + (rand() - 0.5) * 10;
            setPixel(ctx, ox, oy, x, y, 114 + grain, 78 + grain, 48 + grain);
          }
        }
      }
      break;
    }
    case TILE.BIRCH_PLANKS: {
      const rand = seededRand(3401);
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const seam = y % 4 === 0 || (x % 8 === 0 && Math.floor(y / 4) % 2 === 1);
          if (seam) {
            setPixel(ctx, ox, oy, x, y, 168, 152, 122);
          } else {
            const grain = Math.sin(x * 0.6 + y * 0.1) * 5 + (rand() - 0.5) * 8;
            setPixel(ctx, ox, oy, x, y, 222 + grain, 206 + grain, 174 + grain);
          }
        }
      }
      break;
    }
    case TILE.MARBLE: {
      const rand = seededRand(3501);
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const vein = Math.abs(((x * 2 + y) % 13) - 6) === 0;
          const border = x === 0 || y === 0;
          const d = (rand() - 0.5) * 10;
          if (border) {
            setPixel(ctx, ox, oy, x, y, 198 + d, 201 + d, 206 + d);
          } else if (vein) {
            setPixel(ctx, ox, oy, x, y, 182 + d, 184 + d, 190 + d);
          } else {
            setPixel(ctx, ox, oy, x, y, 232 + d, 230 + d, 224 + d);
          }
        }
      }
      break;
    }
    case TILE.CRYSTAL: {
      fillNoiseTile(ctx, ox, oy, '#24223b', 14, 3601, '#1a182d', 0.35);
      const shards = [
        [3, 3], [4, 3], [4, 4], [5, 4], [5, 5],
        [10, 2], [11, 2], [11, 3], [12, 3], [11, 4],
        [6, 9], [7, 9], [7, 10], [8, 10], [7, 11], [8, 11],
        [2, 11], [3, 11], [3, 12],
        [12, 11], [13, 11], [12, 12], [13, 12],
      ];
      for (const [x, y] of shards) {
        const bright = (x + y) % 2 === 0;
        setPixel(ctx, ox, oy, x, y, bright ? 125 : 56, bright ? 245 : 196, 255);
      }
      break;
    }
    case TILE.OBSIDIAN: {
      const rand = seededRand(3701);
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const sheen = rand() < 0.16;
          const d = (rand() - 0.5) * 12;
          if (sheen) {
            setPixel(ctx, ox, oy, x, y, 76 + d, 48 + d, 108 + d);
          } else {
            setPixel(ctx, ox, oy, x, y, 28 + d, 22 + d, 38 + d);
          }
        }
      }
      break;
    }
    case TILE.CACTUS_SIDE: {
      const rand = seededRand(3801);
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const rib = x % 4 === 0 ? -18 : x % 4 === 2 ? 14 : 0;
          const spine = x % 4 === 1 && y % 5 === 2;
          if (spine) {
            setPixel(ctx, ox, oy, x, y, 226, 222, 188);
          } else {
            const d = (rand() - 0.5) * 12 + rib;
            setPixel(ctx, ox, oy, x, y, 52 + d, 128 + d, 56 + d);
          }
        }
      }
      break;
    }
    case TILE.CACTUS_TOP: {
      const rand = seededRand(3901);
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const rim = x === 0 || x === 15 || y === 0 || y === 15;
          const d = (rand() - 0.5) * 12;
          if (rim) {
            setPixel(ctx, ox, oy, x, y, 42 + d, 108 + d, 46 + d);
          } else {
            setPixel(ctx, ox, oy, x, y, 76 + d, 152 + d, 72 + d);
          }
        }
      }
      break;
    }
    case TILE.CHERRY_LOG_SIDE: {
      const rand = seededRand(4001);
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const band = y % 5 === 2 && rand() > 0.3 ? 16 : 0;
          const d = (rand() - 0.5) * 12 + band;
          setPixel(ctx, ox, oy, x, y, 74 + d, 46 + d, 54 + d);
        }
      }
      break;
    }
    case TILE.CHERRY_LOG_TOP: {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const isBark = x === 0 || x === 15 || y === 0 || y === 15;
          if (isBark) {
            setPixel(ctx, ox, oy, x, y, 70, 42, 50);
          } else {
            const dist = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
            const ring = Math.floor(dist) % 2 === 0 ? 10 : -8;
            setPixel(ctx, ox, oy, x, y, 212 + ring, 168 + ring, 158 + ring);
          }
        }
      }
      break;
    }
    case TILE.CHERRY_LEAVES: {
      const rand = seededRand(4201);
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          if (rand() < 0.14) {
            ctx.clearRect(ox + x, oy + y, 1, 1);
          } else {
            const bright = rand() > 0.65 ? 20 : rand() < 0.25 ? -22 : 0;
            const d = (rand() - 0.5) * 12 + bright;
            setPixel(ctx, ox, oy, x, y, 242 + d * 0.4, 156 + d, 194 + d * 0.7);
          }
        }
      }
      break;
    }
    case TILE.LAVA: {
      const rand = seededRand(4301);
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const swirl = Math.sin(x * 0.7 + y * 0.5) + Math.cos(y * 0.8 - x * 0.4);
          const hot = swirl > 0.7 || rand() > 0.84;
          const d = (rand() - 0.5) * 20;
          if (hot) {
            setPixel(ctx, ox, oy, x, y, 255, 205 + d, 68 + d);
          } else {
            setPixel(ctx, ox, oy, x, y, 224 + d, 76 + d, 18 + d * 0.4);
          }
        }
      }
      break;
    }
    case TILE.TORCH: {
      const rand = seededRand(4401);
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const d = (rand() - 0.5) * 16;
          if (y < 5) {
            const core = y >= 1 && y <= 3 && x >= 4 && x <= 11;
            setPixel(ctx, ox, oy, x, y, core ? 255 : 249, core ? 242 : 146 + d, core ? 130 : 28);
          } else if (y === 5) {
            setPixel(ctx, ox, oy, x, y, 72, 48, 28);
          } else {
            const grain = x % 4 === 0 ? -14 : 6;
            setPixel(ctx, ox, oy, x, y, 138 + grain + d * 0.5, 92 + grain + d * 0.4, 48 + d * 0.3);
          }
        }
      }
      break;
    }
    case TILE.LADDER: {
      ctx.clearRect(ox, oy, 16, 16);
      for (let y = 0; y < 16; y++) {
        setPixel(ctx, ox, oy, 2, y, 166, 118, 66);
        setPixel(ctx, ox, oy, 3, y, 134, 92, 48);
        setPixel(ctx, ox, oy, 12, y, 166, 118, 66);
        setPixel(ctx, ox, oy, 13, y, 134, 92, 48);
        if (y === 2 || y === 6 || y === 10 || y === 14) {
          for (let x = 2; x <= 13; x++) {
            setPixel(ctx, ox, oy, x, y, 186, 136, 78);
            setPixel(ctx, ox, oy, x, y + 1, 142, 98, 52);
          }
        }
      }
      break;
    }
    case TILE.DOOR: {
      const rand = seededRand(4601);
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const windowHole = y >= 2 && y <= 6 && ((x >= 3 && x <= 6) || (x >= 9 && x <= 12));
          if (windowHole) {
            ctx.clearRect(ox + x, oy + y, 1, 1);
          } else if (x === 12 && y === 9) {
            setPixel(ctx, ox, oy, x, y, 224, 188, 68);
          } else {
            const frame = x === 0 || x === 15 || y === 0 || y === 15 || x === 7 || y === 8;
            const d = (rand() - 0.5) * 10;
            if (frame) setPixel(ctx, ox, oy, x, y, 122 + d, 82 + d, 42 + d);
            else setPixel(ctx, ox, oy, x, y, 166 + d, 116 + d, 64 + d);
          }
        }
      }
      break;
    }
    case TILE.CHEST_SIDE: {
      const rand = seededRand(4701);
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const border = x === 0 || x === 15 || y === 0 || y === 15 || y === 5;
          const d = (rand() - 0.5) * 10;
          if (border) setPixel(ctx, ox, oy, x, y, 98 + d, 66 + d, 34 + d);
          else setPixel(ctx, ox, oy, x, y, 166 + d, 116 + d, 62 + d);
        }
      }
      break;
    }
    case TILE.CHEST_FRONT: {
      const rand = seededRand(4801);
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const latch = x >= 6 && x <= 9 && y >= 4 && y <= 7;
          const border = x === 0 || x === 15 || y === 0 || y === 15 || y === 5;
          const d = (rand() - 0.5) * 10;
          if (latch) setPixel(ctx, ox, oy, x, y, 206, 212, 220);
          else if (border) setPixel(ctx, ox, oy, x, y, 98 + d, 66 + d, 34 + d);
          else setPixel(ctx, ox, oy, x, y, 166 + d, 116 + d, 62 + d);
        }
      }
      break;
    }
    case TILE.FURNACE_SIDE: {
      fillNoiseTile(ctx, ox, oy, '#6e7379', 20, 4901, '#585c62', 0.25);
      break;
    }
    case TILE.FURNACE_FRONT: {
      fillNoiseTile(ctx, ox, oy, '#686d73', 18, 5001, '#52565c', 0.22);
      for (let y = 3; y <= 6; y++) {
        for (let x = 3; x <= 12; x++) {
          setPixel(ctx, ox, oy, x, y, 28, 30, 34);
        }
      }
      for (let y = 9; y <= 13; y++) {
        for (let x = 4; x <= 11; x++) {
          const ember = y >= 11 && x >= 5 && x <= 10;
          setPixel(ctx, ox, oy, x, y, ember ? 245 : 32, ember ? 116 : 34, ember ? 28 : 38);
        }
      }
      break;
    }
    case TILE.BED_TOP: {
      const rand = seededRand(5101);
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const d = (rand() - 0.5) * 10;
          if (x <= 1 || x >= 14 || y === 0 || y === 15) {
            setPixel(ctx, ox, oy, x, y, 122 + d, 82 + d, 46 + d);
          } else if (y >= 2 && y <= 5) {
            setPixel(ctx, ox, oy, x, y, 238 + d * 0.5, 236 + d * 0.5, 230 + d * 0.5);
          } else {
            setPixel(ctx, ox, oy, x, y, 196 + d, 48 + d * 0.5, 52 + d * 0.5);
          }
        }
      }
      break;
    }
    case TILE.FARMLAND: {
      const rand = seededRand(5201);
      for (let y = 0; y < 16; y++) {
        const furrow = y % 4 === 1 || y % 4 === 2;
        for (let x = 0; x < 16; x++) {
          const d = (rand() - 0.5) * 14;
          const r = (furrow ? 72 : 98) + d;
          const g = (furrow ? 46 : 64) + d;
          const b = (furrow ? 28 : 40) + d;
          setPixel(ctx, ox, oy, x, y, r, g, b);
        }
      }
      break;
    }
    case TILE.WHEAT_YOUNG: {
      ctx.clearRect(ox, oy, 16, 16);
      const stalks = [2, 5, 8, 11, 13];
      for (const sx of stalks) {
        const h = sx % 2 === 0 ? 6 : 5;
        for (let y = 15; y >= 16 - h; y--) {
          setPixel(ctx, ox, oy, sx, y, y < 12 ? 124 : 74, y < 12 ? 210 : 158, y < 12 ? 68 : 46);
        }
      }
      break;
    }
    case TILE.WHEAT_MATURE: {
      ctx.clearRect(ox, oy, 16, 16);
      const stalks = [2, 5, 8, 11, 14];
      for (const sx of stalks) {
        for (let y = 15; y >= 3; y--) {
          const isHead = y <= 7;
          const r = isHead ? (y % 2 === 0 ? 238 : 212) : 168;
          const g = isHead ? (y % 2 === 0 ? 196 : 160) : 138;
          const b = isHead ? 54 : 46;
          setPixel(ctx, ox, oy, sx, y, r, g, b);
          if (isHead && sx > 0 && y % 2 === 0) {
            setPixel(ctx, ox, oy, sx - 1, y, 224, 178, 48);
          }
        }
      }
      break;
    }
    case TILE.WOOL: {
      const rand = seededRand(5501);
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const weave = ((x + y) % 2 === 0 ? 5 : -5) + (rand() - 0.5) * 14;
          setPixel(ctx, ox, oy, x, y, 238 + weave, 236 + weave, 230 + weave);
        }
      }
      break;
    }
    case TILE.BLAST_KEG_SIDE: {
      // Reinforced oak blast keg with iron hoops and amber-charcoal hazard band
      const rand = seededRand(5601);
      for (let y = 0; y < 16; y++) {
        const isHoop = y === 2 || y === 3 || y === 12 || y === 13;
        const isBand = y >= 6 && y <= 9;
        for (let x = 0; x < 16; x++) {
          const d = (rand() - 0.5) * 14;
          if (isHoop) {
            setPixel(ctx, ox, oy, x, y, 58 + d * 0.5, 64 + d * 0.5, 74 + d * 0.5);
          } else if (isBand) {
            const stripe = ((x + y) % 4) < 2;
            if (stripe) {
              setPixel(ctx, ox, oy, x, y, 245 + d * 0.3, 158 + d * 0.5, 22);
            } else {
              setPixel(ctx, ox, oy, x, y, 28 + d * 0.4, 30 + d * 0.4, 36 + d * 0.4);
            }
          } else {
            const stave = x % 4 === 0 ? -18 : 6;
            setPixel(ctx, ox, oy, x, y, 108 + stave + d, 68 + stave * 0.7 + d * 0.7, 38 + d * 0.5);
          }
        }
      }
      break;
    }
    case TILE.BLAST_KEG_TOP: {
      const rand = seededRand(5701);
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const d = (rand() - 0.5) * 12;
          const border = x === 0 || x === 15 || y === 0 || y === 15;
          const collar = x >= 5 && x <= 10 && y >= 5 && y <= 10;
          const fuseCore = x >= 7 && x <= 8 && y >= 7 && y <= 8;
          if (border) setPixel(ctx, ox, oy, x, y, 56, 62, 72);
          else if (fuseCore) setPixel(ctx, ox, oy, x, y, 253, 224, 71);
          else if (collar) setPixel(ctx, ox, oy, x, y, 212, 164, 74);
          else setPixel(ctx, ox, oy, x, y, 114 + d, 74 + d * 0.8, 42 + d * 0.6);
        }
      }
      break;
    }
    case TILE.LEVER_OFF:
    case TILE.LEVER_ON: {
      const on = tileIndex === TILE.LEVER_ON;
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const isHandle = x >= 6 && x <= 9 && y >= 2 && y <= 11;
          if (isHandle) {
            if (y <= 5) setPixel(ctx, ox, oy, x, y, on ? 239 : 120, on ? 68 : 113, on ? 68 : 108);
            else setPixel(ctx, ox, oy, x, y, 146, 98, 56);
          } else {
            setPixel(ctx, ox, oy, x, y, 108, 112, 118);
          }
        }
      }
      break;
    }
    case TILE.PRESSURE_PLATE: {
      const rand = seededRand(6001);
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const rim = x <= 1 || x >= 14 || y <= 1 || y >= 14;
          const d = (rand() - 0.5) * 10;
          const v = (rim ? 105 : 148) + d;
          setPixel(ctx, ox, oy, x, y, v, v + 2, v + 6);
        }
      }
      break;
    }
    case TILE.LAMP_OFF:
    case TILE.LAMP_ON: {
      const on = tileIndex === TILE.LAMP_ON;
      const rand = seededRand(6101);
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const frame = x <= 1 || x >= 14 || y <= 1 || y >= 14 || (x === y || x + y === 15);
          const d = (rand() - 0.5) * 14;
          if (frame) {
            setPixel(ctx, ox, oy, x, y, 78 + d, 48 + d, 32 + d);
          } else if (on) {
            setPixel(ctx, ox, oy, x, y, 252 + d * 0.4, 214 + d * 0.6, 104 + d);
          } else {
            setPixel(ctx, ox, oy, x, y, 114 + d, 78 + d, 44 + d);
          }
        }
      }
      break;
    }
    case TILE.WIRE_OFF:
    case TILE.WIRE_ON: {
      const on = tileIndex === TILE.WIRE_ON;
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const cross = Math.abs(x - 7.5) <= 2 || Math.abs(y - 7.5) <= 2;
          if (cross) {
            setPixel(ctx, ox, oy, x, y, on ? 248 : 138, on ? 68 : 30, on ? 68 : 36);
          } else {
            setPixel(ctx, ox, oy, x, y, 64, 68, 76);
          }
        }
      }
      break;
    }
    case TILE.ENCHANT_TOP: {
      // Crystavale Runic Marble-and-Crystal Altar top
      const rand = seededRand(6501);
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const d = (rand() - 0.5) * 10;
          const outerSlate = x <= 1 || x >= 14 || y <= 1 || y >= 14;
          const goldFrame = (x === 2 || x === 13 || y === 2 || y === 13) && !outerSlate;
          const dx = Math.abs(x - 7.5);
          const dy = Math.abs(y - 7.5);
          const core = dx <= 1 && dy <= 1;
          const starCross = (dx <= 0.6 && dy <= 4.6) || (dy <= 0.6 && dx <= 4.6);
          const starDiag = Math.abs(dx - dy) < 0.8 && dx <= 3.6;
          if (outerSlate) {
            setPixel(ctx, ox, oy, x, y, 44 + d, 52 + d, 68 + d);
          } else if (goldFrame) {
            setPixel(ctx, ox, oy, x, y, 212 + d, 164 + d, 74);
          } else if (core) {
            setPixel(ctx, ox, oy, x, y, 224, 250, 255);
          } else if (starCross || starDiag) {
            setPixel(ctx, ox, oy, x, y, 34, 211, 238);
          } else {
            setPixel(ctx, ox, oy, x, y, 216 + d, 222 + d, 232 + d);
          }
        }
      }
      break;
    }
    case TILE.ENCHANT_SIDE: {
      // Slate pedestal with marble cap, bronze band, and cyan rune pillars
      const rand = seededRand(6601);
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const d = (rand() - 0.5) * 10;
          if (y <= 2) {
            setPixel(ctx, ox, oy, x, y, 218 + d, 224 + d, 234 + d);
          } else if (y === 3) {
            setPixel(ctx, ox, oy, x, y, 212 + d * 0.5, 164 + d * 0.5, 74);
          } else if ((x === 4 || x === 11) && y >= 6 && y <= 11) {
            setPixel(ctx, ox, oy, x, y, 56, 224, 248);
          } else if ((x === 7 || x === 8) && y >= 7 && y <= 9) {
            setPixel(ctx, ox, oy, x, y, 165, 243, 252);
          } else {
            setPixel(ctx, ox, oy, x, y, 44 + d, 52 + d, 68 + d);
          }
        }
      }
      break;
    }
    case TILE.BREWING: {
      const rand = seededRand(6701);
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const d = (rand() - 0.5) * 12;
          const flaskL = x >= 2 && x <= 5 && y >= 7 && y <= 12;
          const flaskR = x >= 10 && x <= 13 && y >= 7 && y <= 12;
          const rod = x >= 7 && x <= 8 && y >= 2 && y <= 13;
          if (rod) {
            setPixel(ctx, ox, oy, x, y, 245, 168, 42);
          } else if (flaskL) {
            setPixel(ctx, ox, oy, x, y, 244, 72, 118);
          } else if (flaskR) {
            setPixel(ctx, ox, oy, x, y, 56, 189, 248);
          } else if (y >= 13) {
            setPixel(ctx, ox, oy, x, y, 92 + d, 96 + d, 104 + d);
          } else {
            setPixel(ctx, ox, oy, x, y, 58 + d, 62 + d, 72 + d);
          }
        }
      }
      break;
    }
    case TILE.PORTAL: {
      // Shimmering cyan-turquoise arcane crystal rift
      const rand = seededRand(6801);
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const swirl = Math.sin(x * 0.7 + y * 0.5) * 24 + (rand() - 0.5) * 16;
          const glint = Math.abs(x - 7.5) + Math.abs(y - 7.5) < 3.5;
          if (glint) {
            setPixel(ctx, ox, oy, x, y, 210 + swirl * 0.3, 248, 255);
          } else {
            setPixel(ctx, ox, oy, x, y, 36 + swirl * 0.5, 196 + swirl, 240 + swirl * 0.35);
          }
        }
      }
      break;
    }
    case TILE.CHERRY_PLANKS: {
      const rand = seededRand(6901);
      for (let y = 0; y < 16; y++) {
        const seamY = y % 4 === 0;
        for (let x = 0; x < 16; x++) {
          const d = (rand() - 0.5) * 12;
          const seamX = (y < 8 && x === 7) || (y >= 8 && x === 14);
          const shade = seamY || seamX ? -28 : 0;
          setPixel(ctx, ox, oy, x, y, 224 + d + shade, 156 + d + shade * 0.8, 174 + d + shade * 0.8);
        }
      }
      break;
    }
    case TILE.BOOKSHELF_SIDE: {
      const rand = seededRand(7001);
      const spines = [
        [194, 62, 58],
        [56, 132, 184],
        [72, 156, 84],
        [208, 162, 58],
        [148, 86, 188],
      ];
      for (let y = 0; y < 16; y++) {
        const isShelf = y <= 1 || y === 7 || y === 8 || y >= 14;
        for (let x = 0; x < 16; x++) {
          const d = (rand() - 0.5) * 12;
          if (isShelf || x === 0 || x === 15) {
            setPixel(ctx, ox, oy, x, y, 168 + d, 118 + d, 72 + d);
          } else {
            const bookIdx = Math.floor((x + (y < 8 ? 0 : 2)) / 3) % spines.length;
            const [br, bg, bb] = spines[bookIdx];
            const isGoldBand = (y === 3 || y === 10) && x % 3 === 1;
            if (isGoldBand) setPixel(ctx, ox, oy, x, y, 238, 206, 118);
            else setPixel(ctx, ox, oy, x, y, br + d * 0.5, bg + d * 0.5, bb + d * 0.5);
          }
        }
      }
      break;
    }
    case TILE.PUMPKIN_SIDE: {
      const rand = seededRand(7101);
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const rib = x % 4 === 0 ? -24 : x % 4 === 2 ? 14 : 0;
          const d = (rand() - 0.5) * 12;
          setPixel(ctx, ox, oy, x, y, 224 + rib + d, 114 + rib * 0.6 + d * 0.6, 28 + d * 0.4);
        }
      }
      break;
    }
    case TILE.PUMPKIN_TOP: {
      const rand = seededRand(7201);
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const d = (rand() - 0.5) * 12;
          if (x >= 6 && x <= 9 && y >= 6 && y <= 9) {
            setPixel(ctx, ox, oy, x, y, 88 + d, 122 + d, 42 + d);
          } else {
            const groove = Math.abs(x - 7.5) < 1 || Math.abs(y - 7.5) < 1 ? -18 : 0;
            setPixel(ctx, ox, oy, x, y, 222 + groove + d, 118 + groove * 0.6 + d * 0.6, 26 + d * 0.4);
          }
        }
      }
      break;
    }
    case TILE.JACK_O_LANTERN_FRONT: {
      const rand = seededRand(7301);
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const rib = x % 4 === 0 ? -22 : 0;
          const d = (rand() - 0.5) * 10;
          const eyeL = x >= 3 && x <= 5 && y >= 4 && y <= 6;
          const eyeR = x >= 10 && x <= 12 && y >= 4 && y <= 6;
          const nose = x >= 7 && x <= 8 && y >= 7 && y <= 8;
          const mouth =
            y >= 10 &&
            y <= 12 &&
            x >= 3 &&
            x <= 12 &&
            !(y === 10 && (x === 5 || x === 10)) &&
            !(y === 12 && (x === 3 || x === 7 || x === 12));
          if (eyeL || eyeR || nose || mouth) {
            setPixel(ctx, ox, oy, x, y, 254, 226, 108);
          } else {
            setPixel(ctx, ox, oy, x, y, 224 + rib + d, 114 + rib * 0.6 + d * 0.6, 28 + d * 0.4);
          }
        }
      }
      break;
    }
    case TILE.CAMPFIRE_LOG: {
      const rand = seededRand(7401);
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const d = (rand() - 0.5) * 16;
          const charEdge = x <= 2 || x >= 13;
          if (charEdge) setPixel(ctx, ox, oy, x, y, 52 + d, 38 + d, 32 + d);
          else setPixel(ctx, ox, oy, x, y, 118 + d, 76 + d, 44 + d);
        }
      }
      break;
    }
    case TILE.CAMPFIRE_EMBER: {
      const rand = seededRand(7501);
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const dist = Math.hypot(x - 7.5, y - 7.5);
          const d = (rand() - 0.5) * 20;
          if (dist < 3.4) setPixel(ctx, ox, oy, x, y, 254, 212 + d * 0.5, 72);
          else if (dist < 6.2) setPixel(ctx, ox, oy, x, y, 242 + d * 0.4, 102 + d * 0.5, 24);
          else setPixel(ctx, ox, oy, x, y, 42 + d * 0.5, 28, 26);
        }
      }
      break;
    }
    case TILE.TALL_GRASS: {
      ctx.clearRect(ox, oy, 16, 16);
      const blades = [
        [2, 9],
        [4, 12],
        [6, 10],
        [9, 13],
        [11, 11],
        [13, 8],
      ];
      for (const [bx, h] of blades) {
        for (let y = 15; y >= 16 - h; y--) {
          const tip = y <= 17 - h;
          setPixel(ctx, ox, oy, bx, y, tip ? 132 : 76, tip ? 204 : 154, tip ? 56 : 42);
        }
      }
      break;
    }
    case TILE.WILDFLOWER: {
      ctx.clearRect(ox, oy, 16, 16);
      const stems = [
        { sx: 4, topY: 6, r: 244, g: 114, b: 182 },
        { sx: 8, topY: 4, r: 250, g: 204, b: 21 },
        { sx: 12, topY: 7, r: 192, g: 132, b: 252 },
      ];
      for (const st of stems) {
        for (let y = 15; y >= st.topY + 2; y--) {
          setPixel(ctx, ox, oy, st.sx, y, 68, 146, 48);
        }
        setPixel(ctx, ox, oy, st.sx - 1, st.topY + 1, st.r, st.g, st.b);
        setPixel(ctx, ox, oy, st.sx + 1, st.topY + 1, st.r, st.g, st.b);
        setPixel(ctx, ox, oy, st.sx, st.topY, st.r, st.g, st.b);
        setPixel(ctx, ox, oy, st.sx, st.topY + 2, st.r, st.g, st.b);
        setPixel(ctx, ox, oy, st.sx, st.topY + 1, 254, 240, 138);
      }
      break;
    }
    case TILE.COPPER_ORE: {
      drawOreTile(ctx, ox, oy, '#d97746', '#4ade80', 7801);
      break;
    }
    case TILE.COPPER_BLOCK: {
      const rand = seededRand(7901);
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const border = x === 0 || x === 15 || y === 0 || y === 15;
          const patina = ((x === 3 && y === 4) || (x === 11 && y === 12) || (x === 12 && y === 3));
          const d = (rand() - 0.5) * 14;
          if (patina) setPixel(ctx, ox, oy, x, y, 86, 186, 152);
          else if (border) setPixel(ctx, ox, oy, x, y, 168 + d, 88 + d, 52 + d);
          else setPixel(ctx, ox, oy, x, y, 214 + d, 118 + d, 68 + d);
        }
      }
      break;
    }
  }
}

export interface TextureBundle {
  atlasCanvas: HTMLCanvasElement;
  atlasTexture: THREE.CanvasTexture;
  crackTextures: THREE.CanvasTexture[];
  dispose: () => void;
}

let cachedAtlasCanvas: HTMLCanvasElement | null = null;
const iconCache = new Map<BlockId, string>();

export function getAtlasCanvas(): HTMLCanvasElement {
  if (cachedAtlasCanvas) return cachedAtlasCanvas;
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_COLS * TILE_PX;
  canvas.height = ATLAS_ROWS * TILE_PX;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  for (const tileIdx of Object.values(TILE)) {
    drawTile(ctx, tileIdx);
  }
  cachedAtlasCanvas = canvas;
  return canvas;
}

export function createTextureBundle(renderer: THREE.WebGLRenderer): TextureBundle {
  const atlasCanvas = getAtlasCanvas();
  const atlasTexture = new THREE.CanvasTexture(atlasCanvas);
  atlasTexture.colorSpace = THREE.SRGBColorSpace;
  atlasTexture.magFilter = THREE.NearestFilter;
  atlasTexture.minFilter = THREE.NearestFilter;
  atlasTexture.generateMipmaps = false;
  atlasTexture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  atlasTexture.needsUpdate = true;

  // Create 5 progressive mining crack overlay textures
  const crackTextures: THREE.CanvasTexture[] = [];
  for (let stage = 0; stage < 5; stage++) {
    const c = document.createElement('canvas');
    c.width = 16;
    c.height = 16;
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, 16, 16);
    const rand = seededRand(8000 + stage * 13);
    const lineCount = 3 + stage * 4;
    ctx.fillStyle = `rgba(15, 18, 22, ${0.38 + stage * 0.1})`;
    for (let i = 0; i < lineCount; i++) {
      let x = 8 + Math.floor((rand() - 0.5) * 4);
      let y = 8 + Math.floor((rand() - 0.5) * 4);
      const steps = 3 + stage * 2;
      const dx = rand() > 0.5 ? 1 : -1;
      const dy = rand() > 0.5 ? 1 : -1;
      for (let s = 0; s < steps; s++) {
        if (x >= 0 && x < 16 && y >= 0 && y < 16) {
          ctx.fillRect(x, y, 1, 1);
        }
        if (rand() > 0.45) x += dx;
        else y += dy;
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.needsUpdate = true;
    crackTextures.push(tex);
  }

  return {
    atlasCanvas,
    atlasTexture,
    crackTextures,
    dispose: () => {
      atlasTexture.dispose();
      crackTextures.forEach((t) => t.dispose());
    },
  };
}

function drawCustomItemIcon(ctx: CanvasRenderingContext2D, blockId: BlockId): boolean {
  const px = (x: number, y: number, w: number, h: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(x * 3, y * 3, w * 3, h * 3);
  };

  if (
    blockId === BlockId.WoodPickaxe ||
    blockId === BlockId.StonePickaxe ||
    blockId === BlockId.IronPickaxe ||
    blockId === BlockId.DiamondPickaxe
  ) {
    const head =
      blockId === BlockId.WoodPickaxe
        ? '#b98b55'
        : blockId === BlockId.StonePickaxe
          ? '#94a3b8'
          : blockId === BlockId.IronPickaxe
            ? '#e2e8f0'
            : '#22d3ee';
    const hi =
      blockId === BlockId.DiamondPickaxe ? '#a5f3fc' : blockId === BlockId.IronPickaxe ? '#ffffff' : '#cbd5e1';
    // Handle diagonal
    for (let i = 3; i <= 11; i++) {
      px(i, 15 - i, 2, 2, '#8b5a2b');
    }
    // Pick head arc
    px(4, 2, 7, 2, head);
    px(3, 3, 2, 2, head);
    px(10, 3, 2, 3, head);
    px(11, 5, 2, 3, head);
    px(6, 2, 3, 1, hi);
    return true;
  }

  if (blockId === BlockId.IronSword || blockId === BlockId.DiamondSword || blockId === BlockId.CrystalSword) {
    const blade =
      blockId === BlockId.CrystalSword ? '#f43f5e' : blockId === BlockId.DiamondSword ? '#22d3ee' : '#e2e8f0';
    const edge =
      blockId === BlockId.CrystalSword ? '#fda4af' : blockId === BlockId.DiamondSword ? '#a5f3fc' : '#ffffff';
    for (let i = 0; i < 8; i++) {
      px(12 - i, 2 + i, 2, 2, blade);
      px(12 - i, 2 + i, 1, 1, edge);
    }
    px(3, 9, 5, 2, blockId === BlockId.CrystalSword ? '#facc15' : '#a16207');
    px(5, 11, 2, 2, '#78350f');
    px(2, 12, 2, 2, '#d4a44a');
    return true;
  }

  if (blockId === BlockId.Hoe) {
    for (let i = 3; i <= 11; i++) {
      px(i, 15 - i, 2, 2, '#8b5a2b');
    }
    px(7, 2, 5, 2, '#cbd5e1');
    px(11, 3, 2, 4, '#94a3b8');
    px(8, 2, 3, 1, '#f8fafc');
    return true;
  }

  if (blockId === BlockId.Bow) {
    // Curved wooden bow limbs
    px(9, 2, 2, 2, '#925e34');
    px(11, 3, 2, 3, '#a6743c');
    px(12, 6, 2, 4, '#7c4d28');
    px(11, 10, 2, 3, '#a6743c');
    px(9, 12, 2, 2, '#925e34');
    // Bowstring
    px(8, 3, 1, 10, '#e2e8f0');
    // Nocked arrow hint
    px(4, 7, 7, 1, '#d6b484');
    px(3, 6, 2, 3, '#cbd5e1');
    return true;
  }

  if (blockId === BlockId.Arrow) {
    for (let i = 3; i <= 11; i++) {
      px(i, 14 - i, 2, 1, '#a6743c');
    }
    px(10, 2, 3, 2, '#cbd5e1');
    px(11, 4, 2, 2, '#94a3b8');
    px(2, 11, 2, 2, '#f8fafc');
    px(3, 12, 2, 2, '#ef4444');
    return true;
  }

  if (blockId === BlockId.FireCharm) {
    // Gold talisman frame + glowing ember gem
    px(6, 2, 4, 2, '#facc15');
    px(4, 4, 8, 8, '#eab308');
    px(5, 5, 6, 6, '#f97316');
    px(6, 6, 4, 4, '#fef08a');
    px(7, 12, 2, 2, '#ca8a04');
    return true;
  }

  if (blockId === BlockId.WheatSeeds) {
    px(4, 9, 2, 2, '#84cc16');
    px(8, 5, 2, 2, '#a3e635');
    px(10, 9, 2, 2, '#65a30d');
    px(6, 11, 2, 2, '#bef264');
    px(5, 6, 2, 2, '#4d7c0f');
    return true;
  }

  if (blockId === BlockId.Wheat || blockId === BlockId.WheatMature || blockId === BlockId.WheatStage1) {
    const col = blockId === BlockId.WheatStage1 ? '#4ade80' : '#eab308';
    const hi = blockId === BlockId.WheatStage1 ? '#86efac' : '#fef08a';
    px(5, 4, 2, 8, col);
    px(8, 3, 2, 9, col);
    px(11, 5, 2, 7, col);
    px(4, 9, 9, 2, '#a16207');
    px(8, 4, 1, 3, hi);
    return true;
  }

  if (blockId === BlockId.Bread) {
    px(3, 6, 10, 6, '#b45309');
    px(4, 5, 8, 5, '#d97706');
    px(5, 6, 2, 2, '#fde68a');
    px(8, 6, 2, 2, '#fde68a');
    px(11, 6, 1, 2, '#fde68a');
    return true;
  }

  if (blockId === BlockId.IronIngot || blockId === BlockId.GoldIngot) {
    const base = blockId === BlockId.GoldIngot ? '#eab308' : '#cbd5e1';
    const top = blockId === BlockId.GoldIngot ? '#fef08a' : '#f8fafc';
    const dark = blockId === BlockId.GoldIngot ? '#a16207' : '#64748b';
    px(3, 7, 10, 5, dark);
    px(4, 5, 8, 5, base);
    px(5, 5, 6, 2, top);
    return true;
  }

  if (blockId === BlockId.Apple) {
    px(7, 2, 2, 2, '#78350f');
    px(9, 2, 2, 2, '#4ade80');
    px(4, 4, 8, 8, '#dc2626');
    px(5, 5, 2, 2, '#fca5a5');
    px(5, 12, 6, 1, '#991b1b');
    return true;
  }

  if (blockId === BlockId.RawMeat || blockId === BlockId.CookedMeat) {
    const fill = blockId === BlockId.CookedMeat ? '#854d0e' : '#e11d48';
    const rim = blockId === BlockId.CookedMeat ? '#451a03' : '#9f1239';
    const fat = blockId === BlockId.CookedMeat ? '#fde68a' : '#fecdd3';
    px(3, 5, 10, 6, rim);
    px(4, 6, 8, 4, fill);
    px(5, 7, 3, 2, fat);
    px(11, 7, 2, 2, '#f8fafc');
    return true;
  }

  if (blockId === BlockId.IronArmor) {
    px(3, 3, 3, 3, '#cbd5e1');
    px(10, 3, 3, 3, '#cbd5e1');
    px(4, 5, 8, 8, '#94a3b8');
    px(5, 6, 6, 5, '#e2e8f0');
    px(7, 5, 2, 3, '#334155');
    return true;
  }

  if (blockId === BlockId.Torch) {
    px(7, 6, 2, 8, '#925e34');
    px(6, 2, 4, 4, '#f97316');
    px(7, 3, 2, 2, '#fef08a');
    return true;
  }

  if (blockId === BlockId.Ladder) {
    px(4, 2, 2, 12, '#a67642');
    px(10, 2, 2, 12, '#a67642');
    px(4, 4, 8, 2, '#c89658');
    px(4, 8, 8, 2, '#c89658');
    px(4, 12, 8, 2, '#c89658');
    return true;
  }

  if (blockId === BlockId.DoorClosed) {
    px(4, 1, 8, 14, '#8c5a2b');
    px(5, 2, 6, 4, '#bae6fd');
    px(5, 8, 6, 6, '#a6743c');
    px(9, 8, 1, 2, '#facc15');
    return true;
  }

  if (blockId === BlockId.IronAxe || blockId === BlockId.DiamondAxe) {
    const head = blockId === BlockId.DiamondAxe ? '#22d3ee' : '#e2e8f0';
    const hi = blockId === BlockId.DiamondAxe ? '#a5f3fc' : '#ffffff';
    for (let i = 3; i <= 11; i++) {
      px(i, 15 - i, 2, 2, '#8b5a2b');
    }
    px(8, 2, 5, 3, head);
    px(10, 5, 4, 4, head);
    px(9, 3, 2, 2, hi);
    return true;
  }

  if (blockId === BlockId.IronShovel || blockId === BlockId.DiamondShovel) {
    const head = blockId === BlockId.DiamondShovel ? '#22d3ee' : '#e2e8f0';
    const hi = blockId === BlockId.DiamondShovel ? '#a5f3fc' : '#ffffff';
    for (let i = 3; i <= 9; i++) {
      px(i, 15 - i, 2, 2, '#8b5a2b');
    }
    px(9, 2, 5, 5, head);
    px(11, 1, 3, 2, head);
    px(10, 3, 2, 2, hi);
    return true;
  }

  if (blockId === BlockId.Shears) {
    px(3, 9, 4, 4, '#cbd5e1');
    px(9, 9, 4, 4, '#cbd5e1');
    px(4, 10, 2, 2, '#1e293b');
    px(10, 10, 2, 2, '#1e293b');
    px(5, 6, 2, 4, '#e2e8f0');
    px(9, 6, 2, 4, '#e2e8f0');
    px(6, 4, 4, 3, '#f8fafc');
    px(4, 2, 2, 4, '#e2e8f0');
    px(10, 2, 2, 4, '#e2e8f0');
    return true;
  }

  if (blockId === BlockId.Saddle) {
    px(3, 5, 10, 5, '#92400e');
    px(4, 4, 8, 4, '#b45309');
    px(2, 7, 2, 4, '#78350f');
    px(12, 7, 2, 4, '#78350f');
    px(5, 9, 2, 3, '#cbd5e1');
    px(9, 9, 2, 3, '#cbd5e1');
    return true;
  }

  if (blockId === BlockId.Boat) {
    px(2, 8, 12, 3, '#925e34');
    px(3, 11, 10, 2, '#6b4223');
    px(5, 6, 6, 2, '#b98b55');
    px(7, 4, 1, 5, '#cbd5e1');
    px(11, 7, 3, 2, '#b98b55');
    return true;
  }

  if (blockId === BlockId.OakStairs || blockId === BlockId.StoneStairs) {
    const main = blockId === BlockId.OakStairs ? '#b98b55' : '#e5e7eb';
    const shade = blockId === BlockId.OakStairs ? '#8b5a2b' : '#9ca3af';
    const top = blockId === BlockId.OakStairs ? '#d4a66a' : '#f9fafb';
    px(2, 9, 12, 5, shade);
    px(8, 3, 6, 6, main);
    px(2, 8, 6, 2, top);
    px(8, 2, 6, 2, top);
    return true;
  }

  if (blockId === BlockId.LeverOff || blockId === BlockId.LeverOn) {
    const active = blockId === BlockId.LeverOn;
    px(4, 11, 8, 3, '#64748b');
    px(7, 5, 2, 6, '#925e34');
    px(6, 3, 4, 3, active ? '#ef4444' : '#94a3b8');
    return true;
  }

  if (blockId === BlockId.WireOff || blockId === BlockId.WireOn) {
    const active = blockId === BlockId.WireOn;
    const c = active ? '#f87171' : '#b91c1c';
    px(3, 7, 10, 2, c);
    px(7, 3, 2, 10, c);
    px(6, 6, 4, 4, active ? '#fecaca' : '#ef4444');
    return true;
  }

  if (
    blockId === BlockId.PotionHeal ||
    blockId === BlockId.PotionSpeed ||
    blockId === BlockId.PotionJump ||
    blockId === BlockId.PotionNightVision
  ) {
    const liquid =
      blockId === BlockId.PotionHeal
        ? '#f43f5e'
        : blockId === BlockId.PotionSpeed
          ? '#38bdf8'
          : blockId === BlockId.PotionJump
            ? '#4ade80'
            : '#a855f7';
    const shine =
      blockId === BlockId.PotionHeal
        ? '#fda4af'
        : blockId === BlockId.PotionSpeed
          ? '#bae6fd'
          : blockId === BlockId.PotionJump
            ? '#bbf7d0'
            : '#e9d5ff';
    px(6, 2, 4, 2, '#925e34'); // cork
    px(6, 4, 4, 2, '#cbd5e1'); // neck
    px(4, 6, 8, 7, '#e2e8f0'); // glass body
    px(5, 7, 6, 5, liquid); // elixir
    px(6, 8, 2, 2, shine); // highlight
    return true;
  }

  if (blockId === BlockId.CopperIngot) {
    px(3, 6, 10, 5, '#c26034');
    px(4, 5, 8, 4, '#ea8c55');
    px(5, 6, 5, 1, '#fdba74');
    return true;
  }

  if (blockId === BlockId.PumpkinPie) {
    px(2, 7, 12, 5, '#b45309');
    px(3, 5, 10, 4, '#f59e0b');
    px(4, 6, 8, 2, '#fb923c');
    px(7, 5, 2, 2, '#fef3c7');
    return true;
  }

  if (blockId === BlockId.Fence) {
    px(3, 2, 3, 12, '#8b5a2b');
    px(10, 2, 3, 12, '#8b5a2b');
    px(2, 5, 12, 2, '#b98b55');
    px(2, 10, 12, 2, '#b98b55');
    return true;
  }

  if (blockId === BlockId.Campfire) {
    px(2, 11, 12, 3, '#7c4d2b');
    px(3, 9, 10, 3, '#9a6236');
    px(5, 4, 6, 6, '#f97316');
    px(6, 2, 4, 5, '#facc15');
    px(7, 5, 2, 3, '#fef9c3');
    return true;
  }

  if (blockId === BlockId.TallGrass) {
    px(3, 7, 2, 7, '#4d7c0f');
    px(7, 4, 2, 10, '#65a30d');
    px(11, 6, 2, 8, '#84cc16');
    return true;
  }

  if (blockId === BlockId.Wildflower) {
    px(4, 7, 1, 7, '#3f7c2c');
    px(8, 5, 1, 9, '#3f7c2c');
    px(11, 8, 1, 6, '#3f7c2c');
    px(3, 5, 3, 3, '#f472b6');
    px(7, 3, 3, 3, '#facc15');
    px(10, 6, 3, 3, '#c084fc');
    return true;
  }

  return false;
}

export function createItemCanvasTexture(blockId: BlockId): THREE.CanvasTexture | null {
  const size = 48;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = false;
  if (!drawCustomItemIcon(ctx, blockId)) return null;

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  return tex;
}

// Render crisp isometric 2D block icon onto a small canvas for UI hotbar & crafting
export function getBlockIconUrl(blockId: BlockId): string {
  const cached = iconCache.get(blockId);
  if (cached) return cached;

  const def = BLOCKS[blockId];
  const atlas = getAtlasCanvas();
  const size = 48;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  if (drawCustomItemIcon(ctx, blockId)) {
    const url = c.toDataURL();
    iconCache.set(blockId, url);
    return url;
  }

  const drawFace = (
    tileIdx: number,
    a: number,
    b: number,
    c2: number,
    d: number,
    e: number,
    f: number,
    shadeAlpha: number
  ) => {
    const col = tileIdx % ATLAS_COLS;
    const row = Math.floor(tileIdx / ATLAS_COLS);
    ctx.save();
    ctx.transform(a, b, c2, d, e, f);
    ctx.drawImage(atlas, col * TILE_PX, row * TILE_PX, TILE_PX, TILE_PX, 0, 0, 16, 16);
    if (shadeAlpha > 0) {
      ctx.fillStyle = `rgba(0, 0, 0, ${shadeAlpha})`;
      ctx.fillRect(0, 0, 16, 16);
    }
    ctx.restore();
  };

  // Isometric cube projection centered in 48x48
  const cx = 24;
  const topY = 5;
  const w = 1.08;
  const h = 0.56;

  // Top face
  drawFace(def.tiles.top, w, h, -w, h, cx, topY, 0);
  // Left face (front tile if chest/furnace)
  drawFace(def.tiles.front ?? def.tiles.side, w, h, 0, 1.18, cx - 16 * w, topY + 16 * h, 0.2);
  // Right face
  drawFace(def.tiles.side, w, -h, 0, 1.18, cx, topY + 32 * h, 0.38);

  const url = c.toDataURL();
  iconCache.set(blockId, url);
  return url;
}
