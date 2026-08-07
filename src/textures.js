import * as THREE from 'three';

// Procedurally generated, noise-based textures so blocks read as real materials
// (mottled dirt, speckled rock, grain-streaked wood) rather than flat Minecraft-style
// colors. Everything here is self-contained canvas drawing - no external image assets.

const TILE_SIZE = 256;

function hash(x, y, seed) {
  const h = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return h - Math.floor(h);
}

function valueNoise(x, y, seed) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi, seed);
  const b = hash(xi + 1, yi, seed);
  const c = hash(xi, yi + 1, seed);
  const d = hash(xi + 1, yi + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm(x, y, seed, octaves = 4) {
  let total = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    total += valueNoise(x * freq, y * freq, seed + i * 13.7) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return total / norm;
}

function clamp255(v) {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

function newCanvas() {
  const canvas = document.createElement('canvas');
  canvas.width = TILE_SIZE;
  canvas.height = TILE_SIZE;
  return canvas;
}

// Paints fractal noise-driven brightness variation over the whole tile.
function paintNoiseBase(ctx, { base, scaleX, scaleY, contrast, grain, seed, octaves = 4 }) {
  const img = ctx.createImageData(TILE_SIZE, TILE_SIZE);
  const data = img.data;
  for (let y = 0; y < TILE_SIZE; y++) {
    for (let x = 0; x < TILE_SIZE; x++) {
      const n = fbm(x * scaleX, y * scaleY, seed, octaves) * 2 - 1;
      const g = (hash(x * 0.9, y * 0.9, seed + 99) - 0.5) * grain;
      const factor = 1 + n * contrast + g;
      const i = (y * TILE_SIZE + x) * 4;
      data[i] = clamp255(base[0] * factor);
      data[i + 1] = clamp255(base[1] * factor);
      data[i + 2] = clamp255(base[2] * factor);
      data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
}

function addSpecks(ctx, { count, radiusMin, radiusMax, color, alpha, seedOffset = 0 }) {
  for (let i = 0; i < count; i++) {
    const rx = hash(i * 3.1, seedOffset, 1);
    const ry = hash(i * 7.7, seedOffset, 2);
    const rr = hash(i * 5.3, seedOffset, 3);
    const x = rx * TILE_SIZE;
    const y = ry * TILE_SIZE;
    const r = radiusMin + rr * (radiusMax - radiusMin);
    ctx.beginPath();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function makeDirtCanvas(seed = 1) {
  const canvas = newCanvas();
  const ctx = canvas.getContext('2d');
  paintNoiseBase(ctx, {
    base: [111, 74, 41],
    scaleX: 0.07,
    scaleY: 0.07,
    contrast: 0.28,
    grain: 0.1,
    seed,
  });
  addSpecks(ctx, { count: 90, radiusMin: 1, radiusMax: 3, color: '#4a3018', alpha: 0.35, seedOffset: seed + 1 });
  addSpecks(ctx, { count: 40, radiusMin: 1, radiusMax: 2.5, color: '#c99a63', alpha: 0.25, seedOffset: seed + 2 });
  return canvas;
}

function paintGrassGreen(ctx, seed) {
  paintNoiseBase(ctx, {
    base: [80, 138, 58],
    scaleX: 0.11,
    scaleY: 0.16,
    contrast: 0.22,
    grain: 0.14,
    seed,
  });
  addSpecks(ctx, { count: 70, radiusMin: 1, radiusMax: 2, color: '#3f7a2c', alpha: 0.3, seedOffset: seed + 4 });
  addSpecks(ctx, { count: 35, radiusMin: 1, radiusMax: 2, color: '#a9d97e', alpha: 0.25, seedOffset: seed + 5 });
}

function makeGrassTopCanvas(seed = 2) {
  const canvas = newCanvas();
  const ctx = canvas.getContext('2d');
  paintGrassGreen(ctx, seed);
  return canvas;
}

function makeGrassSideCanvas(seed = 3) {
  const canvas = newCanvas();
  const ctx = canvas.getContext('2d');
  // Dirt body for the whole tile...
  paintNoiseBase(ctx, {
    base: [111, 74, 41],
    scaleX: 0.07,
    scaleY: 0.07,
    contrast: 0.28,
    grain: 0.1,
    seed,
  });
  addSpecks(ctx, { count: 60, radiusMin: 1, radiusMax: 3, color: '#4a3018', alpha: 0.35, seedOffset: seed + 1 });

  // ...then a grass cap along the top with a jagged, noise-driven edge.
  const grassCanvas = newCanvas();
  const gctx = grassCanvas.getContext('2d');
  paintGrassGreen(gctx, seed + 9);
  const grassImg = gctx.getImageData(0, 0, TILE_SIZE, TILE_SIZE);
  const baseImg = ctx.getImageData(0, 0, TILE_SIZE, TILE_SIZE);
  const capHeight = TILE_SIZE * 0.34;
  for (let x = 0; x < TILE_SIZE; x++) {
    const edgeNoise = fbm(x * 0.05, 0, seed + 21, 3) * 2 - 1;
    const edgeY = Math.round(capHeight + edgeNoise * TILE_SIZE * 0.07);
    for (let y = 0; y < edgeY; y++) {
      const i = (y * TILE_SIZE + x) * 4;
      // Feather the last couple of rows so the seam isn't a hard cut.
      const feather = edgeY - y <= 3 ? (edgeY - y) / 3 : 1;
      baseImg.data[i] = baseImg.data[i] * (1 - feather) + grassImg.data[i] * feather;
      baseImg.data[i + 1] = baseImg.data[i + 1] * (1 - feather) + grassImg.data[i + 1] * feather;
      baseImg.data[i + 2] = baseImg.data[i + 2] * (1 - feather) + grassImg.data[i + 2] * feather;
    }
  }
  ctx.putImageData(baseImg, 0, 0);
  return canvas;
}

function makeRockCanvas(seed = 4) {
  const canvas = newCanvas();
  const ctx = canvas.getContext('2d');
  paintNoiseBase(ctx, {
    base: [124, 124, 128],
    scaleX: 0.045,
    scaleY: 0.045,
    contrast: 0.3,
    grain: 0.12,
    seed,
    octaves: 5,
  });
  addSpecks(ctx, { count: 130, radiusMin: 1, radiusMax: 2.5, color: '#5c5c60', alpha: 0.3, seedOffset: seed + 1 });
  addSpecks(ctx, { count: 60, radiusMin: 1, radiusMax: 2, color: '#d8d8dc', alpha: 0.2, seedOffset: seed + 2 });
  // A few cracks: short randomly-walked dark line strokes.
  for (let c = 0; c < 4; c++) {
    let x = hash(c * 11.1, seed, 7) * TILE_SIZE;
    let y = hash(c * 5.5, seed, 8) * TILE_SIZE;
    ctx.strokeStyle = 'rgba(50,50,54,0.4)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let s = 0; s < 10; s++) {
      x += (hash(c + s, seed, 9) - 0.5) * 22;
      y += (hash(c + s, seed, 10) - 0.5) * 22;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  return canvas;
}

function makeWoodTopCanvas(seed = 5) {
  const canvas = newCanvas();
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(TILE_SIZE, TILE_SIZE);
  const data = img.data;
  const cx = TILE_SIZE / 2;
  const cy = TILE_SIZE / 2;
  const base = [168, 122, 74];
  for (let y = 0; y < TILE_SIZE; y++) {
    for (let x = 0; x < TILE_SIZE; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const warp = fbm(x * 0.03, y * 0.03, seed, 3) * 6;
      const ring = Math.sin((dist + warp) * 0.35) * 0.5 + 0.5;
      const factor = 0.82 + ring * 0.3;
      const i = (y * TILE_SIZE + x) * 4;
      data[i] = clamp255(base[0] * factor);
      data[i + 1] = clamp255(base[1] * factor);
      data[i + 2] = clamp255(base[2] * factor);
      data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function makeWoodSideCanvas(seed = 6) {
  const canvas = newCanvas();
  const ctx = canvas.getContext('2d');
  paintNoiseBase(ctx, {
    base: [98, 68, 44],
    scaleX: 0.25,
    scaleY: 0.03,
    contrast: 0.26,
    grain: 0.08,
    seed,
    octaves: 4,
  });
  // Sparse darker bark bands.
  ctx.globalAlpha = 0.18;
  ctx.fillStyle = '#4a3220';
  for (let b = 0; b < 7; b++) {
    const x = hash(b * 3.3, seed, 13) * TILE_SIZE;
    const w = 3 + hash(b * 2.1, seed, 14) * 5;
    ctx.fillRect(x, 0, w, TILE_SIZE);
  }
  ctx.globalAlpha = 1;
  return canvas;
}

function makeGlassCanvas(seed = 7) {
  const canvas = newCanvas();
  const ctx = canvas.getContext('2d');
  paintNoiseBase(ctx, {
    base: [205, 232, 232],
    scaleX: 0.02,
    scaleY: 0.02,
    contrast: 0.08,
    grain: 0.03,
    seed,
    octaves: 3,
  });
  const grad = ctx.createLinearGradient(0, 0, TILE_SIZE, TILE_SIZE);
  grad.addColorStop(0, 'rgba(255,255,255,0.35)');
  grad.addColorStop(0.15, 'rgba(255,255,255,0.08)');
  grad.addColorStop(0.3, 'rgba(255,255,255,0)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, TILE_SIZE, TILE_SIZE);
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = 3;
  ctx.strokeRect(2, 2, TILE_SIZE - 4, TILE_SIZE - 4);
  return canvas;
}

function canvasToTexture(canvas) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// Builds the shared material set used by every chunk mesh. Index order must
// match blocks.js MAT constants.
export function createBlockMaterials() {
  const dirtCanvas = makeDirtCanvas();
  const grassTopCanvas = makeGrassTopCanvas();
  const grassSideCanvas = makeGrassSideCanvas();
  const rockCanvas = makeRockCanvas();
  const woodTopCanvas = makeWoodTopCanvas();
  const woodSideCanvas = makeWoodSideCanvas();
  const glassCanvas = makeGlassCanvas();

  const dirtTex = canvasToTexture(dirtCanvas);
  const grassTopTex = canvasToTexture(grassTopCanvas);
  const grassSideTex = canvasToTexture(grassSideCanvas);
  const rockTex = canvasToTexture(rockCanvas);
  const woodTopTex = canvasToTexture(woodTopCanvas);
  const woodSideTex = canvasToTexture(woodSideCanvas);
  const glassTex = canvasToTexture(glassCanvas);

  const mk = (map, opts = {}) =>
    new THREE.MeshStandardMaterial({ map, roughness: 0.95, metalness: 0.0, ...opts });

  const opaqueMaterials = [
    mk(dirtTex), // MAT.DIRT
    mk(grassTopTex), // MAT.GRASS_TOP
    mk(grassSideTex), // MAT.GRASS_SIDE
    mk(rockTex, { roughness: 1.0 }), // MAT.ROCK
    mk(woodTopTex, { roughness: 0.85 }), // MAT.WOOD_TOP
    mk(woodSideTex, { roughness: 0.9 }), // MAT.WOOD_SIDE
  ];

  const glassMaterial = new THREE.MeshPhysicalMaterial({
    map: glassTex,
    roughness: 0.05,
    metalness: 0,
    transparent: true,
    opacity: 0.45,
    transmission: 0.4,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  const iconCanvases = {
    grass: grassTopCanvas,
    dirt: dirtCanvas,
    rock: rockCanvas,
    wood: woodSideCanvas,
    glass: glassCanvas,
  };

  return { opaqueMaterials, glassMaterial, iconCanvases };
}
