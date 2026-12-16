import * as THREE from 'three';
import type { ClippingZone, TrackConfig, TrackSample } from './types';

export interface TrackProjection {
  segIdx: number;
  s: number;
  lateral: number; // + right of centerline, - left
  closestX: number;
  closestZ: number;
  tx: number;
  tz: number;
  rx: number;
  rz: number;
  curvature: number;
}

export class TrackSpline {
  readonly config: TrackConfig;
  readonly samples: TrackSample[] = [];
  readonly totalLength: number;
  readonly clippingZones: ClippingZone[] = [];
  readonly minimapPath: string;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  readonly centerX: number;
  readonly centerZ: number;
  private readonly mapScale: number;
  private readonly mapOffsetX: number;
  private readonly mapOffsetY: number;

  constructor(config: TrackConfig, sampleCount = 380) {
    this.config = config;
    const pts = config.controlPoints.map(([x, z]) => new THREE.Vector3(x, 0, z));
    const curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal', 0.48);
    const spaced = curve.getSpacedPoints(sampleCount);

    let accumS = 0;
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;

    for (let i = 0; i < sampleCount; i++) {
      const p = spaced[i];
      if (i > 0) {
        accumS += Math.hypot(p.x - spaced[i - 1].x, p.z - spaced[i - 1].z);
      }
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
      minZ = Math.min(minZ, p.z);
      maxZ = Math.max(maxZ, p.z);
      this.samples.push({
        x: p.x,
        z: p.z,
        tx: 0,
        tz: -1,
        rx: 1,
        rz: 0,
        s: accumS,
        curvature: 0,
      });
    }

    const last = spaced[sampleCount - 1];
    const first = spaced[0];
    this.totalLength = accumS + Math.hypot(first.x - last.x, first.z - last.z);
    this.minX = minX;
    this.maxX = maxX;
    this.minZ = minZ;
    this.maxZ = maxZ;
    this.centerX = (minX + maxX) * 0.5;
    this.centerZ = (minZ + maxZ) * 0.5;

    // Tangents and right vectors
    for (let i = 0; i < sampleCount; i++) {
      const prev = this.samples[(i - 1 + sampleCount) % sampleCount];
      const next = this.samples[(i + 1) % sampleCount];
      const dx = next.x - prev.x;
      const dz = next.z - prev.z;
      const len = Math.hypot(dx, dz) || 1;
      const tx = dx / len;
      const tz = dz / len;
      // right = tangent × up(0,1,0) = (-tz, 0, tx)
      this.samples[i].tx = tx;
      this.samples[i].tz = tz;
      this.samples[i].rx = -tz;
      this.samples[i].rz = tx;
    }

    // Signed curvature (+ = turning right, - = turning left) smoothed over a small window
    const segLen = this.totalLength / sampleCount;
    const win = 5;
    for (let i = 0; i < sampleCount; i++) {
      const a = this.samples[(i - win + sampleCount) % sampleCount];
      const b = this.samples[(i + win) % sampleCount];
      // dot(deltaT, right)
      const dtx = b.tx - a.tx;
      const dtz = b.tz - a.tz;
      const rightProj = dtx * this.samples[i].rx + dtz * this.samples[i].rz;
      this.samples[i].curvature = rightProj / (segLen * win * 2);
    }

    // Auto-detect outer drift clipping zones on strongest distinct corners
    this.clippingZones = this.detectClippingZones();

    // Normalized SVG minimap transform (10..90 inside 100×100 viewBox)
    const spanX = Math.max(maxX - minX, 1);
    const spanZ = Math.max(maxZ - minZ, 1);
    const maxSpan = Math.max(spanX, spanZ);
    this.mapScale = 76 / maxSpan;
    this.mapOffsetX = 50 - this.centerX * this.mapScale;
    this.mapOffsetY = 50 - this.centerZ * this.mapScale;

    const pathParts: string[] = [];
    for (let i = 0; i < sampleCount; i += 2) {
      const { x, y } = this.toMinimap(this.samples[i].x, this.samples[i].z);
      pathParts.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`);
    }
    pathParts.push('Z');
    this.minimapPath = pathParts.join(' ');
  }

  private detectClippingZones(): ClippingZone[] {
    const n = this.samples.length;
    const zones: ClippingZone[] = [];
    const threshold = 0.0112;
    let i = 20; // keep clear of start/finish straight
    const endLimit = n - 20;
    let id = 1;

    while (i < endLimit) {
      const c = this.samples[i].curvature;
      if (Math.abs(c) > threshold) {
        const sign = c > 0 ? 1 : -1;
        const runStart = i;
        let peakIdx = i;
        let peakVal = Math.abs(c);
        while (i < endLimit && i - runStart < 28 && this.samples[i].curvature * sign > threshold * 0.68) {
          if (Math.abs(this.samples[i].curvature) > peakVal) {
            peakVal = Math.abs(this.samples[i].curvature);
            peakIdx = i;
          }
          i++;
        }
        const startIdx = Math.max(16, peakIdx - 7);
        const endIdx = Math.min(n - 14, peakIdx + 8);
        // Outer edge is opposite to turn direction
        const side: 1 | -1 = sign > 0 ? -1 : 1;
        if (zones.length === 0 || startIdx - zones[zones.length - 1].endIdx > 16) {
          zones.push({
            id: id++,
            startIdx,
            endIdx,
            side,
            midS: this.samples[peakIdx].s,
          });
        }
      } else {
        i++;
      }
    }
    return zones.slice(0, 6);
  }

  toMinimap(wx: number, wz: number): { x: number; y: number } {
    return {
      x: wx * this.mapScale + this.mapOffsetX,
      y: wz * this.mapScale + this.mapOffsetY,
    };
  }

  sampleAtS(s: number): TrackSample {
    const n = this.samples.length;
    const wrapped = ((s % this.totalLength) + this.totalLength) % this.totalLength;
    const f = (wrapped / this.totalLength) * n;
    const i0 = Math.floor(f) % n;
    const i1 = (i0 + 1) % n;
    const t = f - Math.floor(f);
    const a = this.samples[i0];
    const b = this.samples[i1];
    const tx = a.tx + (b.tx - a.tx) * t;
    const tz = a.tz + (b.tz - a.tz) * t;
    const len = Math.hypot(tx, tz) || 1;
    const utx = tx / len;
    const utz = tz / len;
    return {
      x: a.x + (b.x - a.x) * t,
      z: a.z + (b.z - a.z) * t,
      tx: utx,
      tz: utz,
      rx: -utz,
      rz: utx,
      s: wrapped,
      curvature: a.curvature + (b.curvature - a.curvature) * t,
    };
  }

  headingFromTangent(tx: number, tz: number): number {
    // Matches car mesh facing -Z with rotation.y = heading => forward = (-sin(h), -cos(h))
    return Math.atan2(-tx, -tz);
  }

  project(x: number, z: number, hintIdx = -1): TrackProjection {
    const n = this.samples.length;
    let bestIdx = 0;
    let bestDistSq = Infinity;

    if (hintIdx >= 0) {
      const window = 18;
      for (let offset = -window; offset <= window; offset++) {
        const idx = (hintIdx + offset + n) % n;
        const s = this.samples[idx];
        const dx = x - s.x;
        const dz = z - s.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < bestDistSq) {
          bestDistSq = d2;
          bestIdx = idx;
        }
      }
    }

    // Global fallback if far away or no hint
    if (bestDistSq > 900) {
      bestDistSq = Infinity;
      for (let i = 0; i < n; i++) {
        const s = this.samples[i];
        const dx = x - s.x;
        const dz = z - s.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < bestDistSq) {
          bestDistSq = d2;
          bestIdx = i;
        }
      }
    }

    const base = this.samples[bestIdx];
    const dx = x - base.x;
    const dz = z - base.z;
    const along = dx * base.tx + dz * base.tz;
    const lateral = dx * base.rx + dz * base.rz;
    const wrappedS = ((base.s + along) % this.totalLength + this.totalLength) % this.totalLength;

    return {
      segIdx: bestIdx,
      s: wrappedS,
      lateral,
      closestX: base.x + base.tx * along,
      closestZ: base.z + base.tz * along,
      tx: base.tx,
      tz: base.tz,
      rx: base.rx,
      rz: base.rz,
      curvature: base.curvature,
    };
  }

  minDistanceToCenterline(x: number, z: number, stride = 2): number {
    let best = Infinity;
    const n = this.samples.length;
    for (let i = 0; i < n; i += stride) {
      const s = this.samples[i];
      const dx = x - s.x;
      const dz = z - s.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < best) best = d2;
    }
    return Math.sqrt(best);
  }
}
