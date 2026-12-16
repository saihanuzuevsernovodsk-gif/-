import * as THREE from 'three';
import {
  createAsphaltTextures,
  createCheckeredTexture,
  createChevronTexture,
  createClippingZoneTexture,
  createContainerTexture,
  createCurbTexture,
  createGantryBannerTexture,
  createHorizonSkylineTexture,
  createLightGlowTexture,
  createNeonBillboardTexture,
  createSkyMaterial,
  createSkyscraperFacadeTexture,
  createTerrainDetailTexture,
} from './textures';
import type { TrackSpline } from './trackMath';

export interface TrackCarLightState {
  x: number;
  z: number;
  fx: number;
  fz: number;
  tailIntensity: number;
  glowHex: string | null;
}

export interface BuiltTrack {
  group: THREE.Group;
  startLampMaterials: THREE.MeshStandardMaterial[];
  clippingMaterials: Map<number, THREE.MeshBasicMaterial>;
  update?: (time: number, car?: TrackCarLightState) => void;
  dispose: () => void;
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function ridgeNoise(x: number, z: number): number {
  const a = Math.sin(x * 0.011 + 0.4) * Math.cos(z * 0.009 - 0.7);
  const b = Math.sin((x + z) * 0.019 + 1.3) * 0.5;
  const c = Math.cos(x * 0.037 - z * 0.031) * 0.22;
  return (a + b + c) * 0.58 + 0.48;
}

function buildRibbon(
  spline: TrackSpline,
  leftOffset: number,
  rightOffset: number,
  y: number,
  vRepeatPerMeter: number,
  indices?: { start: number; end: number },
  yLeft?: number,
  yRight?: number,
): THREE.BufferGeometry {
  const samples = spline.samples;
  const n = samples.length;
  const closed = !indices;
  const start = indices ? indices.start : 0;
  const end = indices ? indices.end : n;
  const count = end - start;

  const positions: number[] = [];
  const uvs: number[] = [];
  const triIndices: number[] = [];

  for (let i = 0; i <= count; i++) {
    const sampleIdx = (start + i) % n;
    const s = samples[sampleIdx];
    const dist = closed && i === count ? spline.totalLength : s.s;
    const v = dist * vRepeatPerMeter;

    const lx = s.x + s.rx * leftOffset;
    const lz = s.z + s.rz * leftOffset;
    const rx = s.x + s.rx * rightOffset;
    const rz = s.z + s.rz * rightOffset;

    positions.push(lx, yLeft ?? y, lz);
    positions.push(rx, yRight ?? y, rz);
    uvs.push(0, v, 1, v);

    if (i < count) {
      const base = i * 2;
      triIndices.push(base, base + 1, base + 2);
      triIndices.push(base + 1, base + 3, base + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(triIndices);
  geo.computeVertexNormals();
  return geo;
}

function buildVerticalRail(
  spline: TrackSpline,
  offset: number,
  yBottom: number,
  yTop: number,
  facingInward: 1 | -1,
): THREE.BufferGeometry {
  const samples = spline.samples;
  const n = samples.length;
  const positions: number[] = [];
  const uvs: number[] = [];
  const triIndices: number[] = [];

  for (let i = 0; i <= n; i++) {
    const s = samples[i % n];
    const x = s.x + s.rx * offset;
    const z = s.z + s.rz * offset;
    const dist = i === n ? spline.totalLength : s.s;
    positions.push(x, yBottom, z);
    positions.push(x, yTop, z);
    uvs.push(dist * 0.25, 0, dist * 0.25, 1);
    if (i < n) {
      const b = i * 2;
      if (facingInward === -1) {
        triIndices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      } else {
        triIndices.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(triIndices);
  geo.computeVertexNormals();
  return geo;
}

export function buildTrackWorld(spline: TrackSpline, maxAnisotropy: number): BuiltTrack {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const { config } = spline;
  const { theme, roadHalfWidth, shoulderWidth } = config;
  const isNight = Boolean(theme.isNight);
  const isCity = theme.terrainKind === 'city';
  const barrierOffset = roadHalfWidth + shoulderWidth;
  const n = spline.samples.length;
  const dummy = new THREE.Object3D();
  const updaters: Array<(t: number, car?: TrackCarLightState) => void> = [];

  // 1. Atmospheric sky dome (drifting clouds + twinkling stars at night + horizon haze)
  const sunDir = new THREE.Vector3(...theme.sunDirection).normalize();
  const skyGeo = track(new THREE.SphereGeometry(820, 32, 20));
  const skyMat = track(
    createSkyMaterial(theme.skyZenith, theme.skyHorizon, theme.sunColor, sunDir, isNight),
  );
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  skyMesh.position.set(spline.centerX, 0, spline.centerZ);
  skyMesh.frustumCulled = false;
  group.add(skyMesh);
  updaters.push((t) => {
    skyMat.uniforms.uTime.value = t;
  });

  // 2. Sculpted surrounding terrain (smooth organic mountains, stepped canyon, coastal harbor, urban plaza)
  const terrainSize = 1220;
  const segs = isCity ? 40 : 128;
  const terrainGeo = track(new THREE.PlaneGeometry(terrainSize, terrainSize, segs, segs));
  terrainGeo.rotateX(-Math.PI / 2);
  const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(posAttr.count * 3);

  const colLow = new THREE.Color(theme.groundLow);
  const colMid = new THREE.Color(theme.groundMid);
  const colHigh = new THREE.Color(theme.groundHigh);
  const tmpCol = new THREE.Color();
  const flatMargin = barrierOffset + 7.5;

  const groundHeightAt = (wx: number, wz: number): number => {
    if (isCity) return -0.05;
    const d = spline.minDistanceToCenterline(wx, wz, 3);
    const blend = smoothstep(flatMargin, flatMargin + 58, d);
    if (blend <= 0.0001) return -0.04;
    const rn = ridgeNoise(wx, wz);

    if (theme.terrainKind === 'mountain') {
      const radial = Math.hypot(wx - spline.centerX, wz - spline.centerZ);
      const outerBoost = smoothstep(230, 520, radial) * 68;
      return -0.04 + blend * (rn * 30 + outerBoost);
    }
    if (theme.terrainKind === 'canyon') {
      const radial = Math.hypot(wx - spline.centerX, wz - spline.centerZ);
      const outerBoost = smoothstep(240, 500, radial) * 58;
      const raw = blend * (rn * 28 + outerBoost);
      const step = Math.floor(raw / 9) * 9;
      const frac = smoothstep(0.28, 0.72, (raw - step) / 9);
      return -0.04 + step + frac * 9;
    }
    const radial = Math.hypot(wx - spline.centerX, wz - spline.centerZ);
    const islandDrop = smoothstep(225, 295, radial) * -5.2;
    const innerDrop =
      d > flatMargin + 22 && radial < 165 ? -smoothstep(flatMargin + 22, flatMargin + 48, d) * 3.0 : 0;
    const farIslet =
      radial > 390 && rn > 0.62 ? (rn - 0.62) * 62 * smoothstep(390, 460, radial) : 0;
    return Math.max(
      -4.5,
      -0.04 + islandDrop + innerDrop + farIslet + (islandDrop === 0 ? rn * blend * 1.4 : 0),
    );
  };

  for (let i = 0; i < posAttr.count; i++) {
    const wx = posAttr.getX(i) + spline.centerX;
    const wz = posAttr.getZ(i) + spline.centerZ;
    const y = groundHeightAt(wx, wz);
    posAttr.setXYZ(i, wx, y, wz);

    const rn = ridgeNoise(wx * 1.7, wz * 1.7);
    if (isCity) {
      const radial = Math.hypot(wx - spline.centerX, wz - spline.centerZ);
      tmpCol.copy(colLow).lerp(colMid, smoothstep(140, 420, radial) * 0.65);
    } else if (theme.terrainKind === 'mountain') {
      const t1 = smoothstep(1, 20, y);
      const t2 = smoothstep(20, 48, y);
      tmpCol.copy(colLow).lerp(colMid, t1).lerp(colHigh, t2);
      tmpCol.offsetHSL(0, 0, (rn - 0.5) * 0.055);
    } else if (theme.terrainKind === 'canyon') {
      const strata = (Math.sin(y * 0.65) * 0.5 + 0.5) * 0.45;
      const t = smoothstep(0, 36, y);
      tmpCol.copy(colLow).lerp(colMid, Math.min(1, t + strata)).lerp(colHigh, smoothstep(26, 56, y));
    } else {
      const beach = smoothstep(-2.4, -0.2, y);
      const concrete = smoothstep(-0.2, 0.3, y) * (rn > 0.52 ? 0.65 : 0.15);
      tmpCol.copy(colLow).lerp(colMid, beach).lerp(colHigh, concrete);
    }
    colors[i * 3] = tmpCol.r;
    colors[i * 3 + 1] = tmpCol.g;
    colors[i * 3 + 2] = tmpCol.b;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();

  const terrainDetail = createTerrainDetailTexture(theme.terrainKind, maxAnisotropy);
  track(terrainDetail.map);
  track(terrainDetail.bumpMap);

  const terrainMat = track(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: terrainDetail.map,
      bumpMap: terrainDetail.bumpMap,
      bumpScale: theme.terrainKind === 'canyon' ? 0.55 : isCity ? 0.08 : 0.28,
      roughness: isCity ? 0.58 : 0.94,
      metalness: isCity ? 0.14 : 0.0,
    }),
  );
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);

  // Coastal animated water plane for harbor track
  if (theme.waterColor) {
    const waterGeo = track(new THREE.PlaneGeometry(1400, 1400, 28, 28));
    waterGeo.rotateX(-Math.PI / 2);
    const uTime = { value: 0 };
    const waterMat = track(
      new THREE.MeshStandardMaterial({
        color: theme.waterColor,
        roughness: 0.14,
        metalness: 0.46,
        envMapIntensity: 1.65,
      }),
    );
    waterMat.customProgramCacheKey = () => 'harbor-water-v1';
    waterMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = uTime;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           transformed.y += sin(position.x * 0.045 + uTime * 1.4) * 0.18 + cos(position.z * 0.052 - uTime * 1.1) * 0.14;`,
        );
    };
    const waterMesh = new THREE.Mesh(waterGeo, waterMat);
    waterMesh.position.set(spline.centerX, -1.65, spline.centerZ);
    waterMesh.receiveShadow = true;
    group.add(waterMesh);
    updaters.push((t) => {
      uTime.value = t;
    });
  }

  // 3. Shoulder runoff apron (y = 0.02)
  const shoulderGeo = track(buildRibbon(spline, -barrierOffset - 0.8, barrierOffset + 0.8, 0.02, 0.1));
  const shoulderMat = track(
    new THREE.MeshStandardMaterial({
      color: theme.shoulderColor,
      bumpMap: terrainDetail.bumpMap,
      bumpScale: 0.08,
      roughness: isCity ? 0.56 : 0.94,
      metalness: isCity ? 0.1 : 0.0,
    }),
  );
  const shoulderMesh = new THREE.Mesh(shoulderGeo, shoulderMat);
  shoulderMesh.receiveShadow = true;
  group.add(shoulderMesh);

  // 4. PBR Asphalt road ribbon (1024px albedo + roughness + Sobel normalMap; animated wet puddle reflections on Tokyo!)
  const asphalt = createAsphaltTextures(theme.asphaltBase, theme.asphaltLine, maxAnisotropy, {
    wet: theme.wetAsphalt,
    doubleCenter: theme.terrainKind === 'mountain' || isCity,
  });
  track(asphalt.map);
  track(asphalt.roughnessMap);
  track(asphalt.bumpMap);
  track(asphalt.normalMap);

  const roadGeo = track(buildRibbon(spline, -roadHalfWidth, roadHalfWidth, 0.045, 0.065));
  let roadMat: THREE.MeshStandardMaterial;
  if (theme.wetAsphalt) {
    const wetUniforms = {
      uWetTime: { value: 0 },
      uCarPos: { value: new THREE.Vector2(0, 0) },
      uCarFwd: { value: new THREE.Vector2(0, -1) },
      uTailIntensity: { value: 0 },
      uGlowColor: { value: new THREE.Color(0x000000) },
    };
    const physMat = new THREE.MeshPhysicalMaterial({
      map: asphalt.map,
      normalMap: asphalt.normalMap,
      normalScale: new THREE.Vector2(0.52, 0.52),
      roughnessMap: asphalt.roughnessMap,
      roughness: 1.0,
      metalness: 0.14,
      clearcoat: 0.85,
      clearcoatRoughnessMap: asphalt.roughnessMap,
      clearcoatRoughness: 0.14,
      envMapIntensity: 2.35,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    physMat.customProgramCacheKey = () => 'wet-asphalt-v1';
    physMat.onBeforeCompile = (shader) => {
      shader.uniforms.uWetTime = wetUniforms.uWetTime;
      shader.uniforms.uCarPos = wetUniforms.uCarPos;
      shader.uniforms.uCarFwd = wetUniforms.uCarFwd;
      shader.uniforms.uTailIntensity = wetUniforms.uTailIntensity;
      shader.uniforms.uGlowColor = wetUniforms.uGlowColor;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
varying vec3 vWetWorldPos;
varying vec2 vRoadUv;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
vRoadUv = uv;
vWetWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
uniform float uWetTime;
uniform vec2 uCarPos;
uniform vec2 uCarFwd;
uniform float uTailIntensity;
uniform vec3 uGlowColor;
varying vec3 vWetWorldPos;
varying vec2 vRoadUv;`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
{
  float wet = clamp((0.58 - roughnessFactor) * 2.2, 0.0, 1.0);
  vec3 viewDirW = normalize(cameraPosition - vWetWorldPos);
  float fresnel = pow(1.0 - clamp(viewDirW.y, 0.0, 1.0), 2.6);
  float distFade = exp(-length(cameraPosition.xz - vWetWorldPos.xz) * 0.0085);

  // Subtle animated raindrop rings shimmering inside mirror puddles
  vec2 rp = vWetWorldPos.xz * 0.52;
  vec2 ri = floor(rp);
  vec2 rf = fract(rp) - 0.5;
  float rSeed = fract(sin(dot(ri, vec2(127.1, 311.7))) * 43758.5453);
  float rPhase = fract(uWetTime * 1.35 + rSeed);
  float rDist = length(rf);
  float ripple = smoothstep(0.055, 0.0, abs(rDist - rPhase * 0.44)) * (1.0 - rPhase) * wet;

  // Elongated neon & streetlamp specular reflections along the wet expressway
  float rippleDistort = sin(vWetWorldPos.x * 2.3 + uWetTime * 2.7) * cos(vWetWorldPos.z * 2.3 - uWetTime * 2.1) * 0.042;
  float lane = vRoadUv.x + rippleDistort * wet;
  float along = vRoadUv.y * 0.65;
  float streakL = exp(-pow((lane - 0.18) * 6.5, 2.0));
  float streakR = exp(-pow((lane - 0.82) * 6.5, 2.0));
  float streakC = exp(-pow((lane - 0.50) * 5.2, 2.0));
  float lampWave = pow(0.5 + 0.5 * sin(along * 1.9 + 0.4), 2.2);
  float neonWave = 0.5 + 0.5 * sin(along * 0.72 + vWetWorldPos.x * 0.015);
  vec3 colCyan = vec3(0.08, 0.52, 0.95);
  vec3 colPink = vec3(0.95, 0.14, 0.36);
  vec3 colAmber = vec3(0.96, 0.54, 0.12);
  vec3 colLamp = vec3(0.45, 0.74, 1.0);
  vec3 envRefl = mix(colCyan, colPink, neonWave) * streakL * 0.46
               + mix(colPink, colAmber, 1.0 - neonWave) * streakR * 0.46
               + colLamp * streakC * lampWave * 0.26;
  float reflMask = (0.16 + wet * 0.84) * (0.26 + fresnel * 0.95) * distFade;
  totalEmissiveRadiance += envRefl * reflMask;
  totalEmissiveRadiance += vec3(0.32, 0.60, 0.96) * ripple * fresnel * distFade * 0.55;

  // Live player car reflections: twin crimson taillights, headlight bounce & underglow mirror
  vec2 rel = vWetWorldPos.xz - uCarPos;
  vec2 fwd = uCarFwd;
  vec2 rgt = vec2(-fwd.y, fwd.x);
  float fCoord = dot(rel, fwd);
  float rCoord = dot(rel, rgt);
  float wetCar = 0.34 + wet * 0.86;

  float behind = smoothstep(-0.7, -2.2, fCoord) * exp(clamp(fCoord + 2.0, -24.0, 0.0) * 0.17);
  float tailL = exp(-pow((rCoord + 0.68) * 1.9, 2.0));
  float tailR = exp(-pow((rCoord - 0.68) * 1.9, 2.0));
  totalEmissiveRadiance += vec3(1.2, 0.08, 0.05) * (tailL + tailR) * behind * uTailIntensity * wetCar;

  float ahead = smoothstep(1.2, 4.2, fCoord) * exp(-max(fCoord - 4.0, 0.0) * 0.09);
  float headW = exp(-pow(rCoord / (2.0 + max(fCoord, 0.0) * 0.18), 2.0));
  totalEmissiveRadiance += vec3(0.55, 0.72, 0.98) * ahead * headW * wet * 0.30;

  float under = exp(-(rCoord * rCoord) * 0.36 - (fCoord * fCoord) * 0.11);
  totalEmissiveRadiance += uGlowColor * under * (0.24 + wet * 0.95);
}`,
        );
    };
    roadMat = track(physMat);
    updaters.push((t, car) => {
      wetUniforms.uWetTime.value = t;
      if (car) {
        wetUniforms.uCarPos.value.set(car.x, car.z);
        wetUniforms.uCarFwd.value.set(car.fx, car.fz);
        wetUniforms.uTailIntensity.value = car.tailIntensity;
        if (car.glowHex) {
          wetUniforms.uGlowColor.value.set(car.glowHex).multiplyScalar(0.55);
        } else {
          wetUniforms.uGlowColor.value.setRGB(0, 0, 0);
        }
      }
    });
  } else {
    roadMat = track(
      new THREE.MeshStandardMaterial({
        map: asphalt.map,
        normalMap: asphalt.normalMap,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: asphalt.roughnessMap,
        roughness: 1.0,
        metalness: 0.02,
        envMapIntensity: 0.92,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    );
  }
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = true;
  group.add(roadMesh);

  // 5. Apex painted curbs on bends
  const curbTex = track(createCurbTexture(theme.curbPrimary, theme.curbSecondary, maxAnisotropy));
  const curbMat = track(
    new THREE.MeshStandardMaterial({
      map: curbTex,
      roughness: theme.wetAsphalt ? 0.42 : 0.72,
      metalness: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );
  const curbWidth = 1.15;
  const buildCurbRuns = (side: 1 | -1) => {
    let i = 0;
    while (i < n) {
      if (Math.abs(spline.samples[i].curvature) <= 0.0085) {
        i++;
        continue;
      }
      const start = i;
      while (i < n && Math.abs(spline.samples[i].curvature) > 0.007) i++;
      const end = Math.min(n, i);
      if (end - start >= 4) {
        const inner = side > 0 ? roadHalfWidth - 0.1 : -(roadHalfWidth + curbWidth);
        const outer = side > 0 ? roadHalfWidth + curbWidth : -(roadHalfWidth - 0.1);
        const geo = track(
          buildRibbon(
            spline,
            inner,
            outer,
            0.075,
            0.42,
            { start, end },
            side > 0 ? 0.06 : 0.115,
            side > 0 ? 0.115 : 0.06,
          ),
        );
        const mesh = new THREE.Mesh(geo, curbMat);
        mesh.receiveShadow = true;
        group.add(mesh);
      }
    }
  };
  buildCurbRuns(1);
  buildCurbRuns(-1);

  // 6. Outer drift clipping zones + instanced clip poles
  const clipTex = track(createClippingZoneTexture(maxAnisotropy));
  const clippingMaterials = new Map<number, THREE.MeshBasicMaterial>();
  const poleMatrices: THREE.Matrix4[] = [];

  for (const zone of spline.clippingZones) {
    const clipWidth = 2.8;
    const inner = zone.side > 0 ? roadHalfWidth - clipWidth - 0.25 : -(roadHalfWidth - 0.25);
    const outer = zone.side > 0 ? roadHalfWidth - 0.25 : -(roadHalfWidth - clipWidth - 0.25);
    const geo = track(
      buildRibbon(spline, inner, outer, 0.068, 0.22, { start: zone.startIdx, end: zone.endIdx }),
    );
    const mat = track(
      new THREE.MeshBasicMaterial({
        map: clipTex,
        transparent: true,
        opacity: isNight ? 0.96 : 0.88,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      }),
    );
    clippingMaterials.set(zone.id, mat);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 2;
    group.add(mesh);

    const idxs = [zone.startIdx, Math.floor((zone.startIdx + zone.endIdx) * 0.5), zone.endIdx];
    for (const idx of idxs) {
      const s = spline.samples[idx % n];
      const px = s.x + s.rx * zone.side * (roadHalfWidth + 1.55);
      const pz = s.z + s.rz * zone.side * (roadHalfWidth + 1.55);
      dummy.position.set(px, 0.65, pz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      poleMatrices.push(dummy.matrix.clone());
    }
  }

  if (poleMatrices.length > 0) {
    const poleGeo = track(new THREE.CylinderGeometry(0.14, 0.16, 1.3, 10));
    const poleMat = track(
      new THREE.MeshStandardMaterial({
        color: '#F59E0B',
        emissive: '#D97706',
        emissiveIntensity: isNight ? 1.15 : 0.45,
        roughness: 0.4,
      }),
    );
    const poles = new THREE.InstancedMesh(poleGeo, poleMat, poleMatrices.length);
    poleMatrices.forEach((m, idx) => poles.setMatrixAt(idx, m));
    poles.instanceMatrix.needsUpdate = true;
    poles.computeBoundingSphere();
    group.add(poles);
  }

  // 7. Continuous guardrails (concrete Jersey walls in Tokyo, steel W-beam elsewhere) + posts & reflectors
  const railMat = track(
    isCity
      ? new THREE.MeshStandardMaterial({
          color: '#3B4252',
          metalness: 0.14,
          roughness: 0.72,
          side: THREE.DoubleSide,
        })
      : new THREE.MeshStandardMaterial({
          color: '#C2C7CE',
          metalness: 0.74,
          roughness: 0.28,
          side: THREE.DoubleSide,
        }),
  );
  const railTopMat = track(
    new THREE.MeshStandardMaterial({
      color: isCity ? '#E53935' : theme.curbPrimary,
      emissive: isCity ? '#B91C1C' : '#000000',
      emissiveIntensity: isCity ? 0.6 : 0,
      metalness: 0.15,
      roughness: 0.48,
      side: THREE.DoubleSide,
    }),
  );

  for (const side of [-1, 1] as const) {
    const off = side * barrierOffset;
    if (isCity) {
      // Concrete highway parapet wall (solid from ground up to 1.05m)
      const wall = new THREE.Mesh(
        track(buildVerticalRail(spline, off, 0.02, 1.05, (side * -1) as 1 | -1)),
        railMat,
      );
      wall.receiveShadow = true;
      group.add(wall);
      const top = new THREE.Mesh(track(buildRibbon(spline, off - 0.14, off + 0.14, 1.06, 0.1)), railMat);
      group.add(top);
      const neonStrip = new THREE.Mesh(
        track(buildVerticalRail(spline, off - side * 0.06, 0.7, 0.82, (side * -1) as 1 | -1)),
        railTopMat,
      );
      group.add(neonStrip);
    } else {
      const beam = new THREE.Mesh(
        track(buildVerticalRail(spline, off, 0.34, 0.86, (side * -1) as 1 | -1)),
        railMat,
      );
      beam.receiveShadow = true;
      group.add(beam);
      const cap = new THREE.Mesh(track(buildRibbon(spline, off - 0.09, off + 0.09, 0.87, 0.1)), railTopMat);
      group.add(cap);
    }
  }

  const postStride = 4;
  const postCount = Math.floor(n / postStride) * 2;
  const postGeo = track(new THREE.BoxGeometry(0.16, 0.94, 0.16));
  const postMat = track(new THREE.MeshStandardMaterial({ color: '#454B54', metalness: 0.55, roughness: 0.55 }));
  const posts = new THREE.InstancedMesh(postGeo, postMat, postCount);

  const reflGeo = track(new THREE.BoxGeometry(0.22, 0.14, 0.06));
  const reflMat = track(
    new THREE.MeshStandardMaterial({
      color: '#FFD166',
      emissive: isNight ? '#F59E0B' : '#E89B1E',
      emissiveIntensity: isNight ? 1.85 : 0.65,
      roughness: 0.25,
    }),
  );
  const refls = new THREE.InstancedMesh(reflGeo, reflMat, postCount);

  let pi = 0;
  for (let i = 0; i < n && pi + 1 < postCount; i += postStride) {
    const s = spline.samples[i];
    const yaw = spline.headingFromTangent(s.tx, s.tz);
    for (const side of [-1, 1] as const) {
      dummy.position.set(s.x + s.rx * side * (barrierOffset + 0.14), 0.47, s.z + s.rz * side * (barrierOffset + 0.14));
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      posts.setMatrixAt(pi, dummy.matrix);

      dummy.position.set(
        s.x + s.rx * side * (barrierOffset - 0.05),
        isCity ? 1.12 : 0.97,
        s.z + s.rz * side * (barrierOffset - 0.05),
      );
      dummy.updateMatrix();
      refls.setMatrixAt(pi, dummy.matrix);
      pi++;
    }
  }
  posts.count = pi;
  refls.count = pi;
  posts.instanceMatrix.needsUpdate = true;
  refls.instanceMatrix.needsUpdate = true;
  posts.computeBoundingSphere();
  refls.computeBoundingSphere();
  if (!isCity) group.add(posts);
  group.add(refls);

  // 7b. Stacked red & white motorsport tire barriers along sharp hairpin outsides
  const tireMatrices: Array<{ m: THREE.Matrix4; red: boolean }> = [];
  for (let i = 14; i < n - 10; i += 2) {
    const s = spline.samples[i];
    if (Math.abs(s.curvature) < 0.015) continue;
    const outerSide = s.curvature > 0 ? -1 : 1;
    const bx = s.x + s.rx * outerSide * (barrierOffset - 0.55);
    const bz = s.z + s.rz * outerSide * (barrierOffset - 0.55);
    const isRed = Math.floor(i / 2) % 2 === 0;
    for (let layer = 0; layer < 2; layer++) {
      dummy.position.set(bx, 0.24 + layer * 0.44, bz);
      dummy.rotation.set(0, i * 0.4, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      tireMatrices.push({ m: dummy.matrix.clone(), red: isRed });
    }
  }
  if (tireMatrices.length > 0) {
    const tGeo = track(new THREE.CylinderGeometry(0.46, 0.46, 0.42, 12));
    const tMat = track(new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.78 }));
    const tInst = new THREE.InstancedMesh(tGeo, tMat, tireMatrices.length);
    const colA = new THREE.Color(theme.curbPrimary);
    const colB = new THREE.Color(theme.curbSecondary);
    tireMatrices.forEach((entry, idx) => {
      tInst.setMatrixAt(idx, entry.m);
      tInst.setColorAt(idx, entry.red ? colA : colB);
    });
    tInst.instanceMatrix.needsUpdate = true;
    if (tInst.instanceColor) tInst.instanceColor.needsUpdate = true;
    tInst.computeBoundingSphere();
    group.add(tInst);
  }

  // 8. Corner chevron warning boards outside sharp bends
  const chevRightTex = track(createChevronTexture(true));
  const chevLeftTex = track(createChevronTexture(false));
  const chevGeo = track(new THREE.BoxGeometry(2.8, 1.35, 0.14));
  const chevRightMat = track(
    new THREE.MeshStandardMaterial({
      map: chevRightTex,
      emissiveMap: isNight ? chevRightTex : null,
      emissive: isNight ? new THREE.Color('#F5B82E') : new THREE.Color('#000000'),
      emissiveIntensity: isNight ? 0.85 : 0,
      roughness: 0.42,
    }),
  );
  const chevLeftMat = track(
    new THREE.MeshStandardMaterial({
      map: chevLeftTex,
      emissiveMap: isNight ? chevLeftTex : null,
      emissive: isNight ? new THREE.Color('#F5B82E') : new THREE.Color('#000000'),
      emissiveIntensity: isNight ? 0.85 : 0,
      roughness: 0.42,
    }),
  );
  const chevPoleGeo = track(new THREE.CylinderGeometry(0.08, 0.08, 1.85, 6));

  for (let i = 18; i < n - 12; i += 9) {
    const s = spline.samples[i];
    if (Math.abs(s.curvature) < 0.014) continue;
    const turnRight = s.curvature > 0;
    const outerSide = turnRight ? -1 : 1;
    const bx = s.x + s.rx * outerSide * (barrierOffset + 1.15);
    const bz = s.z + s.rz * outerSide * (barrierOffset + 1.15);
    const yaw = spline.headingFromTangent(s.tx, s.tz) + outerSide * -0.45;
    const board = new THREE.Mesh(chevGeo, turnRight ? chevRightMat : chevLeftMat);
    board.position.set(bx, 1.9, bz);
    board.rotation.y = yaw;
    group.add(board);

    const pole = new THREE.Mesh(chevPoleGeo, postMat);
    pole.position.set(bx, 0.92, bz);
    group.add(pole);
  }

  // 8b. Cantilevered roadside streetlamps (every track gets vertical rhythm; bright halos at night!)
  const glowTex = track(createLightGlowTexture());
  const lampStride = isCity ? 10 : theme.terrainKind === 'mountain' ? 18 : 22;
  const lampCount = Math.floor(n / lampStride) * (isCity ? 2 : 1);
  const lampPoleGeo = track(new THREE.CylinderGeometry(0.11, 0.19, 9.6, 8));
  const lampArmGeo = track(new THREE.BoxGeometry(3.4, 0.14, 0.18));
  const lampHeadGeo = track(new THREE.BoxGeometry(1.15, 0.14, 0.48));
  const lampPoleMat = track(new THREE.MeshStandardMaterial({ color: '#2D333E', metalness: 0.72, roughness: 0.36 }));
  const lampBulbColor = isCity ? '#B9E2FF' : '#FFE4B5';
  const lampHeadMat = track(
    new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      emissive: lampBulbColor,
      emissiveIntensity: isNight ? 3.2 : 0.9,
      roughness: 0.18,
    }),
  );

  const lPoles = new THREE.InstancedMesh(lampPoleGeo, lampPoleMat, lampCount);
  const lArms = new THREE.InstancedMesh(lampArmGeo, lampPoleMat, lampCount);
  const lHeads = new THREE.InstancedMesh(lampHeadGeo, lampHeadMat, lampCount);
  const lampHaloMat = track(
    new THREE.SpriteMaterial({
      map: glowTex,
      color: isCity ? '#7DD3FC' : '#FFD394',
      transparent: true,
      opacity: isNight ? 0.56 : 0.14,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  const lampPoolGeo = track(new THREE.PlaneGeometry(11.5, 11.5));
  lampPoolGeo.rotateX(-Math.PI / 2);
  const lampPoolMat = track(
    new THREE.MeshBasicMaterial({
      map: glowTex,
      color: isCity ? '#60A5FA' : '#FFCC80',
      transparent: true,
      opacity: isNight ? 0.15 : 0.0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );

  let li = 0;
  for (let i = 6; i < n && li < lampCount; i += lampStride) {
    const s = spline.samples[i];
    const yaw = spline.headingFromTangent(s.tx, s.tz);
    const lampIdx = Math.floor((i - 6) / lampStride);
    const sides: Array<-1 | 1> = isCity ? [-1, 1] : [lampIdx % 2 === 0 ? 1 : -1];
    for (const side of sides) {
      if (li >= lampCount) break;
      const px = s.x + s.rx * side * (barrierOffset + 0.85);
      const pz = s.z + s.rz * side * (barrierOffset + 0.85);
      dummy.position.set(px, 4.8, pz);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      lPoles.setMatrixAt(li, dummy.matrix);

      const ax = s.x + s.rx * side * (barrierOffset - 0.75);
      const az = s.z + s.rz * side * (barrierOffset - 0.75);
      dummy.position.set(ax, 9.5, az);
      dummy.rotation.set(0, yaw, 0);
      dummy.updateMatrix();
      lArms.setMatrixAt(li, dummy.matrix);

      const hx = s.x + s.rx * side * (barrierOffset - 2.1);
      const hz = s.z + s.rz * side * (barrierOffset - 2.1);
      dummy.position.set(hx, 9.4, hz);
      dummy.updateMatrix();
      lHeads.setMatrixAt(li, dummy.matrix);

      if (isNight) {
        const sp = new THREE.Sprite(lampHaloMat);
        sp.position.set(hx, 9.1, hz);
        sp.scale.set(4.8, 4.8, 1);
        group.add(sp);
        if (li % 2 === 0) {
          const pool = new THREE.Mesh(lampPoolGeo, lampPoolMat);
          pool.position.set(s.x + s.rx * side * (roadHalfWidth * 0.45), 0.052, s.z + s.rz * side * (roadHalfWidth * 0.45));
          group.add(pool);
        }
      }
      li++;
    }
  }
  lPoles.count = li;
  lArms.count = li;
  lHeads.count = li;
  [lPoles, lArms, lHeads].forEach((m) => {
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
    group.add(m);
  });

  // 9. Start / Finish checkered stripe, painted grid boxes & steel truss overhead gantry
  const startSample = spline.samples[0];
  const startYaw = spline.headingFromTangent(startSample.tx, startSample.tz);
  const checkTex = track(createCheckeredTexture(maxAnisotropy));
  const checkGeo = track(new THREE.PlaneGeometry(roadHalfWidth * 2 - 0.6, 3.8));
  checkGeo.rotateX(-Math.PI / 2);
  const checkMat = track(
    new THREE.MeshStandardMaterial({
      map: checkTex,
      roughness: theme.wetAsphalt ? 0.36 : 0.7,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    }),
  );
  const checkMesh = new THREE.Mesh(checkGeo, checkMat);
  checkMesh.position.set(startSample.x, 0.058, startSample.z);
  checkMesh.rotation.y = startYaw;
  checkMesh.receiveShadow = true;
  group.add(checkMesh);

  // 4 painted motorsport starting grid bracket boxes
  const gridLineMat = track(
    new THREE.MeshBasicMaterial({
      color: '#F3F4F6',
      transparent: true,
      opacity: 0.72,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    }),
  );
  const gridSlots: Array<[number, number]> = [
    [-9, -3.1],
    [-14, 3.1],
    [-19, -3.1],
    [-24, 3.1],
  ];
  const gFrontGeo = track(new THREE.PlaneGeometry(2.5, 0.24));
  gFrontGeo.rotateX(-Math.PI / 2);
  const gSideGeo = track(new THREE.PlaneGeometry(0.2, 1.5));
  gSideGeo.rotateX(-Math.PI / 2);
  for (const [ds, lat] of gridSlots) {
    const sp = spline.sampleAtS((spline.totalLength + ds) % spline.totalLength);
    const yaw = spline.headingFromTangent(sp.tx, sp.tz);
    const gg = new THREE.Group();
    gg.position.set(sp.x + sp.rx * lat, 0.055, sp.z + sp.rz * lat);
    gg.rotation.y = yaw;
    const f = new THREE.Mesh(gFrontGeo, gridLineMat);
    f.position.z = -2.4;
    const sl = new THREE.Mesh(gSideGeo, gridLineMat);
    sl.position.set(-1.15, 0, -1.7);
    const sr = new THREE.Mesh(gSideGeo, gridLineMat);
    sr.position.set(1.15, 0, -1.7);
    gg.add(f, sl, sr);
    group.add(gg);
  }

  // Steel lattice truss start gantry
  const gantryGroup = new THREE.Group();
  gantryGroup.position.set(startSample.x, 0, startSample.z);
  gantryGroup.rotation.y = startYaw;

  const span = roadHalfWidth + 2.8;
  const pillarMat = track(new THREE.MeshStandardMaterial({ color: '#242933', metalness: 0.75, roughness: 0.3 }));
  const baseMat = track(new THREE.MeshStandardMaterial({ color: '#6E747E', roughness: 0.85 }));
  const legGeo = track(new THREE.BoxGeometry(0.24, 7.9, 0.24));
  const braceGeo = track(new THREE.BoxGeometry(0.14, 0.14, 1.1));
  const baseGeo = track(new THREE.BoxGeometry(1.85, 0.65, 1.85));

  for (const side of [-1, 1] as const) {
    const cx = side * span;
    const base = new THREE.Mesh(baseGeo, baseMat);
    base.position.set(cx, 0.32, 0);
    gantryGroup.add(base);
    for (const ox of [-0.45, 0.45]) {
      for (const oz of [-0.45, 0.45]) {
        const leg = new THREE.Mesh(legGeo, pillarMat);
        leg.position.set(cx + ox, 3.95, oz);
        leg.castShadow = true;
        gantryGroup.add(leg);
      }
    }
    for (let y = 1.4; y <= 6.8; y += 1.8) {
      for (const ox of [-0.45, 0.45]) {
        const b = new THREE.Mesh(braceGeo, pillarMat);
        b.position.set(cx + ox, y, 0);
        gantryGroup.add(b);
      }
    }
  }

  const bannerTex = track(createGantryBannerTexture(config.name, theme.curbPrimary, isNight));
  const bannerGeo = track(new THREE.BoxGeometry(span * 2 + 1.4, 2.35, 0.55));
  const bannerSideMat = track(new THREE.MeshStandardMaterial({ color: '#171B22', metalness: 0.55, roughness: 0.45 }));
  const bannerFaceMat = track(
    new THREE.MeshStandardMaterial({
      map: bannerTex,
      emissiveMap: isNight ? bannerTex : null,
      emissive: isNight ? new THREE.Color('#FFFFFF') : new THREE.Color('#000000'),
      emissiveIntensity: isNight ? 0.95 : 0,
      roughness: 0.4,
    }),
  );
  const banner = new THREE.Mesh(bannerGeo, [
    bannerSideMat,
    bannerSideMat,
    bannerSideMat,
    bannerSideMat,
    bannerFaceMat,
    bannerFaceMat,
  ]);
  banner.position.set(0, 6.9, 0);
  banner.castShadow = true;
  gantryGroup.add(banner);

  // 3 Countdown signal lamps mounted beneath the gantry
  const lampHousing = new THREE.Mesh(track(new THREE.BoxGeometry(4.0, 1.05, 0.46)), pillarMat);
  lampHousing.position.set(0, 5.25, 0.1);
  gantryGroup.add(lampHousing);

  const startLampMaterials: THREE.MeshStandardMaterial[] = [];
  const lampGeo = track(new THREE.CylinderGeometry(0.32, 0.32, 0.16, 16));
  lampGeo.rotateX(Math.PI / 2);
  for (let i = -1; i <= 1; i++) {
    const lMat = track(
      new THREE.MeshStandardMaterial({
        color: '#2B2F36',
        emissive: '#000000',
        emissiveIntensity: 0,
        roughness: 0.22,
      }),
    );
    startLampMaterials.push(lMat);
    const lamp = new THREE.Mesh(lampGeo, lMat);
    lamp.position.set(i * 1.15, 5.25, 0.34);
    gantryGroup.add(lamp);
  }
  group.add(gantryGroup);

  // 9b. Covered motorsport spectator grandstand along start/finish straight (adds rich 3D scale)
  const standGroup = new THREE.Group();
  const standSample = spline.sampleAtS(spline.totalLength - 14);
  const standYaw = spline.headingFromTangent(standSample.tx, standSample.tz);
  standGroup.position.set(
    standSample.x + standSample.rx * (barrierOffset + 6.4),
    0,
    standSample.z + standSample.rz * (barrierOffset + 6.4),
  );
  standGroup.rotation.y = standYaw;
  const standLen = 28;
  const concMat = track(new THREE.MeshStandardMaterial({ color: '#454B55', roughness: 0.88 }));
  const tierColors = [theme.curbPrimary, '#3B4250', '#D4D8DF', '#2D333E', theme.curbPrimary];
  for (let t = 0; t < 5; t++) {
    const tier = new THREE.Mesh(track(new THREE.BoxGeometry(1.25, 0.72 * (t + 1), standLen)), concMat);
    tier.position.set(t * 1.25, 0.36 * (t + 1), 0);
    tier.receiveShadow = true;
    standGroup.add(tier);
    const seat = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.55, 0.12, standLen - 0.8)),
      track(new THREE.MeshStandardMaterial({ color: tierColors[t], roughness: 0.6 })),
    );
    seat.position.set(t * 1.25 - 0.18, 0.72 * (t + 1) + 0.06, 0);
    standGroup.add(seat);
  }
  const backWall = new THREE.Mesh(track(new THREE.BoxGeometry(0.35, 6.4, standLen)), pillarMat);
  backWall.position.set(5.9, 3.2, 0);
  standGroup.add(backWall);
  const roof = new THREE.Mesh(track(new THREE.BoxGeometry(7.8, 0.24, standLen + 0.8)), pillarMat);
  roof.position.set(2.4, 6.8, 0);
  roof.rotation.z = -0.14;
  roof.castShadow = true;
  standGroup.add(roof);
  group.add(standGroup);

  // Subtle warm showroom spotlight pool right where the menu car parks (s = 13) on night track
  if (isNight) {
    const showSp = spline.sampleAtS(13);
    const showPool = new THREE.Mesh(
      track(new THREE.PlaneGeometry(18, 22)).rotateX(-Math.PI / 2),
      track(
        new THREE.MeshBasicMaterial({
          map: glowTex,
          color: '#E0F2FE',
          transparent: true,
          opacity: 0.22,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        }),
      ),
    );
    showPool.position.set(showSp.x, 0.052, showSp.z);
    group.add(showPool);
  }

  // 10. Biome-specific instanced multi-part props
  const rand = seededRand(config.id.charCodeAt(0) * 9973 + config.id.charCodeAt(1) * 313);

  const placeSafePoints = (
    count: number,
    minDistFromTrack: number,
    maxRadius: number,
    predicate?: (x: number, z: number, y: number) => boolean,
  ): Array<{ x: number; y: number; z: number; scale: number; yaw: number }> => {
    const out: Array<{ x: number; y: number; z: number; scale: number; yaw: number }> = [];
    let attempts = 0;
    while (out.length < count && attempts < count * 14) {
      attempts++;
      const x = spline.centerX + (rand() * 2 - 1) * maxRadius;
      const z = spline.centerZ + (rand() * 2 - 1) * maxRadius;
      const d = spline.minDistanceToCenterline(x, z, 3);
      if (d < minDistFromTrack) continue;
      const y = groundHeightAt(x, z);
      if (predicate && !predicate(x, z, y)) continue;
      out.push({ x, y, z, scale: 0.82 + rand() * 0.44, yaw: rand() * Math.PI * 2 });
    }
    return out;
  };

  if (isCity) {
    // --- TOKYO NIGHT METROPOLIS: Towering illuminated skyscrapers + neon billboards ---
    const bldgPts = placeSafePoints(125, barrierOffset + 19, 430);
    const facades = [createSkyscraperFacadeTexture(101), createSkyscraperFacadeTexture(202)];
    for (const f of facades) {
      track(f.map);
      track(f.emissiveMap);
    }
    const roofMat = track(new THREE.MeshStandardMaterial({ color: '#0F1422', roughness: 0.72, metalness: 0.3 }));
    const bGeo = track(new THREE.BoxGeometry(1, 1, 1));
    const bucketA = bldgPts.filter((_, i) => i % 2 === 0);
    const bucketB = bldgPts.filter((_, i) => i % 2 === 1);

    const neonStrips: Array<{ x: number; z: number; h: number; colIdx: number }> = [];
    const spires: Array<{ x: number; z: number; baseH: number; spireH: number }> = [];

    const spawnTowerBucket = (pts: typeof bldgPts, facIdx: number) => {
      if (pts.length === 0) return;
      const f = facades[facIdx];
      const sideMat = track(
        new THREE.MeshStandardMaterial({
          map: f.map,
          emissiveMap: f.emissiveMap,
          emissive: new THREE.Color('#FFFFFF'),
          emissiveIntensity: 1.18,
          roughness: 0.24,
          metalness: 0.58,
        }),
      );
      const inst = new THREE.InstancedMesh(bGeo, [sideMat, sideMat, roofMat, roofMat, sideMat, sideMat], pts.length);
      const c = new THREE.Color();
      pts.forEach((p, idx) => {
        const w = 14 + rand() * 22;
        const d = 14 + rand() * 22;
        const h = 30 + rand() * 102;
        const yaw = Math.floor(rand() * 4) * (Math.PI / 2);
        dummy.position.set(p.x, h * 0.5 - 0.05, p.z);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(w, h, d);
        dummy.updateMatrix();
        inst.setMatrixAt(idx, dummy.matrix);
        c.setHSL(0.58 + (rand() - 0.5) * 0.08, 0.22, 0.85 + rand() * 0.15);
        inst.setColorAt(idx, c);

        // Glowing vertical neon corner accent strips on ~48% of towers
        if (rand() < 0.48) {
          const sx = rand() > 0.5 ? 1 : -1;
          const sz = rand() > 0.5 ? 1 : -1;
          const cs = Math.cos(yaw);
          const sn = Math.sin(yaw);
          const lx = sx * (w * 0.5 + 0.12);
          const lz = sz * (d * 0.5 + 0.12);
          neonStrips.push({
            x: p.x + lx * cs + lz * sn,
            z: p.z - lx * sn + lz * cs,
            h: h * (0.72 + rand() * 0.26),
            colIdx: Math.floor(rand() * 4),
          });
        }
        // Rooftop antenna spires & blinking beacons on tall skyscrapers
        if (h > 68 && rand() < 0.65) {
          spires.push({ x: p.x, z: p.z, baseH: h, spireH: 10 + rand() * 18 });
        }
      });
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      inst.computeBoundingSphere();
      group.add(inst);
    };
    spawnTowerBucket(bucketA, 0);
    spawnTowerBucket(bucketB, 1);

    if (neonStrips.length > 0) {
      const stripGeo = track(new THREE.BoxGeometry(0.48, 1, 0.48));
      const stripMat = track(
        new THREE.MeshBasicMaterial({ color: '#FFFFFF', toneMapped: false }),
      );
      const stripInst = new THREE.InstancedMesh(stripGeo, stripMat, neonStrips.length);
      const stripCols = [
        new THREE.Color(0.28, 1.45, 2.2),
        new THREE.Color(2.2, 0.28, 0.68),
        new THREE.Color(2.1, 1.25, 0.22),
        new THREE.Color(1.25, 0.45, 2.2),
      ];
      neonStrips.forEach((st, idx) => {
        dummy.position.set(st.x, st.h * 0.5, st.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, st.h, 1);
        dummy.updateMatrix();
        stripInst.setMatrixAt(idx, dummy.matrix);
        stripInst.setColorAt(idx, stripCols[st.colIdx]);
      });
      stripInst.instanceMatrix.needsUpdate = true;
      if (stripInst.instanceColor) stripInst.instanceColor.needsUpdate = true;
      stripInst.computeBoundingSphere();
      group.add(stripInst);
    }

    if (spires.length > 0) {
      const spireGeo = track(new THREE.CylinderGeometry(0.08, 0.28, 1, 6));
      const spireInst = new THREE.InstancedMesh(spireGeo, pillarMat, spires.length);
      const beaconGeo = track(new THREE.SphereGeometry(0.48, 8, 6));
      const beaconMat = track(
        new THREE.MeshStandardMaterial({
          color: '#FF3B30',
          emissive: '#FF2418',
          emissiveIntensity: 3.0,
          roughness: 0.15,
        }),
      );
      const beaconInst = new THREE.InstancedMesh(beaconGeo, beaconMat, spires.length);
      spires.forEach((sp, idx) => {
        dummy.position.set(sp.x, sp.baseH + sp.spireH * 0.5, sp.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, sp.spireH, 1);
        dummy.updateMatrix();
        spireInst.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(sp.x, sp.baseH + sp.spireH, sp.z);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        beaconInst.setMatrixAt(idx, dummy.matrix);
      });
      spireInst.instanceMatrix.needsUpdate = true;
      beaconInst.instanceMatrix.needsUpdate = true;
      spireInst.computeBoundingSphere();
      beaconInst.computeBoundingSphere();
      group.add(spireInst, beaconInst);
      updaters.push((t) => {
        const pulse = 0.5 + 0.5 * Math.sin(t * 2.8);
        beaconMat.emissiveIntensity = 1.1 + pulse * pulse * 3.4;
      });
    }

    // Iconic illuminated Tokyo Tower landmark placed safely along the forward start-straight vista
    const towerOrigin = spline.sampleAtS(24);
    let towerX = spline.centerX + towerOrigin.tx * 280;
    let towerZ = spline.centerZ + towerOrigin.tz * 280;
    const baseAng = Math.atan2(towerOrigin.tx, towerOrigin.tz);
    outerTower: for (const dist of [245, 295, 345, 390]) {
      for (let k = 0; k < 16; k++) {
        const off = (k % 2 === 0 ? 1 : -1) * Math.ceil(k / 2) * 0.18;
        const cx = towerOrigin.x + Math.sin(baseAng + off) * dist;
        const cz = towerOrigin.z + Math.cos(baseAng + off) * dist;
        if (spline.minDistanceToCenterline(cx, cz, 3) > barrierOffset + 42) {
          towerX = cx;
          towerZ = cz;
          break outerTower;
        }
      }
    }
    const ttGroup = new THREE.Group();
    ttGroup.position.set(towerX, 0, towerZ);
    const ttRed = track(
      new THREE.MeshStandardMaterial({
        color: '#E53935',
        emissive: '#FF4D2E',
        emissiveIntensity: 1.45,
        roughness: 0.35,
      }),
    );
    const ttWhite = track(
      new THREE.MeshStandardMaterial({
        color: '#F8FAFC',
        emissive: '#FFD9B3',
        emissiveIntensity: 1.15,
        roughness: 0.35,
      }),
    );
    const tiers: Array<[number, number, number, number, boolean]> = [
      [0, 34, 18, 12.5, true],
      [34, 62, 12.5, 8.6, false],
      [62, 88, 8.6, 5.8, true],
      [88, 118, 5.8, 3.6, false],
      [118, 146, 3.6, 2.0, true],
      [146, 178, 1.5, 0.35, false],
    ];
    for (const [y0, y1, r0, r1, isRed] of tiers) {
      const h = y1 - y0;
      const seg = new THREE.Mesh(
        track(new THREE.CylinderGeometry(r1, r0, h, 4, 1, true)),
        isRed ? ttRed : ttWhite,
      );
      seg.position.y = y0 + h * 0.5;
      seg.rotation.y = Math.PI * 0.25;
      ttGroup.add(seg);
      // Glowing horizontal band ring
      const ring = new THREE.Mesh(track(new THREE.BoxGeometry(r1 * 1.65, 1.4, r1 * 1.65)), isRed ? ttWhite : ttRed);
      ring.position.y = y1;
      ttGroup.add(ring);
    }
    const deckGlow = track(
      new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.85, 1.05), toneMapped: false }),
    );
    const mainDeck = new THREE.Mesh(track(new THREE.BoxGeometry(15.5, 5.2, 15.5)), deckGlow);
    mainDeck.position.y = 84;
    ttGroup.add(mainDeck);
    const topDeck = new THREE.Mesh(track(new THREE.BoxGeometry(7.2, 3.8, 7.2)), deckGlow);
    topDeck.position.y = 140;
    ttGroup.add(topDeck);
    const ttHalo = new THREE.Sprite(
      track(
        new THREE.SpriteMaterial({
          map: glowTex,
          color: '#FF7A45',
          transparent: true,
          opacity: 0.52,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      ),
    );
    ttHalo.position.y = 92;
    ttHalo.scale.set(95, 145, 1);
    ttGroup.add(ttHalo);
    group.add(ttGroup);

    // 2 sleek glowing overhead neon expressway gantry arches along back & mid straights
    const archCols = [new THREE.Color(0.25, 1.6, 2.4), new THREE.Color(2.3, 0.25, 0.72)];
    [0.34, 0.68].forEach((frac, aIdx) => {
      const sp = spline.sampleAtS(spline.totalLength * frac);
      const yaw = spline.headingFromTangent(sp.tx, sp.tz);
      const ag = new THREE.Group();
      ag.position.set(sp.x, 0, sp.z);
      ag.rotation.y = yaw;
      const aSpan = barrierOffset + 1.2;
      for (const side of [-1, 1] as const) {
        const col = new THREE.Mesh(track(new THREE.BoxGeometry(0.55, 8.2, 0.75)), pillarMat);
        col.position.set(side * aSpan, 4.1, 0);
        ag.add(col);
      }
      const beam = new THREE.Mesh(track(new THREE.BoxGeometry(aSpan * 2 + 0.8, 0.65, 0.9)), pillarMat);
      beam.position.set(0, 8.15, 0);
      ag.add(beam);
      const neonBar = new THREE.Mesh(
        track(new THREE.BoxGeometry(aSpan * 2 - 0.6, 0.22, 0.28)),
        track(new THREE.MeshBasicMaterial({ color: archCols[aIdx], toneMapped: false })),
      );
      neonBar.position.set(0, 7.72, 0);
      ag.add(neonBar);
      group.add(ag);
    });

    // Distant illuminated horizon skyline ring (eliminates empty gaps between outer towers)
    const horizonTex = track(createHorizonSkylineTexture());
    const horizonGeo = track(new THREE.CylinderGeometry(585, 585, 132, 64, 1, true));
    const horizonMat = track(
      new THREE.MeshBasicMaterial({
        map: horizonTex,
        side: THREE.BackSide,
        transparent: true,
        depthWrite: false,
        fog: true,
      }),
    );
    const horizonRing = new THREE.Mesh(horizonGeo, horizonMat);
    horizonRing.position.set(spline.centerX, 60, spline.centerZ);
    group.add(horizonRing);

    // Vibrant elevated neon roadside billboards framing corners & start straight
    const bbTex = [0, 1, 2, 3].map((v) => track(createNeonBillboardTexture(v)));
    const bbMats = bbTex.map((tex) =>
      track(
        new THREE.MeshStandardMaterial({
          map: tex,
          emissiveMap: tex,
          emissive: new THREE.Color('#FFFFFF'),
          emissiveIntensity: 1.55,
          roughness: 0.25,
        }),
      ),
    );
    const bbGeo = track(new THREE.BoxGeometry(10.5, 3.2, 0.35));
    const bbPoleGeo = track(new THREE.CylinderGeometry(0.18, 0.24, 7.4, 8));
    for (let i = 10; i < n - 10; i += 24) {
      const s = spline.samples[i];
      const bIdx = Math.floor((i - 10) / 24);
      const side = bIdx % 2 === 0 ? -1 : 1;
      const bx = s.x + s.rx * side * (barrierOffset + 4.8);
      const bz = s.z + s.rz * side * (barrierOffset + 4.8);
      const yaw = spline.headingFromTangent(s.tx, s.tz) + side * (Math.PI / 2 - 0.22);
      const bm = bbMats[bIdx % bbMats.length];
      const board = new THREE.Mesh(bbGeo, [bannerSideMat, bannerSideMat, bannerSideMat, bannerSideMat, bm, bm]);
      board.position.set(bx, 6.2, bz);
      board.rotation.y = yaw;
      group.add(board);

      const pole = new THREE.Mesh(bbPoleGeo, pillarMat);
      pole.position.set(bx, 3.7, bz);
      group.add(pole);
    }
  } else if (theme.terrainKind === 'mountain') {
    // Smooth layered alpine pines & golden-autumn maples (3 tiers, smooth shading)
    const treePts = placeSafePoints(250, barrierOffset + 11, 430, (_x, _z, y) => y < 40);
    const trunkGeo = track(new THREE.CylinderGeometry(0.28, 0.48, 3.6, 8));
    const lowerGeo = track(new THREE.ConeGeometry(2.8, 4.6, 10));
    const midGeo = track(new THREE.ConeGeometry(2.2, 4.0, 10));
    const upperGeo = track(new THREE.ConeGeometry(1.45, 3.6, 10));

    const trunkMat = track(new THREE.MeshStandardMaterial({ color: '#4B3525', roughness: 0.94 }));
    const foliageMat = track(
      new THREE.MeshStandardMaterial({
        color: '#FFFFFF',
        bumpMap: terrainDetail.bumpMap,
        bumpScale: 0.14,
        roughness: 0.86,
      }),
    );

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treePts.length);
    const lowers = new THREE.InstancedMesh(lowerGeo, foliageMat, treePts.length);
    const mids = new THREE.InstancedMesh(midGeo, foliageMat, treePts.length);
    const uppers = new THREE.InstancedMesh(upperGeo, foliageMat, treePts.length);

    const palette = ['#2B5034', '#355F3B', '#22422E', '#B3522B', '#C97B2B', '#8F3624'];
    const c = new THREE.Color();

    treePts.forEach((p, idx) => {
      const s = p.scale;
      dummy.position.set(p.x, p.y + 1.6 * s, p.z);
      dummy.rotation.set(0, p.yaw, 0);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      trunks.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(p.x, p.y + 4.4 * s, p.z);
      dummy.updateMatrix();
      lowers.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(p.x, p.y + 6.7 * s, p.z);
      dummy.rotation.set(0, p.yaw + 0.35, 0);
      dummy.updateMatrix();
      mids.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(p.x, p.y + 8.9 * s, p.z);
      dummy.rotation.set(0, p.yaw + 0.7, 0);
      dummy.updateMatrix();
      uppers.setMatrixAt(idx, dummy.matrix);

      const pick = rand() < 0.28 ? palette[3 + Math.floor(rand() * 3)] : palette[Math.floor(rand() * 3)];
      c.set(pick).offsetHSL(0, 0, (rand() - 0.5) * 0.06);
      lowers.setColorAt(idx, c);
      c.offsetHSL(0, 0.02, 0.04);
      mids.setColorAt(idx, c);
      c.offsetHSL(0, 0.03, 0.04);
      uppers.setColorAt(idx, c);
    });
    [trunks, lowers, mids, uppers].forEach((m) => {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      m.computeBoundingSphere();
      group.add(m);
    });

    const bPts = placeSafePoints(55, barrierOffset + 8, 350);
    const bGeo = track(new THREE.DodecahedronGeometry(1.9, 1));
    const bMat = track(
      new THREE.MeshStandardMaterial({
        color: '#65635E',
        bumpMap: terrainDetail.bumpMap,
        bumpScale: 0.32,
        roughness: 0.94,
      }),
    );
    const boulders = new THREE.InstancedMesh(bGeo, bMat, bPts.length);
    bPts.forEach((p, idx) => {
      dummy.position.set(p.x, p.y + p.scale * 0.65, p.z);
      dummy.rotation.set(rand(), p.yaw, rand());
      dummy.scale.set(p.scale * 1.2, p.scale * 0.78, p.scale);
      dummy.updateMatrix();
      boulders.setMatrixAt(idx, dummy.matrix);
    });
    boulders.instanceMatrix.needsUpdate = true;
    boulders.computeBoundingSphere();
    group.add(boulders);

    // Iconic vermilion Japanese Torii gate overlooking the mountain pass near start vista
    const toriiRef = spline.sampleAtS(58);
    let toriiPlaced = false;
    for (const side of [-1, 1] as const) {
      for (const lat of [barrierOffset + 22, barrierOffset + 32, barrierOffset + 44]) {
        const tx = toriiRef.x + toriiRef.rx * side * lat;
        const tz = toriiRef.z + toriiRef.rz * side * lat;
        if (spline.minDistanceToCenterline(tx, tz, 3) < barrierOffset + 18) continue;
        const ty = groundHeightAt(tx, tz);
        const tg = new THREE.Group();
        tg.position.set(tx, ty - 0.4, tz);
        tg.rotation.y = spline.headingFromTangent(toriiRef.tx, toriiRef.tz) + side * (Math.PI * 0.5 - 0.18);
        const vermilion = track(new THREE.MeshStandardMaterial({ color: '#C62828', roughness: 0.46 }));
        const darkCap = track(new THREE.MeshStandardMaterial({ color: '#1A1C20', roughness: 0.58 }));
        for (const px of [-4.2, 4.2]) {
          const pillar = new THREE.Mesh(track(new THREE.CylinderGeometry(0.46, 0.58, 12.2, 12)), vermilion);
          pillar.position.set(px, 6.1, 0);
          tg.add(pillar);
          const plinth = new THREE.Mesh(track(new THREE.CylinderGeometry(0.76, 0.88, 1.35, 10)), darkCap);
          plinth.position.set(px, 0.65, 0);
          tg.add(plinth);
        }
        const nuki = new THREE.Mesh(track(new THREE.BoxGeometry(12.4, 0.78, 0.62)), vermilion);
        nuki.position.set(0, 9.6, 0);
        tg.add(nuki);
        const kasagi = new THREE.Mesh(track(new THREE.BoxGeometry(15.2, 1.05, 1.18)), vermilion);
        kasagi.position.set(0, 12.1, 0);
        tg.add(kasagi);
        const cap = new THREE.Mesh(track(new THREE.BoxGeometry(15.8, 0.36, 1.38)), darkCap);
        cap.position.set(0, 12.75, 0);
        tg.add(cap);
        const plaque = new THREE.Mesh(track(new THREE.BoxGeometry(1.4, 1.9, 0.32)), darkCap);
        plaque.position.set(0, 10.9, 0);
        tg.add(plaque);
        group.add(tg);
        toriiPlaced = true;
        break;
      }
      if (toriiPlaced) break;
    }
  } else if (theme.terrainKind === 'harbor') {
    const contPts = placeSafePoints(54, barrierOffset + 12, 235, (_x, _z, y) => y > -0.35);
    const contGeo = track(new THREE.BoxGeometry(10.5, 3.2, 3.4));
    const contTex = track(createContainerTexture());
    const contMat = track(
      new THREE.MeshStandardMaterial({ map: contTex, color: '#FFFFFF', roughness: 0.68, metalness: 0.22 }),
    );
    const conts = new THREE.InstancedMesh(contGeo, contMat, contPts.length);
    const contColors = ['#9E3B33', '#2B4C7E', '#C48A2C', '#346657', '#58626E', '#B55B34'];
    const c = new THREE.Color();

    contPts.forEach((p, idx) => {
      const snappedYaw = Math.floor(rand() * 4) * (Math.PI / 2) + 0.2;
      const doubleH = rand() > 0.7;
      dummy.position.set(p.x, p.y + (doubleH ? 3.05 : 1.55), p.z);
      dummy.rotation.set(0, snappedYaw, 0);
      dummy.scale.set(1, doubleH ? 1.95 : 1, 1);
      dummy.updateMatrix();
      conts.setMatrixAt(idx, dummy.matrix);
      c.set(contColors[idx % contColors.length]);
      conts.setColorAt(idx, c);
    });
    conts.instanceMatrix.needsUpdate = true;
    if (conts.instanceColor) conts.instanceColor.needsUpdate = true;
    conts.computeBoundingSphere();
    group.add(conts);

    // 4 towering industrial harbor gantry cranes along the outer dock perimeter
    const craneMat = track(new THREE.MeshStandardMaterial({ color: '#C8442C', metalness: 0.45, roughness: 0.5 }));
    const craneWhite = track(new THREE.MeshStandardMaterial({ color: '#ECEEF2', metalness: 0.35, roughness: 0.52 }));
    const cranePts = placeSafePoints(4, barrierOffset + 28, 220, (_x, _z, y) => y > -0.8);
    for (const cp of cranePts) {
      const cg = new THREE.Group();
      cg.position.set(cp.x, cp.y, cp.z);
      cg.rotation.y = cp.yaw;
      for (const ox of [-5.5, 5.5]) {
        for (const oz of [-4, 4]) {
          const leg = new THREE.Mesh(track(new THREE.BoxGeometry(1.1, 32, 1.1)), craneMat);
          leg.position.set(ox, 16, oz);
          cg.add(leg);
        }
      }
      const boom = new THREE.Mesh(track(new THREE.BoxGeometry(44, 1.8, 3.2)), craneWhite);
      boom.position.set(6, 28, 0);
      boom.rotation.z = 0.08;
      cg.add(boom);
      const top = new THREE.Mesh(track(new THREE.BoxGeometry(12, 1.4, 8.8)), craneMat);
      top.position.set(0, 32, 0);
      cg.add(top);
      group.add(cg);
    }

    const palmPts = placeSafePoints(88, barrierOffset + 9, 255, (_x, _z, y) => y > -0.5);
    const pTrunkGeo = track(new THREE.CylinderGeometry(0.18, 0.36, 7.2, 8));
    const pCrownGeo = track(new THREE.ConeGeometry(3.0, 2.2, 9));
    const pTrunkMat = track(new THREE.MeshStandardMaterial({ color: '#7D6349', roughness: 0.92 }));
    const pCrownMat = track(
      new THREE.MeshStandardMaterial({
        color: '#FFFFFF',
        bumpMap: terrainDetail.bumpMap,
        bumpScale: 0.12,
        roughness: 0.78,
      }),
    );
    const pTrunks = new THREE.InstancedMesh(pTrunkGeo, pTrunkMat, palmPts.length);
    const pCrowns = new THREE.InstancedMesh(pCrownGeo, pCrownMat, palmPts.length);
    const pCrownsTop = new THREE.InstancedMesh(pCrownGeo, pCrownMat, palmPts.length);

    palmPts.forEach((p, idx) => {
      const s = p.scale;
      const tilt = (rand() - 0.5) * 0.14;
      dummy.position.set(p.x, p.y + 3.4 * s, p.z);
      dummy.rotation.set(tilt, p.yaw, -tilt * 0.7);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      pTrunks.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(p.x + Math.sin(-tilt * 0.7) * 3.0 * s, p.y + 7.1 * s, p.z + Math.sin(tilt) * 3.0 * s);
      dummy.rotation.set(tilt, p.yaw, 0);
      dummy.scale.set(s, s * 0.9, s);
      dummy.updateMatrix();
      pCrowns.setMatrixAt(idx, dummy.matrix);

      dummy.position.y += 1.0 * s;
      dummy.rotation.y += 0.45;
      dummy.scale.set(s * 0.68, s * 0.75, s * 0.68);
      dummy.updateMatrix();
      pCrownsTop.setMatrixAt(idx, dummy.matrix);

      c.set('#3E7B47').offsetHSL((rand() - 0.5) * 0.04, 0, (rand() - 0.5) * 0.07);
      pCrowns.setColorAt(idx, c);
      c.offsetHSL(0, 0.04, 0.07);
      pCrownsTop.setColorAt(idx, c);
    });
    [pTrunks, pCrowns, pCrownsTop].forEach((m) => {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      m.computeBoundingSphere();
      group.add(m);
    });

    // Sleek white cable-stayed suspension bridge spanning the outer harbor bay
    const brg = new THREE.Group();
    const brgX = spline.centerX + startSample.tx * 345;
    const brgZ = spline.centerZ + startSample.tz * 345;
    brg.position.set(brgX, -1.5, brgZ);
    brg.rotation.y = startYaw;
    const brgWhite = track(new THREE.MeshStandardMaterial({ color: '#F1F5F9', roughness: 0.36, metalness: 0.28 }));
    const brgCable = track(new THREE.MeshStandardMaterial({ color: '#CBD5E1', roughness: 0.3, metalness: 0.72 }));
    const deck = new THREE.Mesh(track(new THREE.BoxGeometry(390, 2.8, 13)), brgWhite);
    deck.position.set(0, 22, 0);
    brg.add(deck);
    const cableGeo = track(new THREE.CylinderGeometry(0.16, 0.16, 1, 5));
    for (const px of [-86, 86]) {
      for (const pz of [-5.8, 5.8]) {
        const leg = new THREE.Mesh(track(new THREE.BoxGeometry(3.2, 82, 2.8)), brgWhite);
        leg.position.set(px, 41, pz * 0.68);
        leg.rotation.x = pz > 0 ? 0.05 : -0.05;
        brg.add(leg);
      }
      for (const cy of [20, 48, 76]) {
        const cross = new THREE.Mesh(track(new THREE.BoxGeometry(2.8, 2.2, cy > 60 ? 5.8 : 10.5)), brgWhite);
        cross.position.set(px, cy, 0);
        brg.add(cross);
      }
      // Angled stay cables fanning from pylon top to deck
      for (let k = 1; k <= 6; k++) {
        for (const dir of [-1, 1] as const) {
          const ax = px + dir * k * 14.5;
          const topY = 74 - k * 2.2;
          const dx = ax - px;
          const dy = 22.8 - topY;
          const len = Math.hypot(dx, dy);
          for (const pz of [-4.8, 4.8]) {
            const cab = new THREE.Mesh(cableGeo, brgCable);
            cab.position.set((px + ax) * 0.5, (topY + 22.8) * 0.5, pz);
            cab.scale.set(1, len, 1);
            cab.rotation.z = Math.atan2(dx, -dy);
            brg.add(cab);
          }
        }
      }
    }
    const brgLightMat = track(
      new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.85, 1.25), toneMapped: false }),
    );
    const brgStrip = new THREE.Mesh(track(new THREE.BoxGeometry(386, 0.45, 0.45)), brgLightMat);
    brgStrip.position.set(0, 23.6, 6.4);
    brg.add(brgStrip);
    group.add(brg);
  } else {
    // Smooth-shaded stratified sandstone canyon boulders & dramatic dusk floodlight masts
    const rockPts = placeSafePoints(135, barrierOffset + 10, 430);
    const rockGeo = track(new THREE.DodecahedronGeometry(3.2, 2));
    const rockMat = track(
      new THREE.MeshStandardMaterial({
        color: '#FFFFFF',
        map: terrainDetail.map,
        bumpMap: terrainDetail.bumpMap,
        bumpScale: 0.48,
        roughness: 0.92,
      }),
    );
    const rocks = new THREE.InstancedMesh(rockGeo, rockMat, rockPts.length);
    const rockPalette = ['#8F4B32', '#733828', '#A85E3D', '#633329'];
    const c = new THREE.Color();

    rockPts.forEach((p, idx) => {
      const sx = p.scale * (0.9 + rand() * 1.4);
      const sy = p.scale * (0.65 + rand() * 1.1);
      const sz = p.scale * (0.9 + rand() * 1.4);
      dummy.position.set(p.x, p.y + sy * 1.45, p.z);
      dummy.rotation.set(rand() * 0.6, p.yaw, rand() * 0.6);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      rocks.setMatrixAt(idx, dummy.matrix);
      c.set(rockPalette[idx % rockPalette.length]).offsetHSL(0, 0, (rand() - 0.5) * 0.05);
      rocks.setColorAt(idx, c);
    });
    rocks.instanceMatrix.needsUpdate = true;
    if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
    rocks.computeBoundingSphere();
    group.add(rocks);

    // 6 tall motorsport dusk floodlight masts around sharpest outer corners
    const bankGlowMat = track(
      new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 2.05, 1.55), toneMapped: false }),
    );
    const mastHaloMat = track(
      new THREE.SpriteMaterial({
        map: glowTex,
        color: '#FFD7A3',
        transparent: true,
        opacity: 0.44,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    const mastStride = Math.max(12, Math.floor(n / 6));
    let mastCount = 0;
    for (let i = 16; i < n && mastCount < 6; i += mastStride) {
      const s = spline.samples[i];
      const side: -1 | 1 = s.curvature >= 0 ? -1 : 1;
      const mx = s.x + s.rx * side * (barrierOffset + 6.5);
      const mz = s.z + s.rz * side * (barrierOffset + 6.5);
      if (spline.minDistanceToCenterline(mx, mz, 3) < barrierOffset + 4.5) continue;
      const my = groundHeightAt(mx, mz);
      const mg = new THREE.Group();
      mg.position.set(mx, my, mz);
      mg.rotation.y = spline.headingFromTangent(s.tx, s.tz) + side * (Math.PI * 0.5);
      const mast = new THREE.Mesh(track(new THREE.CylinderGeometry(0.18, 0.34, 17.5, 8)), pillarMat);
      mast.position.y = 8.75;
      mg.add(mast);
      const housing = new THREE.Mesh(track(new THREE.BoxGeometry(5.2, 1.4, 0.55)), pillarMat);
      housing.position.set(0, 17.6, -0.2);
      housing.rotation.x = 0.42;
      mg.add(housing);
      const bank = new THREE.Mesh(track(new THREE.BoxGeometry(4.7, 0.95, 0.14)), bankGlowMat);
      bank.position.set(0, 17.45, -0.5);
      bank.rotation.x = 0.42;
      mg.add(bank);
      const halo = new THREE.Sprite(mastHaloMat);
      halo.position.set(0, 17.4, -0.9);
      halo.scale.set(11, 7.5, 1);
      mg.add(halo);
      group.add(mg);
      mastCount++;
    }
  }

  return {
    group,
    startLampMaterials,
    clippingMaterials,
    update: updaters.length > 0 ? (t: number, car?: TrackCarLightState) => updaters.forEach((fn) => fn(t, car)) : undefined,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
