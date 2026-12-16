import * as THREE from 'three';
import { createSmokePuffTexture } from './textures';
import type { TrackTheme } from './types';

const MAX_SKID_QUADS = 1400;
const MAX_SMOKE = 320;
const MAX_SPARKS = 140;
const MAX_RAIN = 650;
const MAX_AMBIENT = 160;
const TAIL_SEGS = 24;
const TAIL_MAX_AGE = 0.24;

interface SmokeParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  startScale: number;
  endScale: number;
  rot: number;
  rotSpeed: number;
  r: number;
  g: number;
  b: number;
  baseAlpha: number;
}

interface SparkParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
}

interface AmbientParticle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rot: number;
  rotSpeed: number;
  scale: number;
  phase: number;
}

interface SkidTrailAnchor {
  hasPrev: boolean;
  lx: number;
  lz: number;
  rx: number;
  rz: number;
}

interface TailNode {
  x: number;
  y: number;
  z: number;
  r: number;
  g: number;
  b: number;
  age: number;
}

class TailRibbon {
  readonly mesh: THREE.Mesh;
  private readonly geo: THREE.BufferGeometry;
  private readonly mat: THREE.MeshBasicMaterial;
  private readonly positions = new Float32Array(TAIL_SEGS * 2 * 3);
  private readonly colors = new Float32Array(TAIL_SEGS * 2 * 3);
  private readonly nodes: TailNode[] = [];

  constructor() {
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    const indices = new Uint16Array((TAIL_SEGS - 1) * 6);
    for (let i = 0; i < TAIL_SEGS - 1; i++) {
      const v = i * 2;
      const idx = i * 6;
      indices[idx] = v;
      indices[idx + 1] = v + 1;
      indices[idx + 2] = v + 2;
      indices[idx + 3] = v + 1;
      indices[idx + 4] = v + 3;
      indices[idx + 5] = v + 2;
    }
    this.geo.setIndex(new THREE.BufferAttribute(indices, 1));
    this.geo.setDrawRange(0, 0);
    this.mat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 1.0,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
  }

  push(x: number, y: number, z: number, r: number, g: number, b: number): void {
    if (this.nodes.length > 0) {
      const head = this.nodes[0];
      const dSq = (x - head.x) ** 2 + (y - head.y) ** 2 + (z - head.z) ** 2;
      if (dSq > 36) {
        this.nodes.length = 0;
      } else if (dSq < 0.04) {
        head.x = x;
        head.y = y;
        head.z = z;
        head.r = r;
        head.g = g;
        head.b = b;
        head.age = 0;
        return;
      }
    }
    this.nodes.unshift({ x, y, z, r, g, b, age: 0 });
    if (this.nodes.length > TAIL_SEGS) this.nodes.length = TAIL_SEGS;
  }

  clear(): void {
    this.nodes.length = 0;
    this.geo.setDrawRange(0, 0);
  }

  update(dt: number): void {
    if (this.nodes.length === 0) return;
    for (let i = this.nodes.length - 1; i >= 0; i--) {
      this.nodes[i].age += dt;
      if (this.nodes[i].age >= TAIL_MAX_AGE) {
        this.nodes.splice(i, 1);
      }
    }
    const count = this.nodes.length;
    if (count < 2) {
      this.geo.setDrawRange(0, 0);
      return;
    }
    for (let i = 0; i < count; i++) {
      const n = this.nodes[i];
      const lifeFade = Math.max(0, 1 - n.age / TAIL_MAX_AGE);
      const idxFade = 1 - i / (count - 1);
      const fade = lifeFade * lifeFade * idxFade;
      const halfH = 0.085 * (0.25 + 0.75 * fade);
      const pBase = i * 6;
      this.positions[pBase] = n.x;
      this.positions[pBase + 1] = n.y + halfH;
      this.positions[pBase + 2] = n.z;
      this.positions[pBase + 3] = n.x;
      this.positions[pBase + 4] = n.y - halfH;
      this.positions[pBase + 5] = n.z;

      const cr = n.r * fade;
      const cg = n.g * fade;
      const cb = n.b * fade;
      this.colors[pBase] = cr;
      this.colors[pBase + 1] = cg;
      this.colors[pBase + 2] = cb;
      this.colors[pBase + 3] = cr;
      this.colors[pBase + 4] = cg;
      this.colors[pBase + 5] = cb;
    }
    (this.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    this.geo.setDrawRange(0, (count - 1) * 6);
  }

  dispose(): void {
    this.geo.dispose();
    this.mat.dispose();
  }
}

export interface EffectsThemeOptions {
  isNight?: boolean;
  isWet?: boolean;
  terrainKind?: TrackTheme['terrainKind'];
}

const _mat4 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _euler = new THREE.Euler();
const _color = new THREE.Color();
const _tint = new THREE.Color();

function wrapAround(val: number, center: number, halfSpan: number): number {
  const span = halfSpan * 2;
  let d = val - center;
  if (d > halfSpan) d -= Math.ceil((d - halfSpan) / span) * span;
  else if (d < -halfSpan) d += Math.ceil((-halfSpan - d) / span) * span;
  return center + d;
}

export class DriftEffects {
  readonly group = new THREE.Group();

  private isNight = false;
  private isWet = false;
  private terrainKind: TrackTheme['terrainKind'] = 'mountain';
  private elapsed = 0;

  // 1. Skidmarks ring buffer
  private readonly skidPositions = new Float32Array(MAX_SKID_QUADS * 4 * 3);
  private readonly skidColors = new Float32Array(MAX_SKID_QUADS * 4 * 3);
  private readonly skidGeo: THREE.BufferGeometry;
  private readonly skidMat: THREE.MeshBasicMaterial;
  private skidHead = 0;
  private skidDirty = false;
  private readonly anchors = new Map<string, SkidTrailAnchor>();

  // 2. Soft volumetric instanced billboard smoke pool
  private readonly smokePool: SmokeParticle[] = [];
  private readonly smokeTex: THREE.Texture;
  private readonly smokeGeo: THREE.InstancedBufferGeometry;
  private readonly smokeMat: THREE.ShaderMaterial;
  private readonly smokePosSize = new Float32Array(MAX_SMOKE * 4);
  private readonly smokeColorAlpha = new Float32Array(MAX_SMOKE * 4);
  private readonly smokeRot = new Float32Array(MAX_SMOKE);
  private readonly smokePosSizeAttr: THREE.InstancedBufferAttribute;
  private readonly smokeColorAlphaAttr: THREE.InstancedBufferAttribute;
  private readonly smokeRotAttr: THREE.InstancedBufferAttribute;
  private smokeCursor = 0;
  private smokeColorAsphalt = new THREE.Color('#EAE6DF');
  private smokeColorWet = new THREE.Color('#BBD6EE');
  private smokeColorShoulder = new THREE.Color('#B59A78');

  // 3. HDR velocity-stretched bouncing sparks
  private readonly sparkPool: SparkParticle[] = [];
  private readonly sparkMesh: THREE.InstancedMesh;
  private readonly sparkGeo: THREE.BufferGeometry;
  private readonly sparkMat: THREE.MeshBasicMaterial;
  private sparkCursor = 0;

  // 4. 3D falling rain streaks (wet tracks)
  private readonly rainData: Float32Array;
  private readonly rainPositions = new Float32Array(MAX_RAIN * 2 * 3);
  private readonly rainGeo: THREE.BufferGeometry;
  private readonly rainMat: THREE.LineBasicMaterial;
  private readonly rainMesh: THREE.LineSegments;

  // 5. Ambient floating particles (leaves / sunlit dust / coastal spray motes)
  private readonly ambientPool: AmbientParticle[] = [];
  private readonly ambientGeo: THREE.BufferGeometry;
  private readonly ambientMat: THREE.MeshBasicMaterial;
  private readonly ambientMesh: THREE.InstancedMesh;

  // 6. Glowing taillight light-streak ribbons
  private readonly tailRibbons = new Map<string, TailRibbon>();
  private readonly tailBroken = new Set<string>();

  constructor() {
    // 1. Skidmark ribbon geometry
    this.skidGeo = new THREE.BufferGeometry();
    this.skidGeo.setAttribute('position', new THREE.BufferAttribute(this.skidPositions, 3));
    this.skidGeo.setAttribute('color', new THREE.BufferAttribute(this.skidColors, 3));
    const indices = new Uint16Array(MAX_SKID_QUADS * 6);
    for (let i = 0; i < MAX_SKID_QUADS; i++) {
      const v = i * 4;
      const idx = i * 6;
      indices[idx] = v;
      indices[idx + 1] = v + 1;
      indices[idx + 2] = v + 2;
      indices[idx + 3] = v + 1;
      indices[idx + 4] = v + 3;
      indices[idx + 5] = v + 2;
    }
    this.skidGeo.setIndex(new THREE.BufferAttribute(indices, 1));
    this.skidMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const skidMesh = new THREE.Mesh(this.skidGeo, this.skidMat);
    skidMesh.frustumCulled = false;
    skidMesh.renderOrder = 1;
    this.group.add(skidMesh);

    // 2. Soft volumetric instanced billboard tire smoke (no blocky icosahedrons)
    this.smokeTex = createSmokePuffTexture();
    const baseQuad = new THREE.PlaneGeometry(1, 1);
    this.smokeGeo = new THREE.InstancedBufferGeometry();
    this.smokeGeo.setAttribute('position', baseQuad.attributes.position.clone());
    this.smokeGeo.setAttribute('uv', baseQuad.attributes.uv.clone());
    if (baseQuad.index) this.smokeGeo.setIndex(baseQuad.index.clone());
    baseQuad.dispose();
    this.smokeGeo.instanceCount = MAX_SMOKE;

    this.smokePosSizeAttr = new THREE.InstancedBufferAttribute(this.smokePosSize, 4);
    this.smokeColorAlphaAttr = new THREE.InstancedBufferAttribute(this.smokeColorAlpha, 4);
    this.smokeRotAttr = new THREE.InstancedBufferAttribute(this.smokeRot, 1);
    this.smokePosSizeAttr.setUsage(THREE.DynamicDrawUsage);
    this.smokeColorAlphaAttr.setUsage(THREE.DynamicDrawUsage);
    this.smokeRotAttr.setUsage(THREE.DynamicDrawUsage);
    this.smokeGeo.setAttribute('aPosSize', this.smokePosSizeAttr);
    this.smokeGeo.setAttribute('aColorAlpha', this.smokeColorAlphaAttr);
    this.smokeGeo.setAttribute('aRot', this.smokeRotAttr);

    this.smokeMat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: this.smokeTex },
      },
      vertexShader: `
        attribute vec4 aPosSize;
        attribute vec4 aColorAlpha;
        attribute float aRot;
        varying vec2 vUv;
        varying vec4 vColorAlpha;
        void main() {
          vUv = uv;
          vColorAlpha = aColorAlpha;
          float s = aPosSize.w;
          if (s <= 0.001 || aColorAlpha.a <= 0.002) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            return;
          }
          float c = cos(aRot);
          float sn = sin(aRot);
          vec2 rotated = vec2(position.x * c - position.y * sn, position.x * sn + position.y * c) * s;
          vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
          vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
          vec3 worldPos = aPosSize.xyz + camRight * rotated.x + camUp * rotated.y;
          gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        varying vec2 vUv;
        varying vec4 vColorAlpha;
        void main() {
          vec4 tex = texture2D(uMap, vUv);
          float a = tex.a * vColorAlpha.a;
          if (a < 0.005) discard;
          gl_FragColor = vec4(tex.rgb * vColorAlpha.rgb, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    for (let i = 0; i < MAX_SMOKE; i++) {
      this.smokePool.push({
        active: false,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        life: 1,
        startScale: 0.6,
        endScale: 2.8,
        rot: 0,
        rotSpeed: 0,
        r: 1,
        g: 1,
        b: 1,
        baseAlpha: 0.45,
      });
    }
    const smokeMesh = new THREE.Mesh(this.smokeGeo, this.smokeMat);
    smokeMesh.frustumCulled = false;
    smokeMesh.renderOrder = 4;
    this.group.add(smokeMesh);

    // 3. HDR velocity-stretched bouncing sparks
    this.sparkGeo = new THREE.BoxGeometry(0.055, 0.055, 0.56);
    this.sparkMat = new THREE.MeshBasicMaterial({
      color: '#FFFFFF',
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      transparent: true,
      opacity: 0.96,
      toneMapped: false,
    });
    this.sparkMesh = new THREE.InstancedMesh(this.sparkGeo, this.sparkMat, MAX_SPARKS);
    this.sparkMesh.frustumCulled = false;
    this.sparkMesh.renderOrder = 5;
    _mat4.makeScale(0, 0, 0);
    _color.setRGB(3.2, 2.0, 0.7);
    for (let i = 0; i < MAX_SPARKS; i++) {
      this.sparkPool.push({
        active: false,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        life: 0.3,
      });
      this.sparkMesh.setMatrixAt(i, _mat4);
      this.sparkMesh.setColorAt(i, _color);
    }
    this.sparkMesh.instanceMatrix.needsUpdate = true;
    if (this.sparkMesh.instanceColor) this.sparkMesh.instanceColor.needsUpdate = true;
    this.group.add(this.sparkMesh);

    // 4. 3D falling rain streaks
    this.rainData = new Float32Array(MAX_RAIN * 4); // x, y, z, speedMul
    for (let i = 0; i < MAX_RAIN; i++) {
      this.rainData[i * 4] = (Math.random() - 0.5) * 56;
      this.rainData[i * 4 + 1] = Math.random() * 18;
      this.rainData[i * 4 + 2] = (Math.random() - 0.5) * 56;
      this.rainData[i * 4 + 3] = 0.8 + Math.random() * 0.45;
    }
    this.rainGeo = new THREE.BufferGeometry();
    const rainAttr = new THREE.BufferAttribute(this.rainPositions, 3);
    rainAttr.setUsage(THREE.DynamicDrawUsage);
    this.rainGeo.setAttribute('position', rainAttr);
    this.rainMat = new THREE.LineBasicMaterial({
      color: '#A5D8FF',
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.rainMesh = new THREE.LineSegments(this.rainGeo, this.rainMat);
    this.rainMesh.frustumCulled = false;
    this.rainMesh.renderOrder = 7;
    this.rainMesh.visible = false;
    this.group.add(this.rainMesh);

    // 5. Ambient floating leaves / sunlit dust / coastal spray motes
    this.ambientGeo = new THREE.PlaneGeometry(0.18, 0.12);
    this.ambientMat = new THREE.MeshBasicMaterial({
      color: '#FFFFFF',
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.ambientMesh = new THREE.InstancedMesh(this.ambientGeo, this.ambientMat, MAX_AMBIENT);
    this.ambientMesh.frustumCulled = false;
    this.ambientMesh.renderOrder = 5;
    for (let i = 0; i < MAX_AMBIENT; i++) {
      this.ambientPool.push({
        x: (Math.random() - 0.5) * 54,
        y: 0.4 + Math.random() * 11,
        z: (Math.random() - 0.5) * 54,
        vx: 0.8 + Math.random() * 1.4,
        vy: -0.45 - Math.random() * 0.65,
        vz: (Math.random() - 0.5) * 1.2,
        rot: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() - 0.5) * 3.8,
        scale: 0.65 + Math.random() * 0.9,
        phase: Math.random() * Math.PI * 2,
      });
      this.ambientMesh.setMatrixAt(i, _mat4);
      this.ambientMesh.setColorAt(i, _color.set('#E8A33D'));
    }
    this.ambientMesh.instanceMatrix.needsUpdate = true;
    if (this.ambientMesh.instanceColor) this.ambientMesh.instanceColor.needsUpdate = true;
    this.group.add(this.ambientMesh);
  }

  setThemeColors(shoulderHex: string, fogHex: string, options: EffectsThemeOptions = {}): void {
    this.isNight = Boolean(options.isNight);
    this.isWet = Boolean(options.isWet);
    if (options.terrainKind) this.terrainKind = options.terrainKind;

    this.smokeColorShoulder.set(shoulderHex).offsetHSL(0, -0.05, 0.14);
    this.smokeColorAsphalt.set(this.isNight ? '#C8D0DC' : '#F0EDE7').lerp(_color.set(fogHex), this.isNight ? 0.24 : 0.14);
    this.smokeColorWet.set('#9FC5E8').lerp(_color.set(fogHex), 0.22);
    this.skidMat.opacity = this.isWet ? 0.34 : 0.56;

    this.rainMesh.visible = this.isWet;
    this.ambientMesh.visible = !this.isWet && this.terrainKind !== 'city';

    const palette =
      this.terrainKind === 'mountain'
        ? ['#D96B27', '#E8A33D', '#B23A22', '#C95A2B']
        : this.terrainKind === 'canyon'
          ? ['#F6CE8E', '#EAB676', '#FDE3B8']
          : ['#E0F2FE', '#BAE6FD', '#FFFFFF'];
    this.ambientMat.opacity = this.terrainKind === 'mountain' ? 0.72 : 0.42;
    this.ambientMat.blending = this.terrainKind === 'mountain' ? THREE.NormalBlending : THREE.AdditiveBlending;
    for (let i = 0; i < MAX_AMBIENT; i++) {
      _color.set(palette[i % palette.length]);
      this.ambientMesh.setColorAt(i, _color);
    }
    if (this.ambientMesh.instanceColor) this.ambientMesh.instanceColor.needsUpdate = true;
  }

  clear(): void {
    this.skidPositions.fill(0);
    this.skidHead = 0;
    (this.skidGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    this.anchors.clear();

    for (let i = 0; i < MAX_SMOKE; i++) {
      this.smokePool[i].active = false;
      this.smokePosSize[i * 4 + 3] = 0;
      this.smokeColorAlpha[i * 4 + 3] = 0;
    }
    this.smokePosSizeAttr.needsUpdate = true;
    this.smokeColorAlphaAttr.needsUpdate = true;

    _mat4.makeScale(0, 0, 0);
    for (let i = 0; i < MAX_SPARKS; i++) {
      this.sparkPool[i].active = false;
      this.sparkMesh.setMatrixAt(i, _mat4);
    }
    this.sparkMesh.instanceMatrix.needsUpdate = true;

    for (const ribbon of this.tailRibbons.values()) ribbon.clear();
    this.tailBroken.clear();
  }

  breakSkid(key: string): void {
    const a = this.anchors.get(key);
    if (a) a.hasPrev = false;
  }

  addSkidPoint(
    key: string,
    wx: number,
    wz: number,
    rightX: number,
    rightZ: number,
    onShoulder: boolean,
  ): void {
    const halfW = 0.16;
    const lx = wx - rightX * halfW;
    const lz = wz - rightZ * halfW;
    const rx = wx + rightX * halfW;
    const rz = wz + rightZ * halfW;

    let anchor = this.anchors.get(key);
    if (!anchor) {
      anchor = { hasPrev: true, lx, lz, rx, rz };
      this.anchors.set(key, anchor);
      return;
    }

    if (anchor.hasPrev) {
      const distSq = (lx - anchor.lx) * (lx - anchor.lx) + (lz - anchor.lz) * (lz - anchor.lz);
      if (distSq < 0.08) return;
      if (distSq > 25) {
        anchor.lx = lx;
        anchor.lz = lz;
        anchor.rx = rx;
        anchor.rz = rz;
        return;
      }

      const base = this.skidHead * 12;
      const y = onShoulder ? 0.032 : 0.052;
      this.skidPositions[base] = anchor.lx;
      this.skidPositions[base + 1] = y;
      this.skidPositions[base + 2] = anchor.lz;

      this.skidPositions[base + 3] = anchor.rx;
      this.skidPositions[base + 4] = y;
      this.skidPositions[base + 5] = anchor.rz;

      this.skidPositions[base + 6] = lx;
      this.skidPositions[base + 7] = y;
      this.skidPositions[base + 8] = lz;

      this.skidPositions[base + 9] = rx;
      this.skidPositions[base + 10] = y;
      this.skidPositions[base + 11] = rz;

      const r = onShoulder ? 0.28 : 0.06;
      const g = onShoulder ? 0.22 : 0.065;
      const b = onShoulder ? 0.16 : 0.08;
      for (let v = 0; v < 4; v++) {
        this.skidColors[base + v * 3] = r;
        this.skidColors[base + v * 3 + 1] = g;
        this.skidColors[base + v * 3 + 2] = b;
      }

      this.skidHead = (this.skidHead + 1) % MAX_SKID_QUADS;
      this.skidDirty = true;
    }

    anchor.hasPrev = true;
    anchor.lx = lx;
    anchor.lz = lz;
    anchor.rx = rx;
    anchor.rz = rz;
  }

  pushTailTrail(key: string, x: number, y: number, z: number, colorHex: number, strength = 1.0): void {
    let ribbon = this.tailRibbons.get(key);
    if (!ribbon) {
      ribbon = new TailRibbon();
      this.tailRibbons.set(key, ribbon);
      this.group.add(ribbon.mesh);
    }
    if (this.tailBroken.has(key)) {
      ribbon.clear();
      this.tailBroken.delete(key);
    }
    _color.setHex(colorHex);
    const boost = 2.6 * strength;
    ribbon.push(x, y, z, _color.r * boost, _color.g * boost, _color.b * boost);
  }

  breakTailTrail(key: string): void {
    this.tailBroken.add(key);
  }

  spawnSmoke(
    x: number,
    z: number,
    vx: number,
    vz: number,
    intensity: number,
    onShoulder: boolean,
    tintHex?: number,
  ): void {
    const p = this.smokePool[this.smokeCursor];
    this.smokeCursor = (this.smokeCursor + 1) % MAX_SMOKE;

    const wetSpray = this.isWet && !onShoulder;
    p.active = true;
    p.x = x + (Math.random() - 0.5) * 0.34;
    p.y = 0.28 + Math.random() * 0.16;
    p.z = z + (Math.random() - 0.5) * 0.34;
    const spread = wetSpray ? 2.4 : 1.7;
    p.vx = vx * (wetSpray ? 0.28 : 0.18) + (Math.random() - 0.5) * spread;
    p.vy = (wetSpray ? 1.55 : 0.95) + Math.random() * 0.95 + intensity * 0.55;
    p.vz = vz * (wetSpray ? 0.28 : 0.18) + (Math.random() - 0.5) * spread;
    p.age = 0;
    p.life = wetSpray ? 0.48 + Math.random() * 0.28 : 0.64 + Math.random() * 0.42;
    p.startScale = 0.62 + intensity * 0.38;
    p.endScale = (wetSpray ? 2.35 : 2.85) + intensity * 1.25;
    p.rot = Math.random() * Math.PI * 2;
    p.rotSpeed = (Math.random() - 0.5) * 2.2;

    _color.copy(onShoulder ? this.smokeColorShoulder : wetSpray ? this.smokeColorWet : this.smokeColorAsphalt);
    if (this.isNight && tintHex !== undefined) {
      _tint.setHex(tintHex);
      _color.lerp(_tint, wetSpray ? 0.32 : 0.24);
    }
    const jitter = (Math.random() - 0.5) * 0.04;
    p.r = Math.max(0.05, Math.min(0.95, _color.r + jitter));
    p.g = Math.max(0.05, Math.min(0.95, _color.g + jitter));
    p.b = Math.max(0.05, Math.min(0.95, _color.b + jitter));
    p.baseAlpha = (wetSpray ? 0.32 : this.isNight ? 0.42 : 0.50) * (0.65 + 0.35 * Math.min(1, intensity));
  }

  spawnSparks(x: number, y: number, z: number, nx: number, nz: number, count = 10): void {
    for (let k = 0; k < count; k++) {
      const p = this.sparkPool[this.sparkCursor];
      this.sparkCursor = (this.sparkCursor + 1) % MAX_SPARKS;
      p.active = true;
      p.x = x;
      p.y = Math.max(0.08, y);
      p.z = z;
      const spread = 7 + Math.random() * 12;
      p.vx = nx * spread + (Math.random() - 0.5) * 10;
      p.vy = 2.6 + Math.random() * 7.2;
      p.vz = nz * spread + (Math.random() - 0.5) * 10;
      p.age = 0;
      p.life = 0.22 + Math.random() * 0.28;
    }
  }

  update(dt: number, focusX = 0, focusZ = 0): void {
    this.elapsed += dt;

    if (this.skidDirty) {
      (this.skidGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (this.skidGeo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
      this.skidDirty = false;
    }

    // 2. Smoke update
    let smokeChanged = false;
    for (let i = 0; i < MAX_SMOKE; i++) {
      const p = this.smokePool[i];
      if (!p.active) continue;
      smokeChanged = true;
      p.age += dt;
      const i4 = i * 4;
      if (p.age >= p.life) {
        p.active = false;
        this.smokePosSize[i4 + 3] = 0;
        this.smokeColorAlpha[i4 + 3] = 0;
        continue;
      }
      const t = p.age / p.life;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const drag = Math.exp(-2.3 * dt);
      p.vx *= drag;
      p.vz *= drag;
      p.vy *= Math.exp(-1.1 * dt);
      p.rot += p.rotSpeed * dt;

      const size = p.startScale + (p.endScale - p.startScale) * Math.pow(t, 0.72);
      const fadeIn = Math.min(1, t / 0.14);
      const fadeOut = Math.pow(Math.max(0, 1 - (t - 0.14) / 0.86), 1.55);
      const alpha = p.baseAlpha * fadeIn * fadeOut;

      this.smokePosSize[i4] = p.x;
      this.smokePosSize[i4 + 1] = p.y;
      this.smokePosSize[i4 + 2] = p.z;
      this.smokePosSize[i4 + 3] = size;

      this.smokeColorAlpha[i4] = p.r;
      this.smokeColorAlpha[i4 + 1] = p.g;
      this.smokeColorAlpha[i4 + 2] = p.b;
      this.smokeColorAlpha[i4 + 3] = alpha;

      this.smokeRot[i] = p.rot;
    }
    if (smokeChanged) {
      this.smokePosSizeAttr.needsUpdate = true;
      this.smokeColorAlphaAttr.needsUpdate = true;
      this.smokeRotAttr.needsUpdate = true;
    }

    // 3. HDR bouncing sparks
    let sparkChanged = false;
    for (let i = 0; i < MAX_SPARKS; i++) {
      const p = this.sparkPool[i];
      if (!p.active) continue;
      sparkChanged = true;
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        _mat4.makeScale(0, 0, 0);
        this.sparkMesh.setMatrixAt(i, _mat4);
        continue;
      }
      const t = p.age / p.life;
      p.vy -= 24 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.y < 0.06) {
        p.y = 0.06;
        p.vy = Math.abs(p.vy) * 0.45;
        p.vx *= 0.82;
        p.vz *= 0.82;
      }

      const horiz = Math.hypot(p.vx, p.vz);
      const spd = Math.hypot(horiz, p.vy);
      _pos.set(p.x, p.y, p.z);
      const yaw = Math.atan2(p.vx, p.vz);
      const pitch = -Math.atan2(p.vy, horiz + 0.01);
      _euler.set(pitch, yaw, 0, 'YXZ');
      _quat.setFromEuler(_euler);
      const len = Math.min(2.6, Math.max(0.55, spd * 0.12)) * (1 - t * 0.65);
      _scale.set(1 - t * 0.55, 1 - t * 0.55, len);
      _mat4.compose(_pos, _quat, _scale);
      this.sparkMesh.setMatrixAt(i, _mat4);

      // White-hot -> molten orange -> amber HDR color fade
      const cool = 1 - t;
      _color.setRGB(
        (0.9 + 2.7 * cool) * cool,
        (0.25 + 2.55 * cool * cool) * cool,
        1.5 * cool * cool * cool,
      );
      this.sparkMesh.setColorAt(i, _color);
    }
    if (sparkChanged) {
      this.sparkMesh.instanceMatrix.needsUpdate = true;
      if (this.sparkMesh.instanceColor) this.sparkMesh.instanceColor.needsUpdate = true;
    }

    // 4. Falling rain streaks around focus point
    if (this.rainMesh.visible) {
      const windX = 2.6;
      const windZ = 3.2;
      const baseFall = 27.0;
      for (let i = 0; i < MAX_RAIN; i++) {
        const d4 = i * 4;
        const mul = this.rainData[d4 + 3];
        let rx = this.rainData[d4] + windX * mul * dt;
        let ry = this.rainData[d4 + 1] - baseFall * mul * dt;
        let rz = this.rainData[d4 + 2] + windZ * mul * dt;
        if (ry < 0) ry += 18;
        rx = wrapAround(rx, focusX, 28);
        rz = wrapAround(rz, focusZ, 28);
        this.rainData[d4] = rx;
        this.rainData[d4 + 1] = ry;
        this.rainData[d4 + 2] = rz;

        const p6 = i * 6;
        const streak = 0.036 * mul;
        this.rainPositions[p6] = rx;
        this.rainPositions[p6 + 1] = ry;
        this.rainPositions[p6 + 2] = rz;
        this.rainPositions[p6 + 3] = rx - windX * streak;
        this.rainPositions[p6 + 4] = ry + baseFall * streak;
        this.rainPositions[p6 + 5] = rz - windZ * streak;
      }
      (this.rainGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }

    // 5. Ambient floating leaves / dust motes
    if (this.ambientMesh.visible) {
      const isLeaf = this.terrainKind === 'mountain';
      for (let i = 0; i < MAX_AMBIENT; i++) {
        const a = this.ambientPool[i];
        const sway = Math.sin(this.elapsed * 1.9 + a.phase);
        a.x = wrapAround(a.x + (a.vx + sway * 0.45) * dt, focusX, 27);
        a.y += (isLeaf ? a.vy : a.vy * 0.18 + sway * 0.18) * dt;
        a.z = wrapAround(a.z + (a.vz + Math.cos(this.elapsed * 1.5 + a.phase) * 0.35) * dt, focusZ, 27);
        if (a.y < 0.25) a.y += 11.2;
        if (a.y > 11.6) a.y -= 11.2;
        a.rot += a.rotSpeed * dt;

        _pos.set(a.x, a.y, a.z);
        _euler.set(a.rot * 0.8, a.rot, sway * 0.7);
        _quat.setFromEuler(_euler);
        const s = isLeaf ? a.scale * 1.15 : a.scale * 0.48;
        _scale.set(s, s, s);
        _mat4.compose(_pos, _quat, _scale);
        this.ambientMesh.setMatrixAt(i, _mat4);
      }
      this.ambientMesh.instanceMatrix.needsUpdate = true;
    }

    // 6. Taillight ribbons
    for (const ribbon of this.tailRibbons.values()) {
      ribbon.update(dt);
    }
  }

  dispose(): void {
    this.skidGeo.dispose();
    this.skidMat.dispose();
    this.smokeGeo.dispose();
    this.smokeMat.dispose();
    this.smokeTex.dispose();
    this.sparkGeo.dispose();
    this.sparkMat.dispose();
    this.rainGeo.dispose();
    this.rainMat.dispose();
    this.ambientGeo.dispose();
    this.ambientMat.dispose();
    for (const ribbon of this.tailRibbons.values()) ribbon.dispose();
    this.tailRibbons.clear();
  }
}
