import * as THREE from 'three';
import type { TrackTheme } from './types';

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  return [canvas, ctx];
}

function fallbackTexture(srgb = true): THREE.Texture {
  const data = new Uint8Array([128, 128, 128, 255]);
  const tex = new THREE.DataTexture(data, 1, 1);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function fallbackNormalTexture(): THREE.Texture {
  const data = new Uint8Array([128, 128, 255, 255]);
  const tex = new THREE.DataTexture(data, 1, 1);
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export interface AsphaltTextureSet {
  map: THREE.Texture;
  roughnessMap: THREE.Texture;
  bumpMap: THREE.Texture;
  normalMap: THREE.Texture;
}

export function createAsphaltTextures(
  baseHex: string,
  lineHex: string,
  maxAnisotropy: number,
  options: { wet?: boolean; doubleCenter?: boolean } = {},
): AsphaltTextureSet {
  const wet = Boolean(options.wet);
  const doubleCenter = Boolean(options.doubleCenter);
  const size = 1024;
  const S = size / 512;
  const albedoPair = makeCanvas(size, size);
  const roughPair = makeCanvas(size, size);
  const bumpPair = makeCanvas(size, size);
  const normPair = makeCanvas(size, size);
  if (!albedoPair || !roughPair || !bumpPair || !normPair) {
    return {
      map: fallbackTexture(true),
      roughnessMap: fallbackTexture(false),
      bumpMap: fallbackTexture(false),
      normalMap: fallbackNormalTexture(),
    };
  }
  const [aCanvas, aCtx] = albedoPair;
  const [rCanvas, rCtx] = roughPair;
  const [bCanvas, bCtx] = bumpPair;
  const [nCanvas, nCtx] = normPair;

  aCtx.fillStyle = baseHex;
  aCtx.fillRect(0, 0, size, size);

  // Base roughness: wet night tarmac contrasts damp aggregate (158..204) with mirror puddles (10..26)
  const baseRough = wet ? 172 : 226;
  rCtx.fillStyle = `rgb(${baseRough},${baseRough},${baseRough})`;
  rCtx.fillRect(0, 0, size, size);

  bCtx.fillStyle = 'rgb(128,128,128)';
  bCtx.fillRect(0, 0, size, size);

  // Darkened rubberized tire grooves (slightly glossier roughness)
  const groove = aCtx.createLinearGradient(0, 0, size, 0);
  groove.addColorStop(0, 'rgba(0,0,0,0)');
  groove.addColorStop(0.21, 'rgba(0,0,0,0)');
  groove.addColorStop(0.31, wet ? 'rgba(0,0,0,0.34)' : 'rgba(0,0,0,0.20)');
  groove.addColorStop(0.41, 'rgba(0,0,0,0)');
  groove.addColorStop(0.59, 'rgba(0,0,0,0)');
  groove.addColorStop(0.69, wet ? 'rgba(0,0,0,0.34)' : 'rgba(0,0,0,0.20)');
  groove.addColorStop(0.79, 'rgba(0,0,0,0)');
  groove.addColorStop(1, 'rgba(0,0,0,0)');
  aCtx.fillStyle = groove;
  aCtx.fillRect(0, 0, size, size);

  const rGroove = rCtx.createLinearGradient(0, 0, size, 0);
  const gVal = wet ? 'rgba(28,28,28,0.68)' : 'rgba(138,138,138,0.42)';
  rGroove.addColorStop(0, 'rgba(0,0,0,0)');
  rGroove.addColorStop(0.23, 'rgba(0,0,0,0)');
  rGroove.addColorStop(0.31, gVal);
  rGroove.addColorStop(0.39, 'rgba(0,0,0,0)');
  rGroove.addColorStop(0.61, 'rgba(0,0,0,0)');
  rGroove.addColorStop(0.69, gVal);
  rGroove.addColorStop(0.77, 'rgba(0,0,0,0)');
  rGroove.addColorStop(1, 'rgba(0,0,0,0)');
  rCtx.fillStyle = rGroove;
  rCtx.fillRect(0, 0, size, size);

  // Organic damp/wet mirror puddles across the tarmac (seamlessly wrapped vertically)
  const rand = seededRand(wet ? 8821 : 4217);
  const patchCount = wet ? 38 : 16;
  for (let i = 0; i < patchCount; i++) {
    const px = (36 + rand() * 440) * S;
    const py = rand() * size;
    const rx = (wet ? 24 + rand() * 84 : 20 + rand() * 58) * S;
    const ry = (wet ? 48 + rand() * 150 : 38 + rand() * 98) * S;
    const drawPatch = (oy: number) => {
      rCtx.save();
      rCtx.translate(px, py + oy);
      rCtx.scale(1, ry / rx);
      const pg = rCtx.createRadialGradient(0, 0, rx * 0.14, 0, 0, rx);
      if (wet) {
        pg.addColorStop(0, 'rgba(12,12,12,0.95)');
        pg.addColorStop(0.48, 'rgba(20,20,20,0.82)');
        pg.addColorStop(0.76, 'rgba(64,64,64,0.42)');
        pg.addColorStop(1, 'rgba(64,64,64,0)');
      } else {
        pg.addColorStop(0, 'rgba(162,162,162,0.22)');
        pg.addColorStop(1, 'rgba(162,162,162,0)');
      }
      rCtx.fillStyle = pg;
      rCtx.beginPath();
      rCtx.arc(0, 0, rx, 0, Math.PI * 2);
      rCtx.fill();
      rCtx.restore();

      if (wet) {
        aCtx.save();
        aCtx.translate(px, py + oy);
        aCtx.scale(1, ry / rx);
        const ag = aCtx.createRadialGradient(0, 0, rx * 0.12, 0, 0, rx);
        ag.addColorStop(0, 'rgba(5,7,13,0.42)');
        ag.addColorStop(0.65, 'rgba(6,8,14,0.18)');
        ag.addColorStop(1, 'rgba(6,8,14,0)');
        aCtx.fillStyle = ag;
        aCtx.beginPath();
        aCtx.arc(0, 0, rx, 0, Math.PI * 2);
        aCtx.fill();
        aCtx.restore();
      }
    };
    drawPatch(0);
    if (py - ry < 0) drawPatch(size);
    if (py + ry > size) drawPatch(-size);
  }

  // Subtle weathered tar seam cracks (wrapped seamlessly, carved before pixel aggregate)
  aCtx.strokeStyle = 'rgba(6,7,10,0.42)';
  aCtx.lineWidth = 2.0;
  bCtx.strokeStyle = 'rgb(44,44,44)';
  bCtx.lineWidth = 2.6;
  for (let i = 0; i < 8; i++) {
    const sx = (58 + rand() * 396) * S;
    const sy = rand() * size;
    const len = (32 + rand() * 96) * S;
    const dx = (rand() - 0.5) * 34 * S;
    const mx = sx + dx * 0.5 + (rand() - 0.5) * 18 * S;
    const my = sy + len * 0.5;
    for (const oy of [0, -size, size]) {
      aCtx.beginPath();
      aCtx.moveTo(sx, sy + oy);
      aCtx.quadraticCurveTo(mx, my + oy, sx + dx, sy + len + oy);
      aCtx.stroke();
      bCtx.beginPath();
      bCtx.moveTo(sx, sy + oy);
      bCtx.quadraticCurveTo(mx, my + oy, sx + dx, sy + len + oy);
      bCtx.stroke();
    }
  }

  // Fast pixel-buffer multi-scale mineral aggregate grain + heightfield for Sobel normal map
  const aImg = aCtx.getImageData(0, 0, size, size);
  const rImg = rCtx.getImageData(0, 0, size, size);
  const bImg = bCtx.getImageData(0, 0, size, size);
  const aData = aImg.data;
  const rData = rImg.data;
  const bData = bImg.data;
  const totalPx = size * size;
  const hBuf = new Float32Array(totalPx);

  let seed = (wet ? 0x51a7c3 : 0x2f9b11) >>> 0;
  const mask = size - 1;
  for (let p = 0; p < totalPx; p++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const n1 = ((seed >>> 20) & 255) / 255; // 0..1 fine grit
    const n2 = ((seed >>> 12) & 255) / 255; // 0..1 sparkle
    const i4 = p * 4;
    const baseH = bData[i4] / 255;
    const rVal = rData[i4];

    // Coarse pebble speckle on ~16% of pixels
    const pebble = n2 > 0.84 ? (n2 - 0.84) * 2.2 : n2 < 0.14 ? -(0.14 - n2) * 1.9 : 0;
    let delta = (n1 - 0.5) * 26 + pebble * 22;

    // Wet puddles flatten micro-height and deepen subtle specular contrast
    let puddleFlat = 0;
    if (wet && rVal < 92) {
      puddleFlat = Math.min(1, (92 - rVal) / 72);
      puddleFlat = puddleFlat * puddleFlat;
      delta *= 1 - puddleFlat * 0.55;
    }

    aData[i4] = Math.max(0, Math.min(255, aData[i4] + delta));
    aData[i4 + 1] = Math.max(0, Math.min(255, aData[i4 + 1] + delta));
    aData[i4 + 2] = Math.max(0, Math.min(255, aData[i4 + 2] + delta * (wet ? 1.08 : 0.98)));

    // Slight roughness micro-variation on non-puddle asphalt
    const rJitter = (n1 - 0.5) * (wet ? 32 : 24) * (1 - puddleFlat * 0.9);
    const nr = Math.max(8, Math.min(250, rVal + rJitter));
    rData[i4] = rData[i4 + 1] = rData[i4 + 2] = nr;

    const rawH = Math.max(0, Math.min(1, baseH + (n1 - 0.5) * 0.34 + pebble * 0.28));
    const flatH = rawH * (1 - puddleFlat * 0.93) + 0.5 * (puddleFlat * 0.93);
    hBuf[p] = flatH;
    const bv = (flatH * 255) | 0;
    bData[i4] = bData[i4 + 1] = bData[i4 + 2] = bv;
  }
  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);

  // Tangent-space Sobel normal map (clamped X, seamlessly wrapped Y)
  const nImg = nCtx.createImageData(size, size);
  const nData = nImg.data;
  const nStrength = wet ? 2.15 : 2.65;
  for (let y = 0; y < size; y++) {
    const ym = ((y - 1) & mask) * size;
    const y0 = y * size;
    const yp = ((y + 1) & mask) * size;
    for (let x = 0; x < size; x++) {
      const xm = x > 0 ? x - 1 : 0;
      const xp = x < mask ? x + 1 : mask;
      const tl = hBuf[ym + xm];
      const tc = hBuf[ym + x];
      const tr = hBuf[ym + xp];
      const ml = hBuf[y0 + xm];
      const mr = hBuf[y0 + xp];
      const bl = hBuf[yp + xm];
      const bc = hBuf[yp + x];
      const br = hBuf[yp + xp];

      const dx = (tr + 2 * mr + br - (tl + 2 * ml + bl)) * nStrength;
      const dy = (bl + 2 * bc + br - (tl + 2 * tc + tr)) * nStrength;
      const nx = -dx;
      const ny = dy;
      const nz = 1.0;
      const invLen = 127.5 / Math.hypot(nx, ny, nz);
      const i4 = (y0 + x) * 4;
      nData[i4] = (nx * invLen + 127.5) | 0;
      nData[i4 + 1] = (ny * invLen + 127.5) | 0;
      nData[i4 + 2] = (nz * invLen + 127.5) | 0;
      nData[i4 + 3] = 255;
    }
  }
  nCtx.putImageData(nImg, 0, 0);

  // Weathered edge AO
  const edgeW = 44 * S;
  const edgeL = aCtx.createLinearGradient(0, 0, edgeW, 0);
  edgeL.addColorStop(0, 'rgba(0,0,0,0.36)');
  edgeL.addColorStop(1, 'rgba(0,0,0,0)');
  aCtx.fillStyle = edgeL;
  aCtx.fillRect(0, 0, edgeW, size);

  const edgeR = aCtx.createLinearGradient(size - edgeW, 0, size, 0);
  edgeR.addColorStop(0, 'rgba(0,0,0,0)');
  edgeR.addColorStop(1, 'rgba(0,0,0,0.36)');
  aCtx.fillStyle = edgeR;
  aCtx.fillRect(size - edgeW, 0, edgeW, size);

  // Crisp shoulder lines
  aCtx.fillStyle = lineHex;
  aCtx.globalAlpha = 0.88;
  aCtx.fillRect(15 * S, 0, 9 * S, size);
  aCtx.fillRect(size - 24 * S, 0, 9 * S, size);
  rCtx.fillStyle = wet ? 'rgb(96,96,96)' : 'rgb(168,168,168)';
  rCtx.fillRect(15 * S, 0, 9 * S, size);
  rCtx.fillRect(size - 24 * S, 0, 9 * S, size);

  if (doubleCenter) {
    aCtx.fillStyle = wet ? '#F0B43A' : '#D99B29';
    aCtx.globalAlpha = 0.72;
    aCtx.fillRect(247 * S, 0, 6 * S, size);
    aCtx.fillRect(259 * S, 0, 6 * S, size);
  } else {
    aCtx.fillStyle = lineHex;
    aCtx.globalAlpha = 0.48;
    aCtx.fillRect(252 * S, 44 * S, 8 * S, 176 * S);
    aCtx.fillRect(252 * S, 300 * S, 8 * S, 176 * S);
  }
  aCtx.globalAlpha = 1;

  const aniso = Math.min(maxAnisotropy, 16);
  const setup = (c: HTMLCanvasElement, srgb: boolean): THREE.CanvasTexture => {
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = aniso;
    tex.needsUpdate = true;
    return tex;
  };

  return {
    map: setup(aCanvas, true),
    roughnessMap: setup(rCanvas, false),
    bumpMap: setup(bCanvas, false),
    normalMap: setup(nCanvas, false),
  };
}

export function createMetallicFlakeBumpTexture(): THREE.Texture {
  const size = 128;
  const pair = makeCanvas(size, size);
  if (!pair) return fallbackTexture(false);
  const [c, ctx] = pair;
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const rand = seededRand(99417);
  for (let i = 0; i < size * size; i++) {
    const r = rand();
    const v = r > 0.82 ? 182 + ((rand() * 72) | 0) : r < 0.14 ? 72 + ((rand() * 44) | 0) : 120 + ((rand() * 18) | 0);
    const i4 = i * 4;
    d[i4] = d[i4 + 1] = d[i4 + 2] = v;
    d[i4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(28, 28);
  tex.needsUpdate = true;
  return tex;
}

export function createTerrainDetailTexture(
  kind: TrackTheme['terrainKind'],
  maxAnisotropy: number,
): { map: THREE.Texture; bumpMap: THREE.Texture } {
  const size = 256;
  const aPair = makeCanvas(size, size);
  const bPair = makeCanvas(size, size);
  if (!aPair || !bPair) return { map: fallbackTexture(true), bumpMap: fallbackTexture(false) };
  const [ac, ax] = aPair;
  const [bc, bx] = bPair;
  const aImg = ax.createImageData(size, size);
  const bImg = bx.createImageData(size, size);
  const ad = aImg.data;
  const bd = bImg.data;
  const rand = seededRand(kind === 'city' ? 3101 : kind === 'canyon' ? 4201 : kind === 'harbor' ? 5301 : 6401);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i4 = (y * size + x) * 4;
      const n = rand() - 0.5;
      const wave =
        Math.sin((x / size) * Math.PI * 6 + Math.cos((y / size) * Math.PI * 4) * 1.4) * 0.5 +
        Math.cos((y / size) * Math.PI * 10 - (x / size) * Math.PI * 4) * 0.35;
      let lum = 228;
      let bh = 128;

      if (kind === 'canyon') {
        const strata = Math.sin((y / size) * Math.PI * 16 + wave * 0.85) * 0.55 +
          Math.sin((y / size) * Math.PI * 38) * 0.2;
        lum = 228 + strata * 20 + n * 24;
        bh = 128 + strata * 58 + n * 48;
      } else if (kind === 'city') {
        const seam = x % 64 < 2 || y % 64 < 2;
        const subSeam = x % 32 === 0 || y % 32 === 0;
        lum = seam ? 156 : subSeam ? 196 : 226 + wave * 10 + n * 18;
        bh = seam ? 52 : subSeam ? 98 : 128 + wave * 18 + n * 26;
      } else if (kind === 'harbor') {
        const seam = x % 48 < 2 || y % 48 < 2;
        lum = seam ? 184 : 232 + wave * 8 + n * 20;
        bh = seam ? 72 : 128 + n * 34;
      } else {
        // mountain organic grass/moss/soil grain
        lum = 226 + wave * 16 + n * 30;
        bh = 128 + wave * 34 + n * 58;
      }

      const cl = Math.max(120, Math.min(255, lum)) | 0;
      const cb = Math.max(0, Math.min(255, bh)) | 0;
      ad[i4] = ad[i4 + 1] = ad[i4 + 2] = cl;
      ad[i4 + 3] = 255;
      bd[i4] = bd[i4 + 1] = bd[i4 + 2] = cb;
      bd[i4 + 3] = 255;
    }
  }
  ax.putImageData(aImg, 0, 0);
  bx.putImageData(bImg, 0, 0);

  const rep = kind === 'city' ? 68 : 54;
  const aniso = Math.min(maxAnisotropy, 8);
  const map = new THREE.CanvasTexture(ac);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(rep, rep);
  map.anisotropy = aniso;

  const bumpMap = new THREE.CanvasTexture(bc);
  bumpMap.colorSpace = THREE.NoColorSpace;
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(rep, rep);
  bumpMap.anisotropy = aniso;

  return { map, bumpMap };
}

export function createSmokePuffTexture(): THREE.Texture {
  const size = 256;
  const pair = makeCanvas(size, size);
  if (!pair) return fallbackTexture(true);
  const [c, ctx] = pair;
  ctx.clearRect(0, 0, size, size);

  // Soft volumetric multi-lobe cloud puff with slight top-lit / bottom-cool shading
  const lobes: Array<[number, number, number, number, string]> = [
    [128, 128, 76, 0.52, '255,255,255'],
    [92, 114, 58, 0.42, '255,255,255'],
    [164, 118, 56, 0.42, '255,255,255'],
    [128, 86, 54, 0.44, '255,255,255'],
    [102, 152, 54, 0.34, '232,238,246'],
    [156, 150, 52, 0.34, '232,238,246'],
    [128, 162, 50, 0.30, '222,228,238'],
    [76, 134, 42, 0.28, '244,247,252'],
    [180, 134, 42, 0.28, '244,247,252'],
    [114, 96, 40, 0.32, '255,255,255'],
    [146, 98, 40, 0.32, '255,255,255'],
  ];

  for (const [lx, ly, lr, alpha, rgb] of lobes) {
    const g = ctx.createRadialGradient(lx, ly, lr * 0.08, lx, ly, lr);
    g.addColorStop(0, `rgba(${rgb},${alpha})`);
    g.addColorStop(0.52, `rgba(${rgb},${alpha * 0.48})`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(lx, ly, lr, 0, Math.PI * 2);
    ctx.fill();
  }

  // Smooth radial feather mask guaranteeing zero hard quad edges
  ctx.globalCompositeOperation = 'destination-in';
  const maskG = ctx.createRadialGradient(128, 128, 36, 128, 128, 124);
  maskG.addColorStop(0, 'rgba(255,255,255,1)');
  maskG.addColorStop(0.68, 'rgba(255,255,255,0.72)');
  maskG.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = maskG;
  ctx.fillRect(0, 0, size, size);
  ctx.globalCompositeOperation = 'source-over';

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createHorizonSkylineTexture(): THREE.Texture {
  const w = 1024;
  const h = 128;
  const pair = makeCanvas(w, h);
  if (!pair) return fallbackTexture(true);
  const [c, ctx] = pair;
  ctx.clearRect(0, 0, w, h);

  const rand = seededRand(7741);
  // Subtle lower haze band
  const haze = ctx.createLinearGradient(0, h, 0, h * 0.25);
  haze.addColorStop(0, 'rgba(22, 20, 44, 0.92)');
  haze.addColorStop(0.45, 'rgba(18, 22, 46, 0.55)');
  haze.addColorStop(1, 'rgba(18, 22, 46, 0)');
  ctx.fillStyle = haze;
  ctx.fillRect(0, 0, w, h);

  const winCols = ['#FFE6B3', '#7DD3FC', '#F472B6', '#FCD34D', '#A5B4FC'];
  let x = 0;
  while (x < w) {
    const bw = 10 + ((rand() * 24) | 0);
    const bh = 28 + ((rand() * 82) | 0);
    const y0 = h - bh;
    ctx.fillStyle = rand() > 0.5 ? '#0A0F1E' : '#0E1428';
    ctx.fillRect(x, y0, bw + 1, bh);

    // Occasional distant neon roof cap
    if (rand() > 0.62) {
      ctx.fillStyle = winCols[(rand() * winCols.length) | 0];
      ctx.globalAlpha = 0.75;
      ctx.fillRect(x + 1, y0, Math.max(2, bw - 2), 2);
      ctx.globalAlpha = 1;
    }

    // Tiny micro-windows
    for (let wy = y0 + 6; wy < h - 8; wy += 5) {
      for (let wx = x + 2; wx < x + bw - 3; wx += 4) {
        if (rand() < 0.24) {
          ctx.fillStyle = winCols[(rand() * winCols.length) | 0];
          ctx.globalAlpha = 0.35 + rand() * 0.55;
          ctx.fillRect(wx, wy, 2, 2);
        }
      }
    }
    ctx.globalAlpha = 1;
    x += bw;
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(3, 1);
  tex.needsUpdate = true;
  return tex;
}

export function createCarbonFiberTextures(): { map: THREE.Texture; bumpMap: THREE.Texture } {
  const aPair = makeCanvas(64, 64);
  const bPair = makeCanvas(64, 64);
  if (!aPair || !bPair) return { map: fallbackTexture(true), bumpMap: fallbackTexture(false) };
  const [ac, ax] = aPair;
  const [bc, bx] = bPair;

  const cell = 8;
  for (let y = 0; y < 64; y += cell) {
    for (let x = 0; x < 64; x += cell) {
      const phase = ((x / cell) + (y / cell)) % 4;
      const lit = phase < 2;
      const g = ax.createLinearGradient(x, y, x + cell, y + cell);
      g.addColorStop(0, lit ? '#2A2F38' : '#14171D');
      g.addColorStop(1, lit ? '#1A1E25' : '#0E1014');
      ax.fillStyle = g;
      ax.fillRect(x, y, cell, cell);
      bx.fillStyle = lit ? 'rgb(185,185,185)' : 'rgb(88,88,88)';
      bx.fillRect(x, y, cell, cell);
    }
  }

  const map = new THREE.CanvasTexture(ac);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(8, 8);

  const bumpMap = new THREE.CanvasTexture(bc);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(8, 8);

  return { map, bumpMap };
}

export function createGrilleMeshTexture(): THREE.Texture {
  const pair = makeCanvas(128, 128);
  if (!pair) return fallbackTexture(true);
  const [c, ctx] = pair;
  ctx.fillStyle = '#090B0E';
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = '#262B34';
  ctx.lineWidth = 2.4;
  const step = 12;
  for (let y = -16; y < 144; y += step) {
    for (let x = -16; x < 144; x += step * 1.5) {
      const ox = ((y / step) % 2) * (step * 0.75);
      ctx.beginPath();
      ctx.moveTo(x + ox + 4, y);
      ctx.lineTo(x + ox + step * 0.75, y + step * 0.5);
      ctx.lineTo(x + ox + 4, y + step);
      ctx.lineTo(x + ox - step * 0.3, y + step * 0.5);
      ctx.closePath();
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 2);
  return tex;
}

export function createIntercoolerTexture(): THREE.Texture {
  const pair = makeCanvas(256, 96);
  if (!pair) return fallbackTexture(true);
  const [c, ctx] = pair;
  ctx.fillStyle = '#2B3038';
  ctx.fillRect(0, 0, 256, 96);
  for (let y = 4; y < 92; y += 5) {
    ctx.fillStyle = '#C9D0DA';
    ctx.fillRect(20, y, 216, 2.6);
    ctx.fillStyle = '#6E7682';
    ctx.fillRect(20, y + 2.6, 216, 1.2);
  }
  for (let x = 22; x < 236; x += 6) {
    ctx.fillStyle = 'rgba(20,24,30,0.38)';
    ctx.fillRect(x, 4, 1.5, 88);
  }
  // Brushed aluminum end tanks
  const tankL = ctx.createLinearGradient(0, 0, 22, 0);
  tankL.addColorStop(0, '#8A929E');
  tankL.addColorStop(0.5, '#E2E7EE');
  tankL.addColorStop(1, '#9BA3AF');
  ctx.fillStyle = tankL;
  ctx.fillRect(0, 2, 22, 92);
  ctx.fillRect(234, 2, 22, 92);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createBrakeRotorTexture(): THREE.Texture {
  const pair = makeCanvas(256, 256);
  if (!pair) return fallbackTexture(true);
  const [c, ctx] = pair;
  ctx.clearRect(0, 0, 256, 256);

  // Brushed steel outer disc
  const grad = ctx.createRadialGradient(128, 128, 42, 128, 128, 124);
  grad.addColorStop(0, '#5A606A');
  grad.addColorStop(0.42, '#AEB5BF');
  grad.addColorStop(0.75, '#D2D7DE');
  grad.addColorStop(0.95, '#8A919C');
  grad.addColorStop(1, '#3D424A');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(128, 128, 124, 0, Math.PI * 2);
  ctx.fill();

  // Concentric wear rings
  ctx.strokeStyle = 'rgba(40,45,52,0.22)';
  ctx.lineWidth = 1.5;
  for (let r = 60; r < 120; r += 6) {
    ctx.beginPath();
    ctx.arc(128, 128, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Cross-drilled slots & holes
  ctx.fillStyle = '#252930';
  ctx.strokeStyle = '#2A2F38';
  ctx.lineWidth = 3;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(128 + Math.cos(a) * 66, 128 + Math.sin(a) * 66);
    ctx.lineTo(128 + Math.cos(a + 0.14) * 116, 128 + Math.sin(a + 0.14) * 116);
    ctx.stroke();
    for (let k = 0; k < 3; k++) {
      const ha = a + 0.34 + k * 0.045;
      const hr = 76 + k * 16;
      ctx.beginPath();
      ctx.arc(128 + Math.cos(ha) * hr, 128 + Math.sin(ha) * hr, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Dark anodized center hat
  ctx.fillStyle = '#2A2E36';
  ctx.beginPath();
  ctx.arc(128, 128, 52, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createLicensePlateTexture(text: string, style: 'jp' | 'eu'): THREE.Texture {
  const pair = makeCanvas(256, style === 'jp' ? 128 : 68);
  if (!pair) return fallbackTexture(true);
  const [c, ctx] = pair;
  if (style === 'jp') {
    ctx.fillStyle = '#F2F0E8';
    ctx.fillRect(0, 0, 256, 128);
    ctx.strokeStyle = '#1B2026';
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, 250, 122);
    ctx.fillStyle = '#135D33';
    ctx.font = '700 26px Manrope, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('東京 330', 128, 30);
    ctx.font = '700 58px Oswald, Arial Narrow, sans-serif';
    ctx.fillText(text, 128, 84);
  } else {
    ctx.fillStyle = '#F3F4F6';
    ctx.fillRect(0, 0, 256, 68);
    ctx.fillStyle = '#1544A8';
    ctx.fillRect(0, 0, 34, 68);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 22px Oswald, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('D', 17, 46);
    ctx.strokeStyle = '#181B20';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, 252, 64);
    ctx.fillStyle = '#14171C';
    ctx.font = '700 44px Oswald, Arial Narrow, sans-serif';
    ctx.fillText(text, 144, 36);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function createLightGlowTexture(): THREE.Texture {
  const pair = makeCanvas(128, 128);
  if (!pair) return fallbackTexture(true);
  const [c, ctx] = pair;
  const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  g.addColorStop(0, 'rgba(255,255,255,0.95)');
  g.addColorStop(0.18, 'rgba(255,255,255,0.58)');
  g.addColorStop(0.5, 'rgba(255,255,255,0.16)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createHeadlightBeamTexture(): THREE.Texture {
  const pair = makeCanvas(256, 256);
  if (!pair) return fallbackTexture(true);
  const [c, ctx] = pair;
  ctx.clearRect(0, 0, 256, 256);
  // Bottom (y=256) is car front, top (y=0) is far road ahead
  const g = ctx.createLinearGradient(0, 256, 0, 8);
  g.addColorStop(0, 'rgba(255,252,240,0.82)');
  g.addColorStop(0.28, 'rgba(240,246,255,0.42)');
  g.addColorStop(0.68, 'rgba(220,235,255,0.12)');
  g.addColorStop(1, 'rgba(220,235,255,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(92, 256);
  ctx.lineTo(164, 256);
  ctx.lineTo(252, 0);
  ctx.lineTo(4, 0);
  ctx.closePath();
  ctx.fill();

  // Soft horizontal feather via multiply mask
  ctx.globalCompositeOperation = 'destination-in';
  const hg = ctx.createRadialGradient(128, 220, 24, 128, 128, 148);
  hg.addColorStop(0, 'rgba(255,255,255,1)');
  hg.addColorStop(0.65, 'rgba(255,255,255,0.55)');
  hg.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = hg;
  ctx.fillRect(0, 0, 256, 256);
  ctx.globalCompositeOperation = 'source-over';

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createUnderglowTexture(): THREE.Texture {
  const pair = makeCanvas(128, 256);
  if (!pair) return fallbackTexture(true);
  const [c, ctx] = pair;
  ctx.clearRect(0, 0, 128, 256);
  ctx.save();
  ctx.translate(64, 128);
  ctx.scale(1, 2.0);
  const g = ctx.createRadialGradient(0, 0, 16, 0, 0, 62);
  g.addColorStop(0, 'rgba(255,255,255,0.22)');
  g.addColorStop(0.55, 'rgba(255,255,255,0.92)');
  g.addColorStop(0.78, 'rgba(255,255,255,0.34)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, 62, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createCurbTexture(
  primaryHex: string,
  secondaryHex: string,
  maxAnisotropy: number,
): THREE.Texture {
  const pair = makeCanvas(64, 256);
  if (!pair) return fallbackTexture(true);
  const [canvas, ctx] = pair;
  ctx.fillStyle = primaryHex;
  ctx.fillRect(0, 0, 64, 128);
  ctx.fillStyle = secondaryHex;
  ctx.fillRect(0, 128, 64, 128);

  const grad = ctx.createLinearGradient(0, 0, 64, 0);
  grad.addColorStop(0, 'rgba(0,0,0,0.26)');
  grad.addColorStop(0.25, 'rgba(255,255,255,0.1)');
  grad.addColorStop(0.75, 'rgba(255,255,255,0.04)');
  grad.addColorStop(1, 'rgba(0,0,0,0.3)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 256);

  // Subtle tire rubber scuffs
  ctx.fillStyle = 'rgba(15,17,22,0.22)';
  ctx.fillRect(10, 26, 24, 10);
  ctx.fillRect(18, 164, 26, 12);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.min(maxAnisotropy, 8);
  return tex;
}

export function createCheckeredTexture(maxAnisotropy: number): THREE.Texture {
  const pair = makeCanvas(512, 128);
  if (!pair) return fallbackTexture(true);
  const [canvas, ctx] = pair;
  const cols = 16;
  const rows = 4;
  const cw = 512 / cols;
  const rh = 128 / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#ECEBE6' : '#16181D';
      ctx.fillRect(c * cw, r * rh, cw, rh);
    }
  }
  ctx.fillStyle = 'rgba(0,0,0,0.14)';
  ctx.fillRect(130, 0, 48, 128);
  ctx.fillRect(334, 0, 48, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(maxAnisotropy, 16);
  return tex;
}

export function createGantryBannerTexture(
  trackName: string,
  accentHex: string,
  isNight = false,
): THREE.Texture {
  const pair = makeCanvas(1024, 192);
  if (!pair) return fallbackTexture(true);
  const [canvas, ctx] = pair;
  ctx.fillStyle = isNight ? '#0B0F1A' : '#14171D';
  ctx.fillRect(0, 0, 1024, 192);

  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, 1024, 16);
  ctx.fillRect(0, 176, 1024, 16);

  ctx.fillStyle = isNight ? 'rgba(56,189,248,0.22)' : 'rgba(255,255,255,0.12)';
  for (let i = 0; i < 4; i++) {
    const x = 36 + i * 28;
    ctx.beginPath();
    ctx.moveTo(x, 42);
    ctx.lineTo(x + 16, 42);
    ctx.lineTo(x + 36, 96);
    ctx.lineTo(x + 16, 150);
    ctx.lineTo(x, 150);
    ctx.lineTo(x + 20, 96);
    ctx.closePath();
    ctx.fill();

    const rx = 1024 - 36 - i * 28;
    ctx.beginPath();
    ctx.moveTo(rx, 42);
    ctx.lineTo(rx - 16, 42);
    ctx.lineTo(rx - 36, 96);
    ctx.lineTo(rx - 16, 150);
    ctx.lineTo(rx, 150);
    ctx.lineTo(rx - 20, 96);
    ctx.closePath();
    ctx.fill();
  }

  ctx.fillStyle = '#F5F7FA';
  ctx.font = '700 70px Oswald, Arial Narrow, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('АПЕКС ДРИФТ', 512, 78);

  ctx.fillStyle = isNight ? '#7DD3FC' : '#C7CBD2';
  ctx.font = '600 28px Manrope, sans-serif';
  ctx.fillText(trackName.toUpperCase(), 512, 134);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export function createChevronTexture(pointRight: boolean): THREE.Texture {
  const pair = makeCanvas(256, 128);
  if (!pair) return fallbackTexture(true);
  const [canvas, ctx] = pair;
  ctx.fillStyle = '#15181E';
  ctx.fillRect(0, 0, 256, 128);

  ctx.fillStyle = '#F5B82E';
  const dir = pointRight ? 1 : -1;
  const cx = 128;
  ctx.beginPath();
  ctx.moveTo(cx - 56 * dir, 16);
  ctx.lineTo(cx + 8 * dir, 16);
  ctx.lineTo(cx + 68 * dir, 64);
  ctx.lineTo(cx + 8 * dir, 112);
  ctx.lineTo(cx - 56 * dir, 112);
  ctx.lineTo(cx + 4 * dir, 64);
  ctx.closePath();
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function createClippingZoneTexture(maxAnisotropy: number): THREE.Texture {
  const pair = makeCanvas(128, 256);
  if (!pair) return fallbackTexture(true);
  const [canvas, ctx] = pair;
  ctx.fillStyle = 'rgba(245, 174, 34, 0.24)';
  ctx.fillRect(0, 0, 128, 256);

  ctx.fillStyle = 'rgba(255, 200, 66, 0.68)';
  for (let y = -128; y < 384; y += 48) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(128, y + 64);
    ctx.lineTo(128, y + 86);
    ctx.lineTo(0, y + 22);
    ctx.closePath();
    ctx.fill();
  }

  ctx.fillStyle = 'rgba(255, 224, 120, 0.94)';
  ctx.fillRect(0, 0, 10, 256);
  ctx.fillRect(118, 0, 10, 256);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.min(maxAnisotropy, 8);
  return tex;
}

export function createContactShadowTexture(): THREE.Texture {
  const pair = makeCanvas(128, 256);
  if (!pair) return fallbackTexture(false);
  const [canvas, ctx] = pair;
  ctx.clearRect(0, 0, 128, 256);
  ctx.save();
  ctx.translate(64, 128);
  ctx.scale(1, 1.95);
  const grad = ctx.createRadialGradient(0, 0, 10, 0, 0, 60);
  grad.addColorStop(0, 'rgba(3, 4, 7, 0.92)');
  grad.addColorStop(0.42, 'rgba(4, 5, 8, 0.72)');
  grad.addColorStop(0.72, 'rgba(4, 5, 8, 0.28)');
  grad.addColorStop(1, 'rgba(4, 5, 8, 0.0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, 60, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

export function createContainerTexture(): THREE.Texture {
  const pair = makeCanvas(256, 128);
  if (!pair) return fallbackTexture(true);
  const [canvas, ctx] = pair;
  ctx.fillStyle = '#D8D8D8';
  ctx.fillRect(0, 0, 256, 128);
  for (let x = 8; x < 248; x += 12) {
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.fillRect(x, 12, 4, 104);
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fillRect(x + 4, 12, 3, 104);
  }
  ctx.strokeStyle = 'rgba(0,0,0,0.32)';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, 250, 122);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSkyscraperFacadeTexture(seed: number): { map: THREE.Texture; emissiveMap: THREE.Texture } {
  const aPair = makeCanvas(256, 512);
  const ePair = makeCanvas(256, 512);
  if (!aPair || !ePair) return { map: fallbackTexture(true), emissiveMap: fallbackTexture(true) };
  const [ac, ax] = aPair;
  const [ec, ex] = ePair;
  const rand = seededRand(seed);

  ax.fillStyle = '#121826';
  ax.fillRect(0, 0, 256, 512);
  ex.fillStyle = '#000000';
  ex.fillRect(0, 0, 256, 512);

  const cols = seed % 2 === 0 ? 8 : 6;
  const rows = 26;
  const cw = 256 / cols;
  const rh = 512 / rows;
  const palette = ['#FFE7B8', '#FFF3D6', '#A5D8FF', '#38BDF8', '#FFD199', '#F472B6', '#C4B5FD'];

  // Subtle vertical curtain-wall glass reflection sheen
  const sheen = ax.createLinearGradient(0, 0, 256, 512);
  sheen.addColorStop(0, '#101728');
  sheen.addColorStop(0.45, '#1A2642');
  sheen.addColorStop(1, '#0C1220');
  ax.fillStyle = sheen;
  ax.fillRect(0, 0, 256, 512);

  for (let r = 1; r < rows - 1; r++) {
    const floorLitProb = 0.24 + rand() * 0.54;
    const isBand = r % 9 === 0;
    for (let c = 0; c < cols; c++) {
      const wx = c * cw + 4;
      const wy = r * rh + 4;
      const ww = cw - 8;
      const wh = rh - 8;
      ax.fillStyle = '#192338';
      ax.fillRect(wx, wy, ww, wh);
      if (isBand || rand() < floorLitProb) {
        const col = rand() < 0.8 ? palette[Math.floor(rand() * 5)] : palette[5 + Math.floor(rand() * 2)];
        const alpha = isBand ? 0.62 : 0.45 + rand() * 0.52;
        ax.fillStyle = col;
        ax.globalAlpha = alpha;
        ax.fillRect(wx, wy, ww, wh);
        ex.fillStyle = col;
        ex.globalAlpha = alpha;
        ex.fillRect(wx, wy, ww, wh);
      }
    }
  }
  ax.globalAlpha = 1;
  ex.globalAlpha = 1;

  // Glowing neon crown accent strip at top of facade
  const crownCol = seed % 2 === 0 ? '#38BDF8' : '#F43F5E';
  ax.fillStyle = crownCol;
  ax.fillRect(0, 2, 256, 7);
  ex.fillStyle = crownCol;
  ex.fillRect(0, 2, 256, 7);

  // Vertical glass mullions
  ax.fillStyle = '#090D16';
  for (let c = 0; c <= cols; c++) {
    ax.fillRect(c * cw - 1.5, 0, 3, 512);
  }

  const map = new THREE.CanvasTexture(ac);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;

  const emissiveMap = new THREE.CanvasTexture(ec);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.wrapS = emissiveMap.wrapT = THREE.RepeatWrapping;

  return { map, emissiveMap };
}

const BILLBOARD_COPY = [
  { main: 'ТОКИО GT', sub: 'SHUTO EXPRESS', bg: '#0E152B', accent: '#38BDF8', text: '#F0F9FF' },
  { main: 'ТУРБО', sub: 'APEX RACING', bg: '#260D16', accent: '#F43F5E', text: '#FFF1F2' },
  { main: 'ДРИФТ КЛУБ', sub: 'WANGAN 24H', bg: '#23170A', accent: '#F59E0B', text: '#FEF3C7' },
  { main: 'НИТРО SPEC', sub: 'TOKYO MOTORSPORT', bg: '#1B102E', accent: '#A855F7', text: '#FAF5FF' },
];

export function createNeonBillboardTexture(variant: number): THREE.Texture {
  const pair = makeCanvas(512, 160);
  if (!pair) return fallbackTexture(true);
  const [c, ctx] = pair;
  const spec = BILLBOARD_COPY[variant % BILLBOARD_COPY.length];
  ctx.fillStyle = spec.bg;
  ctx.fillRect(0, 0, 512, 160);
  ctx.strokeStyle = spec.accent;
  ctx.lineWidth = 8;
  ctx.strokeRect(6, 6, 500, 148);
  ctx.fillStyle = spec.accent;
  ctx.fillRect(20, 22, 10, 116);
  ctx.fillRect(482, 22, 10, 116);
  ctx.fillStyle = spec.text;
  ctx.font = '700 66px Oswald, Arial Narrow, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(spec.main, 256, 66);
  ctx.fillStyle = spec.accent;
  ctx.font = '600 24px Manrope, sans-serif';
  ctx.fillText(spec.sub, 256, 120);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function createSkyMaterial(
  zenithHex: string,
  horizonHex: string,
  sunHex: string,
  sunDir: THREE.Vector3,
  isNight = false,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uZenith: { value: new THREE.Color(zenithHex) },
      uHorizon: { value: new THREE.Color(horizonHex) },
      uSunColor: { value: new THREE.Color(sunHex) },
      uSunDir: { value: sunDir.clone().normalize() },
      uNight: { value: isNight ? 1.0 : 0.0 },
      uTime: { value: 0.0 },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uZenith;
      uniform vec3 uHorizon;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;
      uniform float uNight;
      uniform float uTime;
      varying vec3 vWorldDir;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
        for (int i = 0; i < 4; i++) {
          v += a * vnoise(p);
          p = rot * p * 2.05 + vec2(17.1, 31.7);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 d = normalize(vWorldDir);
        float h = clamp(d.y * 1.48, 0.0, 1.0);
        vec3 col = mix(uHorizon, uZenith, pow(h, 0.54));

        float sunAmt = max(dot(d, uSunDir), 0.0);

        // Two-layer slowly drifting atmospheric clouds
        if (d.y > 0.025) {
          vec2 uv = d.xz / (d.y + 0.20) * 1.55;
          float n1 = fbm(uv + vec2(2.4 + uTime * 0.008, -1.7 + uTime * 0.0035));
          float n2 = fbm(uv * 2.15 + vec2(-4.1 - uTime * 0.005, 3.2 + uTime * 0.002));
          float fade = smoothstep(0.025, 0.24, d.y) * (1.0 - smoothstep(0.76, 0.98, d.y));
          float cloud = smoothstep(0.47, 0.77, n1 * 0.72 + n2 * 0.28) * fade;
          float edgeLit = smoothstep(0.45, 0.62, n1) * (1.0 - smoothstep(0.62, 0.82, n1)) * fade;
          vec3 dayCloud = mix(uHorizon * 0.95 + vec3(0.05), uSunColor * 0.92, pow(sunAmt, 2.2) * 0.55);
          dayCloud += uSunColor * edgeLit * pow(sunAmt, 4.0) * 0.35;
          vec3 nightCloud = mix(uHorizon * 0.8 + vec3(0.02, 0.04, 0.11), vec3(0.19, 0.08, 0.24), smoothstep(0.32, 0.04, d.y));
          col = mix(col, mix(dayCloud, nightCloud, uNight), cloud * mix(0.52, 0.34, uNight));
        }

        // Crisp subtle stars & dual-tone urban light pollution glow at night
        if (uNight > 0.5 && d.y > 0.06) {
          vec2 suv = floor(d.xz / (d.y + 0.1) * 195.0);
          float st = hash21(suv);
          if (st > 0.9958) {
            float br = (st - 0.9958) / 0.0042;
            float twinkle = 0.72 + 0.28 * sin(uTime * 2.4 + st * 900.0);
            col += vec3(0.78, 0.88, 1.0) * br * twinkle * smoothstep(0.06, 0.34, d.y) * 0.82;
          }
          float cityGlow = pow(1.0 - clamp(d.y * 3.2, 0.0, 1.0), 2.2);
          float az = sin(atan(d.z, d.x) * 3.0 + 0.7) * 0.5 + 0.5;
          vec3 urbanTint = mix(vec3(0.04, 0.14, 0.28), vec3(0.26, 0.06, 0.22), az);
          col += urbanTint * cityGlow * 0.62;
        }

        // Mie horizon scattering halo (kept under day bloom threshold so sky stays crisp)
        col += uSunColor * pow(sunAmt, mix(9.0, 22.0, uNight)) * mix(0.28, 0.16, uNight);
        col = min(col, vec3(mix(0.86, 0.92, uNight)));

        // HDR solar / lunar disc (> 1.0 triggers crisp selective UnrealBloom halo)
        col += uSunColor * smoothstep(0.9962, 0.9988, sunAmt) * mix(1.45, 0.95, uNight);

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

/**
 * Bakes a high-contrast automotive studio + outdoor sky PMREM environment map
 * so metallic clearcoat paint, chrome rims, and glass reflect crisp horizon bands & bright strip highlights.
 */
export function bakeTrackEnvironment(
  renderer: THREE.WebGLRenderer,
  theme: TrackTheme,
): THREE.WebGLRenderTarget {
  const envScene = new THREE.Scene();
  const disposables: Array<{ dispose: () => void }> = [];
  const add = <T extends { dispose: () => void }>(x: T): T => {
    disposables.push(x);
    return x;
  };

  // High-contrast gradient sky sphere (deeper mid-tones so specular softboxes pop sharply)
  const sphereGeo = add(new THREE.SphereGeometry(24, 24, 16));
  const skyMat = add(
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: {
        uTop: { value: new THREE.Color(theme.isNight ? '#0B1633' : theme.skyZenith).multiplyScalar(0.86) },
        uMid: { value: new THREE.Color(theme.isNight ? '#1E3164' : theme.skyHorizon).multiplyScalar(1.18) },
        uBot: { value: new THREE.Color(theme.isNight ? '#06080E' : theme.groundLow).multiplyScalar(0.32) },
      },
      vertexShader: `varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `
        uniform vec3 uTop; uniform vec3 uMid; uniform vec3 uBot; varying vec3 vP;
        void main() {
          float y = vP.y;
          vec3 c = y > 0.0 ? mix(uMid, uTop, pow(y, 0.52)) : mix(uMid * 0.42, uBot, pow(-y, 0.4));
          // Razor-crisp automotive horizon reflection band
          c += uMid * exp(-abs(y - 0.03) * 38.0) * 1.15;
          // Dark ground bounce cut right under horizon for classic zebra curve read
          c *= 1.0 - exp(-abs(y + 0.08) * 24.0) * 0.55;
          gl_FragColor = vec4(c, 1.0);
        }
      `,
    }),
  );
  envScene.add(new THREE.Mesh(sphereGeo, skyMat));

  // Elongated bright softbox reflection strips (sweeping crisp highlights along curved hoods, roofs & fenders)
  const addStrip = (
    color: string,
    intensity: number,
    w: number,
    h: number,
    pos: [number, number, number],
  ) => {
    const geo = add(new THREE.PlaneGeometry(w, h));
    const col = new THREE.Color(color).multiplyScalar(intensity);
    const mat = add(new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide }));
    const m = new THREE.Mesh(geo, mat);
    m.position.set(...pos);
    m.lookAt(0, 0, 0);
    envScene.add(m);
  };

  const sunDir = new THREE.Vector3(...theme.sunDirection).normalize().multiplyScalar(18);
  addStrip(theme.sunColor, theme.isNight ? 4.2 : 6.8, 5.5, 4.0, [sunDir.x, Math.max(4.5, sunDir.y), sunDir.z]);
  // Overhead spine light + twin diagonal roof-edge zebra strips
  addStrip('#FFFFFF', theme.isNight ? 3.8 : 2.9, 24, 1.2, [0, 15, 0]);
  addStrip('#F8FAFC', theme.isNight ? 2.8 : 2.1, 22, 0.95, [-9.5, 11.5, 0]);
  addStrip(theme.isNight ? '#BAE6FD' : '#FFF7ED', theme.isNight ? 2.9 : 2.2, 22, 0.95, [9.5, 11.5, 0]);
  // Crisp flank horizon neon / sky bars
  addStrip(theme.isNight ? '#38BDF8' : '#E0F2FE', theme.isNight ? 4.2 : 2.2, 22, 1.25, [-17, 3.8, 0]);
  addStrip(theme.isNight ? '#F43F5E' : theme.sunColor, theme.isNight ? 4.0 : 2.3, 22, 1.25, [17, 3.6, 0]);
  addStrip(theme.isNight ? '#F59E0B' : '#FFFFFF', theme.isNight ? 2.8 : 1.7, 19, 1.05, [0, 3.2, 17.5]);
  addStrip(theme.isNight ? '#818CF8' : '#FFFFFF', theme.isNight ? 3.0 : 1.8, 19, 1.05, [0, 3.2, -17.5]);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const rt = pmrem.fromScene(envScene, 0.022);
  pmrem.dispose();
  for (const d of disposables) d.dispose();
  return rt;
}
