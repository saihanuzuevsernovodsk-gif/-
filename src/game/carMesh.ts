import * as THREE from 'three';
import { getRimColor, getUnderglow } from './catalog';
import {
  createBrakeRotorTexture,
  createCarbonFiberTextures,
  createContactShadowTexture,
  createGrilleMeshTexture,
  createHeadlightBeamTexture,
  createIntercoolerTexture,
  createLicensePlateTexture,
  createLightGlowTexture,
  createMetallicFlakeBumpTexture,
  createUnderglowTexture,
} from './textures';
import type { CarSpec, CarTuning, PaintFinish, RimStyle, SpoilerStyle } from './types';

export interface BuiltCarRig {
  root: THREE.Group; // world position (y = 0) & heading rotation.y
  body: THREE.Group; // suspension pitch/roll/heave pivot
  frontLeftPivot: THREE.Group;
  frontRightPivot: THREE.Group;
  wheels: THREE.Group[]; // 4 spinning wheel assemblies (FL, FR, RL, RR)
  tailLightMat: THREE.MeshStandardMaterial;
  flames: THREE.Mesh[];
  hoodCamOffset: { y: number; z: number };
  tailOffsets: { x: number; y: number; z: number };
  updateVisuals: (params: {
    steerVisual: number;
    wheelSpin: number;
    roll: number;
    pitch: number;
    braking: boolean;
    drifting: boolean;
    boosting: boolean;
    backfire: number;
    time: number;
  }) => void;
  setPaint: (paint: PaintFinish) => void;
  setTuning: (tuning: CarTuning) => void;
  setRideDrop: (drop: number) => void;
  setNightMode: (isNight: boolean) => void;
  dispose: () => void;
}

// --- Shared cached procedural textures (created once, shared across all car instances) ---
interface SharedCarAssets {
  shadowTex: THREE.Texture;
  flakeBumpTex: THREE.Texture;
  carbonMap: THREE.Texture;
  carbonBump: THREE.Texture;
  grilleTex: THREE.Texture;
  intercoolerTex: THREE.Texture;
  rotorTex: THREE.Texture;
  glowTex: THREE.Texture;
  beamTex: THREE.Texture;
  underglowTex: THREE.Texture;
  plates: Map<string, THREE.Texture>;
}

let sharedAssets: SharedCarAssets | null = null;
function getSharedAssets(): SharedCarAssets {
  if (!sharedAssets) {
    const carbon = createCarbonFiberTextures();
    sharedAssets = {
      shadowTex: createContactShadowTexture(),
      flakeBumpTex: createMetallicFlakeBumpTexture(),
      carbonMap: carbon.map,
      carbonBump: carbon.bumpMap,
      grilleTex: createGrilleMeshTexture(),
      intercoolerTex: createIntercoolerTexture(),
      rotorTex: createBrakeRotorTexture(),
      glowTex: createLightGlowTexture(),
      beamTex: createHeadlightBeamTexture(),
      underglowTex: createUnderglowTexture(),
      plates: new Map(),
    };
  }
  return sharedAssets;
}

function getPlateTexture(text: string, style: 'jp' | 'eu'): THREE.Texture {
  const assets = getSharedAssets();
  const key = `${style}:${text}`;
  let tex = assets.plates.get(key);
  if (!tex) {
    tex = createLicensePlateTexture(text, style);
    assets.plates.set(key, tex);
  }
  return tex;
}

// --- Parametric blueprint per real car ---
interface ProfileStation {
  z: number; // rear (+Z) to front (-Z)
  halfW: number; // body half width at mid-flank
  sillY: number; // bottom height
  beltY: number; // shoulder/beltline height
  crownY: number; // center deck/hood crown above beltY
  bulge?: number; // extra power dome at centerline (hood)
  tuck?: number; // rocker inward tuck
}

interface CabinSpec {
  rearBaseZ: number;
  rearBaseW: number;
  rearRoofZ: number;
  rearRoofW: number;
  rearRoofY: number;
  frontRoofZ: number;
  frontRoofW: number;
  frontRoofY: number;
  frontBaseZ: number;
  frontBaseW: number;
  roofCrown: number;
  cPillarWidth: number;
  doubleBubble?: boolean;
  rearGlassBow?: number;
}

interface CarBlueprint {
  stations: ProfileStation[];
  frontZ: number;
  rearZ: number;
  archR: number;
  wheelR: number;
  frontWheelW: number;
  rearWheelW: number;
  frontFlare: number;
  rearFlare: number;
  bodyHalfW: number;
  cabin: CabinSpec;
  rearZEnd: number;
  frontZEnd: number;
  hoodY: number;
  trunkY: number;
  twoTonePanda?: boolean;
  exhaustOffsets: number[];
  exhaustRadius: number;
}

function getBlueprint(style: CarSpec['bodyStyle']): CarBlueprint {
  switch (style) {
    case 'supra': // Toyota Supra MK4 (A80) — wide voluptuous haunches, long low tapered nose
      return {
        stations: [
          { z: 2.24, halfW: 0.66, sillY: 0.25, beltY: 0.68, crownY: 0.04, tuck: 0.09 },
          { z: 2.16, halfW: 0.84, sillY: 0.21, beltY: 0.77, crownY: 0.06 },
          { z: 1.98, halfW: 0.94, sillY: 0.19, beltY: 0.82, crownY: 0.07 },
          { z: 1.38, halfW: 0.985, sillY: 0.18, beltY: 0.85, crownY: 0.07 },
          { z: 0.65, halfW: 0.935, sillY: 0.175, beltY: 0.81, crownY: 0.06 },
          { z: -0.25, halfW: 0.925, sillY: 0.17, beltY: 0.79, crownY: 0.06 },
          { z: -0.92, halfW: 0.94, sillY: 0.17, beltY: 0.78, crownY: 0.07, bulge: 0.03 },
          { z: -1.42, halfW: 0.945, sillY: 0.17, beltY: 0.71, crownY: 0.07, bulge: 0.035 },
          { z: -1.94, halfW: 0.87, sillY: 0.175, beltY: 0.59, crownY: 0.06, bulge: 0.015 },
          { z: -2.18, halfW: 0.74, sillY: 0.19, beltY: 0.5, crownY: 0.045 },
          { z: -2.28, halfW: 0.54, sillY: 0.24, beltY: 0.42, crownY: 0.03, tuck: 0.08 },
        ],
        frontZ: -1.34,
        rearZ: 1.28,
        archR: 0.415,
        wheelR: 0.345,
        frontWheelW: 0.27,
        rearWheelW: 0.31,
        frontFlare: 0.05,
        rearFlare: 0.095,
        bodyHalfW: 0.95,
        rearZEnd: 2.24,
        frontZEnd: -2.28,
        hoodY: 0.76,
        trunkY: 0.87,
        exhaustOffsets: [-0.52, 0.52],
        exhaustRadius: 0.066,
        cabin: {
          rearBaseZ: 1.66,
          rearBaseW: 0.78,
          rearRoofZ: 0.72,
          rearRoofW: 0.57,
          rearRoofY: 1.19,
          frontRoofZ: -0.18,
          frontRoofW: 0.56,
          frontRoofY: 1.18,
          frontBaseZ: -0.98,
          frontBaseW: 0.78,
          roofCrown: 0.055,
          cPillarWidth: 0.22,
          rearGlassBow: 0.1,
        },
      };

    case 'm3e46': // BMW M3 E46 — crisp German coupe, sculpted power-dome hood, wide stance
      return {
        stations: [
          { z: 2.22, halfW: 0.68, sillY: 0.24, beltY: 0.73, crownY: 0.035, tuck: 0.08 },
          { z: 2.13, halfW: 0.86, sillY: 0.2, beltY: 0.83, crownY: 0.045 },
          { z: 1.92, halfW: 0.92, sillY: 0.185, beltY: 0.86, crownY: 0.05 },
          { z: 1.38, halfW: 0.955, sillY: 0.18, beltY: 0.865, crownY: 0.05 },
          { z: 0.55, halfW: 0.915, sillY: 0.175, beltY: 0.84, crownY: 0.045 },
          { z: -0.35, halfW: 0.915, sillY: 0.175, beltY: 0.83, crownY: 0.045 },
          { z: -0.95, halfW: 0.925, sillY: 0.175, beltY: 0.815, crownY: 0.05, bulge: 0.052 },
          { z: -1.42, halfW: 0.93, sillY: 0.175, beltY: 0.76, crownY: 0.05, bulge: 0.05 },
          { z: -1.94, halfW: 0.87, sillY: 0.18, beltY: 0.66, crownY: 0.04, bulge: 0.02 },
          { z: -2.14, halfW: 0.79, sillY: 0.195, beltY: 0.6, crownY: 0.035 },
          { z: -2.23, halfW: 0.64, sillY: 0.24, beltY: 0.52, crownY: 0.025, tuck: 0.07 },
        ],
        frontZ: -1.39,
        rearZ: 1.37,
        archR: 0.415,
        wheelR: 0.345,
        frontWheelW: 0.265,
        rearWheelW: 0.295,
        frontFlare: 0.06,
        rearFlare: 0.08,
        bodyHalfW: 0.92,
        rearZEnd: 2.22,
        frontZEnd: -2.23,
        hoodY: 0.8,
        trunkY: 0.9,
        exhaustOffsets: [-0.34, -0.19, 0.19, 0.34], // signature quad center-grouped M3 tips
        exhaustRadius: 0.048,
        cabin: {
          rearBaseZ: 1.56,
          rearBaseW: 0.79,
          rearRoofZ: 0.84,
          rearRoofW: 0.61,
          rearRoofY: 1.26,
          frontRoofZ: -0.16,
          frontRoofW: 0.59,
          frontRoofY: 1.25,
          frontBaseZ: -0.94,
          frontBaseW: 0.78,
          roofCrown: 0.05,
          cPillarWidth: 0.24,
          rearGlassBow: 0.06,
        },
      };

    case 'rx7': // Mazda RX-7 FD3S — ultra-low organic curves, double-bubble roof, coke-bottle waist
      return {
        stations: [
          { z: 2.16, halfW: 0.64, sillY: 0.24, beltY: 0.64, crownY: 0.045, tuck: 0.09 },
          { z: 2.08, halfW: 0.82, sillY: 0.195, beltY: 0.73, crownY: 0.06 },
          { z: 1.88, halfW: 0.92, sillY: 0.18, beltY: 0.79, crownY: 0.065 },
          { z: 1.28, halfW: 0.96, sillY: 0.175, beltY: 0.81, crownY: 0.06 },
          { z: 0.55, halfW: 0.895, sillY: 0.17, beltY: 0.76, crownY: 0.05 },
          { z: -0.3, halfW: 0.89, sillY: 0.17, beltY: 0.75, crownY: 0.05 },
          { z: -0.9, halfW: 0.92, sillY: 0.17, beltY: 0.74, crownY: 0.05, bulge: -0.012 },
          { z: -1.36, halfW: 0.935, sillY: 0.17, beltY: 0.69, crownY: 0.055, bulge: -0.01 },
          { z: -1.86, halfW: 0.85, sillY: 0.175, beltY: 0.57, crownY: 0.05 },
          { z: -2.08, halfW: 0.72, sillY: 0.19, beltY: 0.48, crownY: 0.04 },
          { z: -2.18, halfW: 0.52, sillY: 0.23, beltY: 0.4, crownY: 0.028, tuck: 0.08 },
        ],
        frontZ: -1.26,
        rearZ: 1.22,
        archR: 0.41,
        wheelR: 0.34,
        frontWheelW: 0.265,
        rearWheelW: 0.295,
        frontFlare: 0.06,
        rearFlare: 0.085,
        bodyHalfW: 0.92,
        rearZEnd: 2.16,
        frontZEnd: -2.18,
        hoodY: 0.72,
        trunkY: 0.83,
        exhaustOffsets: [-0.52],
        exhaustRadius: 0.072,
        cabin: {
          rearBaseZ: 1.64,
          rearBaseW: 0.74,
          rearRoofZ: 0.68,
          rearRoofW: 0.55,
          rearRoofY: 1.15,
          frontRoofZ: -0.18,
          frontRoofW: 0.54,
          frontRoofY: 1.14,
          frontBaseZ: -0.96,
          frontBaseW: 0.74,
          roofCrown: 0.048,
          cPillarWidth: 0.18,
          doubleBubble: true,
          rearGlassBow: 0.11,
        },
      };

    case 's15': // Nissan Silvia S15 Spec-R — razor-sharp low JDM coupe
      return {
        stations: [
          { z: 2.22, halfW: 0.66, sillY: 0.24, beltY: 0.69, crownY: 0.035, tuck: 0.08 },
          { z: 2.13, halfW: 0.84, sillY: 0.195, beltY: 0.79, crownY: 0.048 },
          { z: 1.92, halfW: 0.91, sillY: 0.18, beltY: 0.83, crownY: 0.05 },
          { z: 1.32, halfW: 0.94, sillY: 0.175, beltY: 0.835, crownY: 0.05 },
          { z: 0.52, halfW: 0.9, sillY: 0.17, beltY: 0.8, crownY: 0.045 },
          { z: -0.35, halfW: 0.895, sillY: 0.17, beltY: 0.785, crownY: 0.045 },
          { z: -0.95, halfW: 0.91, sillY: 0.17, beltY: 0.77, crownY: 0.05, bulge: 0.025 },
          { z: -1.4, halfW: 0.915, sillY: 0.17, beltY: 0.71, crownY: 0.05, bulge: 0.022 },
          { z: -1.94, halfW: 0.85, sillY: 0.175, beltY: 0.6, crownY: 0.04 },
          { z: -2.14, halfW: 0.75, sillY: 0.19, beltY: 0.53, crownY: 0.03 },
          { z: -2.23, halfW: 0.58, sillY: 0.23, beltY: 0.45, crownY: 0.024, tuck: 0.07 },
        ],
        frontZ: -1.32,
        rearZ: 1.28,
        archR: 0.415,
        wheelR: 0.34,
        frontWheelW: 0.26,
        rearWheelW: 0.29,
        frontFlare: 0.055,
        rearFlare: 0.075,
        bodyHalfW: 0.91,
        rearZEnd: 2.22,
        frontZEnd: -2.23,
        hoodY: 0.74,
        trunkY: 0.87,
        exhaustOffsets: [-0.52],
        exhaustRadius: 0.07,
        cabin: {
          rearBaseZ: 1.56,
          rearBaseW: 0.76,
          rearRoofZ: 0.76,
          rearRoofW: 0.57,
          rearRoofY: 1.19,
          frontRoofZ: -0.18,
          frontRoofW: 0.56,
          frontRoofY: 1.18,
          frontBaseZ: -0.96,
          frontBaseW: 0.76,
          roofCrown: 0.048,
          cPillarWidth: 0.2,
          rearGlassBow: 0.07,
        },
      };

    case 'ae86': // Toyota AE86 Sprinter Trueno — crisp 80s fastback wedge, panda two-tone, pop-ups
      return {
        stations: [
          { z: 2.12, halfW: 0.72, sillY: 0.25, beltY: 0.69, crownY: 0.02, tuck: 0.06 },
          { z: 2.04, halfW: 0.83, sillY: 0.21, beltY: 0.78, crownY: 0.03 },
          { z: 1.84, halfW: 0.87, sillY: 0.195, beltY: 0.81, crownY: 0.03 },
          { z: 1.26, halfW: 0.89, sillY: 0.19, beltY: 0.815, crownY: 0.03 },
          { z: 0.48, halfW: 0.875, sillY: 0.19, beltY: 0.805, crownY: 0.028 },
          { z: -0.35, halfW: 0.87, sillY: 0.19, beltY: 0.79, crownY: 0.028 },
          { z: -0.92, halfW: 0.87, sillY: 0.19, beltY: 0.77, crownY: 0.03 },
          { z: -1.35, halfW: 0.865, sillY: 0.19, beltY: 0.72, crownY: 0.028 },
          { z: -1.86, halfW: 0.835, sillY: 0.195, beltY: 0.63, crownY: 0.022 },
          { z: -2.06, halfW: 0.79, sillY: 0.21, beltY: 0.56, crownY: 0.018 },
          { z: -2.14, halfW: 0.68, sillY: 0.25, beltY: 0.46, crownY: 0.015, tuck: 0.06 },
        ],
        frontZ: -1.24,
        rearZ: 1.2,
        archR: 0.395,
        wheelR: 0.325,
        frontWheelW: 0.24,
        rearWheelW: 0.255,
        frontFlare: 0.04,
        rearFlare: 0.045,
        bodyHalfW: 0.87,
        rearZEnd: 2.12,
        frontZEnd: -2.14,
        hoodY: 0.73,
        trunkY: 0.83,
        twoTonePanda: true,
        exhaustOffsets: [-0.48],
        exhaustRadius: 0.056,
        cabin: {
          rearBaseZ: 1.88,
          rearBaseW: 0.77,
          rearRoofZ: 0.96,
          rearRoofW: 0.61,
          rearRoofY: 1.24,
          frontRoofZ: -0.14,
          frontRoofW: 0.6,
          frontRoofY: 1.23,
          frontBaseZ: -0.88,
          frontBaseW: 0.76,
          roofCrown: 0.035,
          cPillarWidth: 0.19,
          rearGlassBow: 0.025,
        },
      };

    case 'gtr': // Nissan Skyline GT-R R34 — muscular planted JDM icon, squared fenders, tall rear deck
    default:
      return {
        stations: [
          { z: 2.28, halfW: 0.72, sillY: 0.24, beltY: 0.75, crownY: 0.032, tuck: 0.07 },
          { z: 2.19, halfW: 0.89, sillY: 0.2, beltY: 0.86, crownY: 0.042 },
          { z: 1.98, halfW: 0.945, sillY: 0.185, beltY: 0.885, crownY: 0.045 },
          { z: 1.38, halfW: 0.985, sillY: 0.18, beltY: 0.89, crownY: 0.045 },
          { z: 0.56, halfW: 0.935, sillY: 0.175, beltY: 0.86, crownY: 0.04 },
          { z: -0.34, halfW: 0.93, sillY: 0.175, beltY: 0.845, crownY: 0.04 },
          { z: -0.96, halfW: 0.94, sillY: 0.175, beltY: 0.83, crownY: 0.045, bulge: 0.024 },
          { z: -1.44, halfW: 0.955, sillY: 0.175, beltY: 0.785, crownY: 0.045, bulge: 0.022 },
          { z: -1.98, halfW: 0.9, sillY: 0.18, beltY: 0.7, crownY: 0.038 },
          { z: -2.2, halfW: 0.83, sillY: 0.195, beltY: 0.64, crownY: 0.03 },
          { z: -2.3, halfW: 0.69, sillY: 0.24, beltY: 0.55, crownY: 0.022, tuck: 0.06 },
        ],
        frontZ: -1.36,
        rearZ: 1.34,
        archR: 0.42,
        wheelR: 0.35,
        frontWheelW: 0.275,
        rearWheelW: 0.3,
        frontFlare: 0.065,
        rearFlare: 0.085,
        bodyHalfW: 0.94,
        rearZEnd: 2.28,
        frontZEnd: -2.3,
        hoodY: 0.81,
        trunkY: 0.92,
        exhaustOffsets: [-0.52],
        exhaustRadius: 0.072,
        cabin: {
          rearBaseZ: 1.56,
          rearBaseW: 0.8,
          rearRoofZ: 0.86,
          rearRoofW: 0.62,
          rearRoofY: 1.27,
          frontRoofZ: -0.14,
          frontRoofW: 0.61,
          frontRoofY: 1.26,
          frontBaseZ: -0.96,
          frontBaseW: 0.8,
          roofCrown: 0.042,
          cPillarWidth: 0.25,
          rearGlassBow: 0.045,
        },
      };
  }
}

/** Smoothly samples the station table at an arbitrary z (stations ordered rear +Z -> front -Z). */
function sampleStation(bp: CarBlueprint, z: number): ProfileStation {
  const st = bp.stations;
  if (z >= st[0].z) return st[0];
  if (z <= st[st.length - 1].z) return st[st.length - 1];
  let idx = 0;
  for (let i = 0; i < st.length - 1; i++) {
    if (z <= st[i].z && z >= st[i + 1].z) {
      idx = i;
      break;
    }
  }
  const a = st[idx];
  const b = st[idx + 1];
  const rawT = (a.z - z) / Math.max(0.0001, a.z - b.z);
  const t = rawT * rawT * (3 - 2 * rawT); // smoothstep for soft automotive shoulder transitions
  const lerp = (u: number, v: number) => u + (v - u) * t;
  return {
    z,
    halfW: lerp(a.halfW, b.halfW),
    sillY: lerp(a.sillY, b.sillY),
    beltY: lerp(a.beltY, b.beltY),
    crownY: lerp(a.crownY, b.crownY),
    bulge: lerp(a.bulge ?? 0, b.bulge ?? 0),
    tuck: lerp(a.tuck ?? 0.055, b.tuck ?? 0.055),
  };
}

function buildSampleZs(bp: CarBlueprint): number[] {
  const zSet: number[] = [];
  for (const s of bp.stations) zSet.push(s.z);
  // Add intermediate stations for silky longitudinal reflections
  for (let i = 0; i < bp.stations.length - 1; i++) {
    zSet.push((bp.stations[i].z + bp.stations[i + 1].z) * 0.5);
  }
  // Dense stations through both wheel arches for crisp circular cutouts
  for (const axleZ of [bp.rearZ, bp.frontZ]) {
    const steps = 16;
    zSet.push(axleZ + bp.archR + 0.035);
    zSet.push(axleZ - bp.archR - 0.035);
    for (let k = 0; k <= steps; k++) {
      const ang = (k / steps) * Math.PI;
      zSet.push(axleZ + Math.cos(ang) * bp.archR);
    }
  }
  // Sort descending (+Z rear -> -Z front) and deduplicate nearly-identical slices
  zSet.sort((a, b) => b - a);
  const out: number[] = [];
  for (const z of zSet) {
    if (out.length === 0 || Math.abs(out[out.length - 1] - z) > 0.012) {
      out.push(z);
    }
  }
  return out;
}

/**
 * Generates a sculpted, watertight-closed, outward-wound station-lofted car lower hull
 * with carved wheel arch cutouts, flared haunches, plan-view nose/tail taper, hood crown, and vertex AO.
 */
function buildLoftedHullGeometry(bp: CarBlueprint, bodyStyle: CarSpec['bodyStyle']): THREE.BufferGeometry {
  const zs = buildSampleZs(bp);
  const N = zs.length;
  const M = 10; // cross-section points on right half (bottom-center -> flank -> deck-center)
  const isBoxy = bodyStyle === 'ae86' || bodyStyle === 'gtr';

  const ringsR: Array<Array<[number, number, number]>> = [];
  const ringsCol: Array<Array<[number, number, number]>> = [];

  for (let i = 0; i < N; i++) {
    const z = zs[i];
    const s = sampleStation(bp, z);
    const bulge = s.bulge ?? 0;
    const tuck = s.tuck ?? 0.055;

    // Smooth Gaussian fender flare over each axle
    const df = (z - bp.frontZ) / (bp.archR * 1.35);
    const dr = (z - bp.rearZ) / (bp.archR * 1.45);
    const flare = 1 + bp.frontFlare * Math.exp(-df * df * 1.6) + bp.rearFlare * Math.exp(-dr * dr * 1.45);
    const shoulderFlare = 1 + (flare - 1) * 0.72;

    // Exact circular wheel arch cutout height if z intersects either axle well
    let archY = -10;
    const adf = Math.abs(z - bp.frontZ);
    const adr = Math.abs(z - bp.rearZ);
    if (adf < bp.archR) {
      archY = Math.max(archY, bp.wheelR + Math.sqrt(Math.max(0, bp.archR * bp.archR - adf * adf)));
    }
    if (adr < bp.archR) {
      archY = Math.max(archY, bp.wheelR + Math.sqrt(Math.max(0, bp.archR * bp.archR - adr * adr)));
    }
    const inArch = archY > s.sillY + 0.005;
    const cutY = Math.min(archY, s.beltY - 0.045);

    const hw = s.halfW;
    const sy = s.sillY;
    const by = s.beltY;
    const cy = s.crownY;
    const h = by - sy;

    // M = 10 right-half profile points (bottom-center -> top-center)
    const pts: Array<[number, number, number]> = [
      [0, sy, z], // 0 bottom-center
      [Math.max(0.18, inArch ? hw - 0.34 : hw - tuck - 0.04), sy + 0.006, z], // 1 inner sill
      [hw * (isBoxy ? 0.98 : 0.97) * flare, sy + (isBoxy ? 0.055 : 0.075), z], // 2 outer rocker
      [hw * (isBoxy ? 0.995 : 1.005) * flare, sy + h * 0.36, z], // 3 lower flank
      [hw * (isBoxy ? 1.0 : 1.015) * flare, sy + h * 0.68, z], // 4 upper flank crease
      [hw * (isBoxy ? 0.96 : 0.955) * shoulderFlare, by - 0.042, z], // 5 shoulder bevel low
      [hw * (isBoxy ? 0.89 : 0.855) * shoulderFlare, by + cy * 0.25, z], // 6 shoulder bevel high
      [hw * 0.66, by + cy * 0.68 + bulge * 0.12, z], // 7 outer deck/hood
      [hw * 0.32, by + cy * 0.94 + bulge * 0.85, z], // 8 mid deck/hood (power dome)
      [0, by + cy + bulge, z], // 9 top-center
    ];

    if (inArch) {
      // Lift outer lower-flank points smoothly up to the circular arch cutout edge
      for (let j = 2; j <= 4; j++) {
        if (pts[j][1] < cutY) {
          pts[j][1] = cutY;
          pts[j][0] = Math.min(pts[j][0], hw * flare);
        }
      }
      // Pull vertex 1 up & in so no painted triangle slices across the open wheel well
      pts[1][0] = Math.max(0.28, hw - 0.35);
      pts[1][1] = Math.min(cutY - 0.01, Math.max(sy + 0.02, cutY * 0.72));
    }

    const cols: Array<[number, number, number]> = [];
    for (let j = 0; j < M; j++) {
      const py = pts[j][1];
      let ao = j <= 1 ? 0.42 : j === 2 ? 0.72 : j === 3 ? 0.9 : 1.0;
      if (bp.twoTonePanda) {
        // Iconic AE86 Trueno Panda two-tone: matte black lower body + crisp waist molding stripe
        const isLower = py < 0.49 && j <= 4;
        const isBeltStripe = Math.abs(py - 0.545) < 0.026 && j >= 2 && j <= 5;
        if (isLower || isBeltStripe) ao = 0.14;
      }
      cols.push([ao, ao, ao]);
    }

    ringsR.push(pts);
    ringsCol.push(cols);
  }

  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  const pushVert = (x: number, y: number, z: number, col: [number, number, number]): number => {
    const idx = positions.length / 3;
    positions.push(x, y, z);
    colors.push(col[0], col[1], col[2]);
    return idx;
  };

  // Single seamless wrap ring per station: left side (j = M-1 -> 0) sharing top center j=M-1 & bottom j=0 with right side
  // Order for one closed ring of size K = 2*M - 2:
  // Right: j = 0..M-1 (M verts); Left: j = M-2..1 (M-2 verts)
  const K = 2 * M - 2;
  const ringStart: number[] = [];
  for (let i = 0; i < N; i++) {
    ringStart.push(positions.length / 3);
    for (let j = 0; j < M; j++) {
      const p = ringsR[i][j];
      pushVert(p[0], p[1], p[2], ringsCol[i][j]);
    }
    for (let j = M - 2; j >= 1; j--) {
      const p = ringsR[i][j];
      pushVert(-p[0], p[1], p[2], ringsCol[i][j]);
    }
  }

  for (let i = 0; i < N - 1; i++) {
    const r0 = ringStart[i];
    const r1 = ringStart[i + 1];
    for (let k = 0; k < K; k++) {
      const kn = (k + 1) % K;
      const a = r0 + k;
      const b = r1 + k;
      const c = r1 + kn;
      const d = r0 + kn;
      // Verified outward CCW normal (+X right, +Y top, -X left, -Y bottom)
      indices.push(a, b, c, a, c, d);
    }
  }

  // Separate crisp-edge rear cap (i = 0, normal +Z)
  const rearRing = ringsR[0];
  const rearMidY = (rearRing[0][1] + rearRing[M - 1][1]) * 0.5;
  const rearCapCol: [number, number, number] = bp.twoTonePanda ? [0.16, 0.16, 0.16] : [0.88, 0.88, 0.88];
  const rearCenter = pushVert(0, rearMidY, rearRing[0][2], rearCapCol);
  const rearCapStart = positions.length / 3;
  for (let j = 0; j < M; j++) {
    const p = rearRing[j];
    pushVert(p[0], p[1], p[2], ringsCol[0][j]);
  }
  for (let j = M - 2; j >= 1; j--) {
    const p = rearRing[j];
    pushVert(-p[0], p[1], p[2], ringsCol[0][j]);
  }
  for (let k = 0; k < K; k++) {
    const kn = (k + 1) % K;
    indices.push(rearCenter, rearCapStart + k, rearCapStart + kn);
  }

  // Separate crisp-edge front cap (i = N - 1, normal -Z)
  const frontRing = ringsR[N - 1];
  const frontMidY = (frontRing[0][1] + frontRing[M - 1][1]) * 0.5;
  const frontCapCol: [number, number, number] = bp.twoTonePanda ? [0.16, 0.16, 0.16] : [0.9, 0.9, 0.9];
  const frontCenter = pushVert(0, frontMidY, frontRing[0][2], frontCapCol);
  const frontCapStart = positions.length / 3;
  for (let j = 0; j < M; j++) {
    const p = frontRing[j];
    pushVert(p[0], p[1], p[2], ringsCol[N - 1][j]);
  }
  for (let j = M - 2; j >= 1; j--) {
    const p = frontRing[j];
    pushVert(-p[0], p[1], p[2], ringsCol[N - 1][j]);
  }
  for (let k = 0; k < K; k++) {
    const kn = (k + 1) % K;
    indices.push(frontCenter, frontCapStart + kn, frontCapStart + k);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Creates a smoothly curved 4-corner patch (used for windshield, rear glass, side windows, roof). */
function buildCurvedPatch(
  p00: THREE.Vector3,
  p10: THREE.Vector3,
  p11: THREE.Vector3,
  p01: THREE.Vector3,
  segsU: number,
  segsV: number,
  bowFn: (u: number, v: number, target: THREE.Vector3) => void,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const top = new THREE.Vector3();
  const bot = new THREE.Vector3();
  const pt = new THREE.Vector3();

  for (let iv = 0; iv <= segsV; iv++) {
    const v = iv / segsV;
    for (let iu = 0; iu <= segsU; iu++) {
      const u = iu / segsU;
      bot.lerpVectors(p00, p10, u);
      top.lerpVectors(p01, p11, u);
      pt.lerpVectors(bot, top, v);
      bowFn(u, v, pt);
      positions.push(pt.x, pt.y, pt.z);
      uvs.push(u, v);
    }
  }
  const stride = segsU + 1;
  for (let iv = 0; iv < segsV; iv++) {
    for (let iu = 0; iu < segsU; iu++) {
      const a = iv * stride + iu;
      const b = a + 1;
      const c = a + stride + 1;
      const d = a + stride;
      indices.push(a, b, c, a, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Orients a beveled structural pillar beam cleanly between two 3D points. */
function makePillarMesh(
  start: THREE.Vector3,
  end: THREE.Vector3,
  widthX: number,
  depthZ: number,
  mat: THREE.Material,
  track: <T extends { dispose: () => void }>(x: T) => T,
): THREE.Mesh {
  const dir = new THREE.Vector3().subVectors(end, start);
  const len = dir.length();
  const geo = track(new THREE.BoxGeometry(widthX, len + 0.03, depthZ));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.copy(start).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  mesh.castShadow = true;
  return mesh;
}

/** Sculpted curved wheel-arch fender flare lip hugging the cutout semicircle. */
function makeFenderFlareGeometry(archR: number, thick: number, width: number): THREE.ExtrudeGeometry {
  const outer = archR + width;
  const inner = archR - 0.008;
  const shape = new THREE.Shape();
  const segs = 18;
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI;
    const x = Math.cos(a) * outer;
    const y = Math.sin(a) * outer;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  for (let i = segs; i >= 0; i--) {
    const a = (i / segs) * Math.PI;
    shape.lineTo(Math.cos(a) * inner, Math.sin(a) * inner);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thick,
    bevelEnabled: true,
    bevelThickness: 0.016,
    bevelSize: 0.012,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -thick * 0.5);
  geo.rotateY(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/** Rounded LatheGeometry sport tire profile (axle along X, outer radius = wheelR). */
function makeTireGeometry(wheelR: number, width: number, rimR: number): THREE.LatheGeometry {
  const hw = width * 0.5;
  const pts = [
    new THREE.Vector2(rimR - 0.004, -hw * 0.88),
    new THREE.Vector2(rimR + 0.028, -hw * 1.0),
    new THREE.Vector2(rimR + 0.068, -hw * 1.03),
    new THREE.Vector2(wheelR - 0.012, -hw * 0.94),
    new THREE.Vector2(wheelR, -hw * 0.78),
    new THREE.Vector2(wheelR, hw * 0.78),
    new THREE.Vector2(wheelR - 0.012, hw * 0.94),
    new THREE.Vector2(rimR + 0.068, hw * 1.03),
    new THREE.Vector2(rimR + 0.028, hw * 1.0),
    new THREE.Vector2(rimR - 0.004, hw * 0.88),
  ];
  const geo = new THREE.LatheGeometry(pts, 24);
  geo.rotateZ(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/** Stepped deep-dish machined aluminum rim barrel (axle along X). */
function makeRimBarrelGeometry(rimR: number, width: number): THREE.LatheGeometry {
  const hw = width * 0.5;
  const pts = [
    new THREE.Vector2(rimR - 0.018, -hw * 0.84),
    new THREE.Vector2(rimR - 0.026, -hw * 0.15),
    new THREE.Vector2(rimR - 0.012, hw * 0.48),
    new THREE.Vector2(rimR + 0.002, hw * 0.82),
    new THREE.Vector2(rimR - 0.006, hw * 0.92),
    new THREE.Vector2(rimR - 0.024, hw * 0.9),
    new THREE.Vector2(rimR - 0.028, hw * 0.55),
    new THREE.Vector2(rimR - 0.04, hw * 0.12),
    new THREE.Vector2(rimR - 0.036, -hw * 0.78),
  ];
  const geo = new THREE.LatheGeometry(pts, 24);
  // Rotate so +Y lathe becomes +X (outward side of right wheel; mirror via scale.x on left)
  geo.rotateZ(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/** Builds a 3D concave multi-spoke rim center (oriented facing +X). */
function buildRimSpokesGroup(
  style: RimStyle,
  rimR: number,
  halfW: number,
  spokeMat: THREE.Material,
  chromeMat: THREE.Material,
  darkMat: THREE.Material,
): { group: THREE.Group; disposables: THREE.BufferGeometry[] } {
  const group = new THREE.Group();
  const disposables: THREE.BufferGeometry[] = [];
  const reg = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.push(g);
    return g;
  };

  const outerX = halfW * 0.62;
  const innerX = halfW * 0.34;
  const midX = (outerX + innerX) * 0.5;
  const dishTilt = Math.atan2(outerX - innerX, rimR * 0.65);

  if (style === 'bbs') {
    // 5 pairs of crisp Y-mesh spokes (10 total)
    const spokeLen = rimR * 0.74;
    const sGeo = reg(new THREE.BoxGeometry(0.02, spokeLen, 0.019));
    for (let i = 0; i < 5; i++) {
      const baseA = (i / 5) * Math.PI * 2;
      for (const side of [-1, 1] as const) {
        const a = baseA + side * 0.17;
        const m = new THREE.Mesh(sGeo, spokeMat);
        const rMid = rimR * 0.54;
        m.position.set(midX, Math.cos(a) * rMid, Math.sin(a) * rMid);
        m.rotation.order = 'XYZ';
        m.rotation.x = a - side * 0.14;
        m.rotation.z = -dishTilt * 0.75;
        group.add(m);
      }
    }
  } else if (style === 'five') {
    // 5 aggressive sculpted Work Meister star spokes
    const spokeLen = rimR * 0.74;
    const sGeo = reg(new THREE.BoxGeometry(0.026, spokeLen, 0.058));
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const m = new THREE.Mesh(sGeo, spokeMat);
      const rMid = rimR * 0.52;
      m.position.set(midX, Math.cos(a) * rMid, Math.sin(a) * rMid);
      m.rotation.x = a;
      m.rotation.z = -dishTilt;
      group.add(m);
    }
  } else {
    // TE37: 6 iconic concave chunky racing spokes
    const spokeLen = rimR * 0.74;
    const sGeo = reg(new THREE.BoxGeometry(0.024, spokeLen, 0.044));
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const m = new THREE.Mesh(sGeo, spokeMat);
      const rMid = rimR * 0.52;
      m.position.set(midX, Math.cos(a) * rMid, Math.sin(a) * rMid);
      m.rotation.x = a;
      m.rotation.z = -dishTilt * 1.1;
      group.add(m);
    }
  }

  // Recessed center hub bell + 5 chrome lug nuts
  const hubGeo = reg(new THREE.CylinderGeometry(0.068, 0.074, 0.045, 14));
  hubGeo.rotateZ(Math.PI / 2);
  const hub = new THREE.Mesh(hubGeo, spokeMat);
  hub.position.x = innerX + 0.01;
  group.add(hub);

  const capGeo = reg(new THREE.CylinderGeometry(0.028, 0.032, 0.02, 12));
  capGeo.rotateZ(Math.PI / 2);
  const cap = new THREE.Mesh(capGeo, style === 'bbs' ? chromeMat : darkMat);
  cap.position.x = innerX + 0.036;
  group.add(cap);

  const lugGeo = reg(new THREE.CylinderGeometry(0.0085, 0.0085, 0.024, 6));
  lugGeo.rotateZ(Math.PI / 2);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.3;
    const lug = new THREE.Mesh(lugGeo, chromeMat);
    lug.position.set(innerX + 0.028, Math.cos(a) * 0.046, Math.sin(a) * 0.046);
    group.add(lug);
  }

  return { group, disposables };
}

/** Hollow thin-walled exhaust tip LatheGeometry (open toward +Z). */
function makeExhaustTipGeometry(radius: number): THREE.LatheGeometry {
  const pts = [
    new THREE.Vector2(radius * 0.8, 0),
    new THREE.Vector2(radius, 0),
    new THREE.Vector2(radius * 1.04, 0.16),
    new THREE.Vector2(radius * 0.92, 0.17),
    new THREE.Vector2(radius * 0.86, 0.02),
  ];
  const geo = new THREE.LatheGeometry(pts, 14);
  geo.rotateX(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

export function buildCarRig(
  spec: CarSpec,
  initialPaint: PaintFinish,
  initialTuning: CarTuning,
): BuiltCarRig {
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const assets = getSharedAssets();
  const bp = getBlueprint(spec.bodyStyle);
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  // --- PBR Automotive Materials ---
  const paintMat = track(
    new THREE.MeshPhysicalMaterial({
      color: initialPaint.hex,
      metalness: initialPaint.metalness,
      roughness: initialPaint.roughness,
      clearcoat: initialPaint.clearcoat,
      clearcoatRoughness: initialPaint.clearcoatRoughness,
      bumpMap: assets.flakeBumpTex,
      bumpScale: 0.0014,
      iridescence: initialPaint.iridescence ?? 0,
      iridescenceIOR: 1.35,
      iridescenceThicknessMinimum: 180,
      iridescenceThicknessMaximum: 420,
      envMapIntensity: 1.75,
    }),
  );

  // Dedicated hull material enabling smooth vertex AO & AE86 Panda two-tone
  const hullPaintMat = track(paintMat.clone());
  hullPaintMat.vertexColors = true;

  const carbonMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#222730',
      map: assets.carbonMap,
      bumpMap: assets.carbonBump,
      bumpScale: 0.008,
      metalness: 0.28,
      roughness: 0.34,
      clearcoat: 0.65,
      clearcoatRoughness: 0.18,
    }),
  );

  const matteTrimMat = track(
    new THREE.MeshStandardMaterial({
      color: '#14171D',
      metalness: 0.1,
      roughness: 0.86,
    }),
  );

  const interiorMat = track(
    new THREE.MeshStandardMaterial({
      color: '#191D24',
      metalness: 0.04,
      roughness: 0.9,
    }),
  );

  const seatAccentMat = track(
    new THREE.MeshStandardMaterial({
      color: spec.bodyStyle === 'gtr' ? '#253554' : '#3C1B1E',
      metalness: 0.06,
      roughness: 0.88,
    }),
  );

  const rubberMat = track(
    new THREE.MeshStandardMaterial({
      color: '#141518',
      metalness: 0.0,
      roughness: 0.92,
    }),
  );

  const chromeMat = track(
    new THREE.MeshStandardMaterial({
      color: '#E6EBF2',
      metalness: 0.96,
      roughness: 0.1,
      envMapIntensity: 1.5,
    }),
  );

  const titaniumTipMat = track(
    new THREE.MeshStandardMaterial({
      color: '#8EAED9',
      metalness: 0.94,
      roughness: 0.14,
      envMapIntensity: 1.4,
    }),
  );

  const rimColor = getRimColor(initialTuning.rimColorId);
  const spokeMat = track(
    new THREE.MeshStandardMaterial({
      color: rimColor.hex,
      metalness: rimColor.metalness,
      roughness: rimColor.roughness,
      envMapIntensity: 1.35,
    }),
  );

  const caliperMat = track(
    new THREE.MeshStandardMaterial({
      color: initialPaint.caliperHex,
      metalness: 0.35,
      roughness: 0.28,
    }),
  );

  const rotorMat = track(
    new THREE.MeshStandardMaterial({
      map: assets.rotorTex,
      metalness: 0.82,
      roughness: 0.34,
      side: THREE.DoubleSide,
    }),
  );

  const grilleMat = track(
    new THREE.MeshStandardMaterial({
      map: assets.grilleTex,
      color: '#20242C',
      metalness: 0.3,
      roughness: 0.72,
    }),
  );

  const intercoolerMat = track(
    new THREE.MeshStandardMaterial({
      map: assets.intercoolerTex,
      metalness: 0.85,
      roughness: 0.26,
    }),
  );

  const glassMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#0D1520',
      metalness: 0.1,
      roughness: 0.04,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      ior: 1.52,
      reflectivity: 1.0,
      envMapIntensity: 2.35,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );

  const headlightHousingMat = track(
    new THREE.MeshStandardMaterial({
      color: '#11141A',
      metalness: 0.65,
      roughness: 0.22,
    }),
  );

  const headlightMat = track(
    new THREE.MeshStandardMaterial({
      color: '#FFFDF7',
      emissive: spec.bodyStyle === 'ae86' ? '#FFD796' : '#DCEEFF',
      emissiveIntensity: 1.9,
      roughness: 0.08,
    }),
  );

  const amberMat = track(
    new THREE.MeshStandardMaterial({
      color: '#D97706',
      emissive: '#F59E0B',
      emissiveIntensity: 0.85,
      roughness: 0.2,
    }),
  );

  const tailLightMat = track(
    new THREE.MeshStandardMaterial({
      color: '#991111',
      emissive: '#FF1F17',
      emissiveIntensity: 1.05,
      roughness: 0.16,
    }),
  );

  const reverseLightMat = track(
    new THREE.MeshStandardMaterial({
      color: '#E5E7EB',
      emissive: '#F3F4F6',
      emissiveIntensity: 0.22,
      roughness: 0.18,
    }),
  );

  const headGlowMat = track(
    new THREE.SpriteMaterial({
      map: assets.glowTex,
      color: spec.bodyStyle === 'ae86' ? '#FFD99E' : '#CFE6FF',
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );

  const tailGlowMat = track(
    new THREE.SpriteMaterial({
      map: assets.glowTex,
      color: '#FF2A1F',
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );

  // =========================================================================
  // 1. SCULPTED LOFTED LOWER HULL + INNER WHEEL WELLS + FLARED ARCH LIPS
  // =========================================================================
  const hullGeo = track(buildLoftedHullGeometry(bp, spec.bodyStyle));
  const hull = new THREE.Mesh(hullGeo, hullPaintMat);
  hull.castShadow = true;
  hull.receiveShadow = true;
  body.add(hull);

  // Dark matte undertray belly pan (tucked tightly between axles)
  const bellyGeo = track(new THREE.BoxGeometry(bp.bodyHalfW * 1.4, 0.05, Math.abs(bp.rearZEnd - bp.frontZEnd) - 0.35));
  const belly = new THREE.Mesh(bellyGeo, matteTrimMat);
  belly.position.set(0, 0.175, 0);
  body.add(belly);

  // Sculpted carbon side skirt splitters between front and rear arches
  const skirtLen = bp.rearZ - bp.frontZ - bp.archR * 2 - 0.02;
  const skirtGeo = track(new THREE.BoxGeometry(0.11, 0.042, Math.max(0.9, skirtLen)));
  for (const side of [-1, 1] as const) {
    const sk = new THREE.Mesh(skirtGeo, spec.bodyStyle === 'ae86' ? matteTrimMat : carbonMat);
    sk.position.set(side * (bp.bodyHalfW + 0.015), 0.175, (bp.frontZ + bp.rearZ) * 0.5);
    sk.castShadow = true;
    body.add(sk);
  }

  // Front aero lip splitter + side winglets
  const frontS = sampleStation(bp, bp.frontZEnd + 0.12);
  const splitterGeo = track(new THREE.BoxGeometry(frontS.halfW * 2.08, 0.036, 0.34));
  const splitter = new THREE.Mesh(splitterGeo, spec.bodyStyle === 'ae86' ? matteTrimMat : carbonMat);
  splitter.position.set(0, 0.165, bp.frontZEnd + 0.1);
  splitter.castShadow = true;
  body.add(splitter);

  // Recessed dark wheel wells + sculpted 3D fender flare lips
  const wellArcGeo = track(
    new THREE.CylinderGeometry(bp.archR - 0.006, bp.archR - 0.006, 0.38, 20, 1, true, -0.2, Math.PI + 0.4),
  );
  wellArcGeo.rotateZ(Math.PI / 2);
  // Keep inner wheel-well backing disc above sill height (~0.17m) so it never hangs below the car
  const wellBackGeo = track(new THREE.CircleGeometry(bp.archR - 0.004, 18, -Math.PI * 0.12, Math.PI * 1.24));
  const wellLinerMat = track(rubberMat.clone());
  wellLinerMat.side = THREE.DoubleSide;
  const flareGeo = track(
    makeFenderFlareGeometry(bp.archR, spec.bodyStyle === 'ae86' ? 0.035 : 0.048, 0.058),
  );
  const flareMat = spec.bodyStyle === 'ae86' ? matteTrimMat : paintMat;

  const axles: Array<{ z: number; flare: number }> = [
    { z: bp.frontZ, flare: bp.frontFlare },
    { z: bp.rearZ, flare: bp.rearFlare },
  ];
  for (const ax of axles) {
    const st = sampleStation(bp, ax.z);
    const outerX = st.halfW * (1 + ax.flare);
    for (const side of [-1, 1] as const) {
      const liner = new THREE.Mesh(wellArcGeo, wellLinerMat);
      liner.position.set(side * (outerX - 0.18), bp.wheelR, ax.z);
      body.add(liner);

      const back = new THREE.Mesh(wellBackGeo, wellLinerMat);
      back.position.set(side * (outerX - 0.35), bp.wheelR, ax.z);
      back.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
      body.add(back);

      const lip = new THREE.Mesh(flareGeo, flareMat);
      lip.position.set(side * (outerX - 0.006), bp.wheelR, ax.z);
      lip.castShadow = true;
      body.add(lip);
    }
  }

  // =========================================================================
  // 2. 3D RACING INTERIOR (VISIBLE THROUGH TINTED GLASS)
  // =========================================================================
  const cab = bp.cabin;
  const interior = new THREE.Group();
  body.add(interior);

  // Dark cabin tub floor & rear parcel shelf
  const tubGeo = track(new THREE.BoxGeometry(cab.rearBaseW * 1.85, 0.18, cab.rearBaseZ - cab.frontBaseZ - 0.1));
  const tub = new THREE.Mesh(tubGeo, interiorMat);
  tub.position.set(0, 0.72, (cab.rearBaseZ + cab.frontBaseZ) * 0.5);
  interior.add(tub);

  // Curved dashboard cowl + gauge binnacle
  const dashZ = cab.frontBaseZ + 0.24;
  const dash = new THREE.Mesh(track(new THREE.BoxGeometry(cab.frontBaseW * 1.78, 0.18, 0.38)), interiorMat);
  dash.position.set(0, 0.85, dashZ);
  interior.add(dash);

  const driverSide = spec.isRhd ? 1 : -1;
  const binnacle = new THREE.Mesh(track(new THREE.BoxGeometry(0.4, 0.09, 0.26)), matteTrimMat);
  binnacle.position.set(driverSide * 0.34, 0.96, dashZ - 0.02);
  interior.add(binnacle);

  // 3-spoke sport steering wheel & column
  const steerCol = new THREE.Mesh(track(new THREE.CylinderGeometry(0.028, 0.032, 0.24, 8)), matteTrimMat);
  steerCol.rotation.x = Math.PI / 2 - 0.35;
  steerCol.position.set(driverSide * 0.34, 0.91, dashZ + 0.2);
  interior.add(steerCol);

  const steerRim = new THREE.Mesh(track(new THREE.TorusGeometry(0.145, 0.018, 8, 18)), matteTrimMat);
  steerRim.position.set(driverSide * 0.34, 0.94, dashZ + 0.3);
  steerRim.rotation.x = 0.35;
  interior.add(steerRim);

  // Twin sculpted racing bucket seats
  const seatBackGeo = track(new THREE.BoxGeometry(0.42, 0.44, 0.09));
  const bolsterGeo = track(new THREE.BoxGeometry(0.08, 0.34, 0.16));
  const headGeo = track(new THREE.BoxGeometry(0.2, 0.14, 0.09));
  for (const sx of [-0.34, 0.34]) {
    const sg = new THREE.Group();
    sg.position.set(sx, 0.82, 0.34);
    sg.rotation.x = 0.22;
    const sb = new THREE.Mesh(seatBackGeo, interiorMat);
    sb.position.y = 0.16;
    const pad = new THREE.Mesh(track(new THREE.BoxGeometry(0.24, 0.34, 0.02)), seatAccentMat);
    pad.position.set(0, 0.16, -0.042);
    const bl = new THREE.Mesh(bolsterGeo, interiorMat);
    bl.position.set(-0.2, 0.12, -0.05);
    const br = new THREE.Mesh(bolsterGeo, interiorMat);
    br.position.set(0.2, 0.12, -0.05);
    const hr = new THREE.Mesh(headGeo, seatAccentMat);
    hr.position.set(0, 0.42, 0.0);
    sg.add(sb, pad, bl, br, hr);
    interior.add(sg);
  }

  // Subtle tubular 4-point half roll cage behind the seats
  const cageMat = track(
    new THREE.MeshStandardMaterial({
      color: spec.bodyStyle === 'ae86' ? '#2A2E36' : initialPaint.caliperHex,
      metalness: 0.72,
      roughness: 0.28,
    }),
  );
  const hoopCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.56, 0.78, 0.64),
    new THREE.Vector3(-0.52, cab.rearRoofY - 0.08, 0.68),
    new THREE.Vector3(0.52, cab.rearRoofY - 0.08, 0.68),
    new THREE.Vector3(0.56, 0.78, 0.64),
  ]);
  interior.add(new THREE.Mesh(track(new THREE.TubeGeometry(hoopCurve, 14, 0.022, 6, false)), cageMat));
  const diagCurve = new THREE.LineCurve3(
    new THREE.Vector3(-0.46, cab.rearRoofY - 0.1, 0.68),
    new THREE.Vector3(0.48, 0.82, 0.66),
  );
  interior.add(new THREE.Mesh(track(new THREE.TubeGeometry(diagCurve, 4, 0.018, 6, false)), cageMat));

  // Interior rearview mirror
  const intMirror = new THREE.Mesh(track(new THREE.BoxGeometry(0.18, 0.048, 0.03)), matteTrimMat);
  intMirror.position.set(0, cab.frontRoofY - 0.06, cab.frontRoofZ - 0.06);
  interior.add(intMirror);

  // =========================================================================
  // 3. OPEN-FRAMED GREENHOUSE: CROWNED ROOF, PILLARS & CURVED TINTED GLASS
  // =========================================================================
  const frontBeltY = sampleStation(bp, cab.frontBaseZ).beltY + 0.02;
  const rearBeltY = sampleStation(bp, cab.rearBaseZ).beltY + 0.02;

  const pFLBase = new THREE.Vector3(-cab.frontBaseW, frontBeltY, cab.frontBaseZ);
  const pFRBase = new THREE.Vector3(cab.frontBaseW, frontBeltY, cab.frontBaseZ);
  const pRLBase = new THREE.Vector3(-cab.rearBaseW, rearBeltY, cab.rearBaseZ);
  const pRRBase = new THREE.Vector3(cab.rearBaseW, rearBeltY, cab.rearBaseZ);

  const pFLRoof = new THREE.Vector3(-cab.frontRoofW, cab.frontRoofY, cab.frontRoofZ);
  const pFRRoof = new THREE.Vector3(cab.frontRoofW, cab.frontRoofY, cab.frontRoofZ);
  const pRLRoof = new THREE.Vector3(-cab.rearRoofW, cab.rearRoofY, cab.rearRoofZ);
  const pRRRoof = new THREE.Vector3(cab.rearRoofW, cab.rearRoofY, cab.rearRoofZ);

  // Curved crowned roof panel (+ optional double-bubble on RX-7 FD)
  const roofGeo = track(
    buildCurvedPatch(pRLRoof, pRRRoof, pFRRoof, pFLRoof, 10, 6, (u, v, pt) => {
      const su = Math.sin(u * Math.PI);
      const sv = Math.sin(v * Math.PI);
      pt.y += su * cab.roofCrown + su * sv * 0.024;
      if (cab.doubleBubble) {
        const d1 = Math.exp(-Math.pow((u - 0.3) * 6.5, 2));
        const d2 = Math.exp(-Math.pow((u - 0.7) * 6.5, 2));
        pt.y += (d1 + d2) * sv * 0.018;
      }
      // Subtle inward plan curvature along roof edges
      const sideSign = u < 0.5 ? -1 : 1;
      pt.x += sideSign * sv * 0.018 * (1 - su);
    }),
  );
  const roofMat = spec.bodyStyle === 'rx7' ? paintMat : paintMat;
  const roofMesh = new THREE.Mesh(roofGeo, roofMat);
  roofMesh.castShadow = true;
  roofMesh.receiveShadow = true;
  body.add(roofMesh);

  // Structural painted A-pillars, slim dark B-pillars, sculpted C-pillars, roof rails
  for (const side of [-1, 1] as const) {
    const fBase = side < 0 ? pFLBase : pFRBase;
    const fRoof = side < 0 ? pFLRoof : pFRRoof;
    const rBase = side < 0 ? pRLBase : pRRBase;
    const rRoof = side < 0 ? pRLRoof : pRRRoof;

    body.add(makePillarMesh(fBase, fRoof, 0.068, 0.072, paintMat, track));
    body.add(makePillarMesh(rBase, rRoof, 0.078, cab.cPillarWidth, paintMat, track));
    // Roof side cantrail
    body.add(makePillarMesh(fRoof, rRoof, 0.068, 0.064, paintMat, track));
    // Slim dark B-pillar dividing front door glass & rear quarter glass
    const bBase = new THREE.Vector3().lerpVectors(fBase, rBase, 0.58);
    const bRoof = new THREE.Vector3().lerpVectors(fRoof, rRoof, 0.56);
    body.add(makePillarMesh(bBase, bRoof, 0.036, 0.065, matteTrimMat, track));
    // Dark lower window beltline weatherstrip
    body.add(makePillarMesh(fBase, rBase, 0.032, 0.03, matteTrimMat, track));
  }

  // Front & rear dark header cross-bars
  body.add(makePillarMesh(pFLRoof, pFRRoof, 0.048, 0.056, matteTrimMat, track));
  body.add(makePillarMesh(pRLRoof, pRRRoof, 0.048, 0.056, matteTrimMat, track));

  // Curved glossy windshield glass
  const wsGeo = track(
    buildCurvedPatch(pFLBase, pFRBase, pFRRoof, pFLRoof, 8, 5, (u, v, pt) => {
      const su = Math.sin(u * Math.PI);
      pt.z -= su * (0.095 - v * 0.045);
      pt.y += su * cab.roofCrown * v + su * 0.025 * (1 - v);
    }),
  );
  const ws = new THREE.Mesh(wsGeo, glassMat);
  ws.renderOrder = 2;
  body.add(ws);

  // Curved glossy rear window glass
  const rwBow = cab.rearGlassBow ?? 0.06;
  const rwGeo = track(
    buildCurvedPatch(pRRBase, pRLBase, pRLRoof, pRRRoof, 8, 5, (u, v, pt) => {
      const su = Math.sin(u * Math.PI);
      pt.z += su * rwBow * (1 - v * 0.35);
      pt.y += su * cab.roofCrown * v + su * 0.022 * (1 - v);
    }),
  );
  const rw = new THREE.Mesh(rwGeo, glassMat);
  rw.renderOrder = 2;
  body.add(rw);

  // Curved left & right side window glass
  const leftGlassGeo = track(
    buildCurvedPatch(pRLBase, pFLBase, pFLRoof, pRLRoof, 6, 4, (u, v, pt) => {
      pt.x -= Math.sin(v * Math.PI) * 0.028 * (0.5 + 0.5 * Math.sin(u * Math.PI));
    }),
  );
  const rightGlassGeo = track(
    buildCurvedPatch(pFRBase, pRRBase, pRRRoof, pFRRoof, 6, 4, (u, v, pt) => {
      pt.x += Math.sin(v * Math.PI) * 0.028 * (0.5 + 0.5 * Math.sin(u * Math.PI));
    }),
  );
  const lg = new THREE.Mesh(leftGlassGeo, glassMat);
  const rg = new THREE.Mesh(rightGlassGeo, glassMat);
  lg.renderOrder = 2;
  rg.renderOrder = 2;
  body.add(lg, rg);

  // Twin dark windshield wipers at cowl base
  const wiperGeo = track(new THREE.BoxGeometry(0.46, 0.016, 0.022));
  for (const wx of [-0.26, 0.28]) {
    const w = new THREE.Mesh(wiperGeo, matteTrimMat);
    w.position.set(wx, frontBeltY + 0.025, cab.frontBaseZ - 0.06);
    w.rotation.y = 0.08;
    w.rotation.z = -0.03;
    body.add(w);
  }

  // Subtle dark stubby shark-fin roof antenna
  const ant = new THREE.Mesh(track(new THREE.ConeGeometry(0.028, 0.095, 4)), matteTrimMat);
  ant.position.set(0, cab.rearRoofY + cab.roofCrown + 0.04, cab.rearRoofZ - 0.12);
  ant.rotation.x = -0.45;
  body.add(ant);

  // =========================================================================
  // 4. EXTERIOR MICRO-DETAILS: MIRRORS, DOOR HANDLES, HOOD VENTS, PLATES
  // =========================================================================
  const mirrorCapGeo = track(new THREE.BoxGeometry(0.19, 0.095, 0.13));
  const mirrorStalkGeo = track(new THREE.BoxGeometry(0.11, 0.036, 0.065));
  const mirrorGlassGeo = track(new THREE.PlaneGeometry(0.15, 0.068));
  for (const side of [-1, 1] as const) {
    const mz = cab.frontBaseZ + 0.34;
    const ms = sampleStation(bp, mz);
    const stalk = new THREE.Mesh(mirrorStalkGeo, matteTrimMat);
    stalk.position.set(side * (ms.halfW * 0.94), ms.beltY + 0.04, mz);
    stalk.rotation.z = side * 0.35;
    body.add(stalk);

    const cap = new THREE.Mesh(mirrorCapGeo, paintMat);
    cap.position.set(side * (ms.halfW * 1.03), ms.beltY + 0.085, mz + 0.02);
    cap.rotation.y = side * -0.18;
    cap.castShadow = true;
    body.add(cap);

    const mg = new THREE.Mesh(mirrorGlassGeo, chromeMat);
    mg.position.set(side * (ms.halfW * 1.03), ms.beltY + 0.085, mz + 0.087);
    mg.rotation.y = side * -0.18;
    body.add(mg);

    // Flush door handle
    const hz = 0.38;
    const hs = sampleStation(bp, hz);
    const handle = new THREE.Mesh(track(new THREE.BoxGeometry(0.026, 0.026, 0.14)), matteTrimMat);
    handle.position.set(side * (hs.halfW * 0.995), hs.beltY - 0.12, hz);
    body.add(handle);

    // BMW M3 / RX-7 sculpted side fender gills behind front wheel arch
    if (spec.bodyStyle === 'm3e46' || spec.bodyStyle === 'rx7') {
      const gz = bp.frontZ + bp.archR + 0.22;
      const gs = sampleStation(bp, gz);
      const gill = new THREE.Mesh(
        track(new THREE.BoxGeometry(0.024, spec.bodyStyle === 'm3e46' ? 0.055 : 0.095, 0.19)),
        spec.bodyStyle === 'm3e46' ? chromeMat : matteTrimMat,
      );
      gill.position.set(side * (gs.halfW * 1.005), gs.beltY - 0.14, gz);
      body.add(gill);
    }
  }

  // Hood vents / GT-R NACA duct
  if (spec.bodyStyle === 'gtr' || spec.bodyStyle === 's15' || spec.bodyStyle === 'rx7') {
    const ventW = spec.bodyStyle === 'gtr' ? 0.28 : 0.42;
    const ventZ = spec.bodyStyle === 'gtr' ? -1.42 : -1.28;
    const vs = sampleStation(bp, ventZ);
    const vent = new THREE.Mesh(track(new THREE.BoxGeometry(ventW, 0.024, 0.34)), carbonMat);
    vent.position.set(spec.bodyStyle === 'gtr' ? 0.24 : 0, vs.beltY + vs.crownY + (vs.bulge ?? 0) + 0.005, ventZ);
    vent.rotation.x = 0.11;
    body.add(vent);
  }

  // =========================================================================
  // 5. CAR-SPECIFIC FRONT FASCIA (GRILLES, INTERCOOLER, PROJECTOR HEADLIGHTS)
  // =========================================================================
  const fz = bp.frontZEnd;
  const fSt = sampleStation(bp, fz + 0.06);
  const headSprites: THREE.Sprite[] = [];

  const addHeadGlow = (x: number, y: number, z: number, scale = 0.62) => {
    const sp = new THREE.Sprite(headGlowMat);
    sp.position.set(x, y, z);
    sp.scale.set(scale, scale * 0.72, 1);
    body.add(sp);
    headSprites.push(sp);
  };

  // Lower bumper intake mouth + metallic intercooler
  const mouthW = spec.bodyStyle === 'supra' ? 1.12 : spec.bodyStyle === 'ae86' ? 1.04 : 1.08;
  const mouthH = spec.bodyStyle === 'ae86' ? 0.17 : 0.21;
  const mouth = new THREE.Mesh(track(new THREE.BoxGeometry(mouthW, mouthH, 0.08)), grilleMat);
  mouth.position.set(0, 0.31, fz + 0.025);
  body.add(mouth);

  if (spec.bodyStyle !== 'ae86') {
    const ic = new THREE.Mesh(track(new THREE.BoxGeometry(mouthW * 0.78, mouthH * 0.72, 0.05)), intercoolerMat);
    ic.position.set(0, 0.305, fz - 0.002);
    body.add(ic);
  }

  // Side brake cooling ducts in lower bumper corners
  const ductGeo = track(new THREE.BoxGeometry(0.24, 0.13, 0.08));
  for (const side of [-1, 1] as const) {
    const duct = new THREE.Mesh(ductGeo, grilleMat);
    duct.position.set(side * (fSt.halfW * 0.78), 0.31, fz + 0.09);
    duct.rotation.y = side * -0.34;
    body.add(duct);
  }

  if (spec.bodyStyle === 'm3e46') {
    // Iconic BMW twin chrome-ringed kidney grilles + vertical slats + roundel
    for (const side of [-1, 1] as const) {
      const kRing = new THREE.Mesh(track(new THREE.BoxGeometry(0.27, 0.13, 0.055)), chromeMat);
      kRing.position.set(side * 0.165, 0.495, fz + 0.012);
      const kIn = new THREE.Mesh(track(new THREE.BoxGeometry(0.22, 0.095, 0.062)), grilleMat);
      kIn.position.set(side * 0.165, 0.495, fz + 0.008);
      body.add(kRing, kIn);
    }
    const roundel = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.038, 0.038, 0.015, 14)),
      track(new THREE.MeshStandardMaterial({ color: '#1D4ED8', metalness: 0.6, roughness: 0.2 })),
    );
    roundel.position.set(0, 0.59, fz + 0.06);
    roundel.rotation.x = 0.38;
    body.add(roundel);

    // Quad glowing Angel-Eyes halo headlights inside dark smoked housings
    const haloGeo = track(new THREE.TorusGeometry(0.044, 0.01, 8, 16));
    for (const side of [-1, 1] as const) {
      const hx = side * 0.56;
      const hy = 0.51;
      const hz = fz + 0.075;
      const house = new THREE.Mesh(track(new THREE.BoxGeometry(0.39, 0.145, 0.09)), headlightHousingMat);
      house.position.set(hx, hy, hz + 0.02);
      house.rotation.y = side * -0.26;
      body.add(house);
      for (const ox of [-0.085, 0.065]) {
        const halo = new THREE.Mesh(haloGeo, headlightMat);
        halo.position.set(hx + ox * side * -1, hy, hz - 0.032 + Math.abs(ox) * 0.12);
        halo.rotation.y = side * -0.26;
        body.add(halo);
      }
      const turn = new THREE.Mesh(track(new THREE.BoxGeometry(0.07, 0.095, 0.05)), amberMat);
      turn.position.set(hx + side * 0.16, hy, hz + 0.025);
      turn.rotation.y = side * -0.36;
      body.add(turn);
      addHeadGlow(hx, hy, hz - 0.09, 0.68);
    }
  } else if (spec.bodyStyle === 'ae86') {
    // Classic Toyota AE86 raised pop-up headlights + amber bumper blinkers
    for (const side of [-1, 1] as const) {
      const hx = side * 0.52;
      const hy = 0.59;
      const hz = fz + 0.2;
      const pod = new THREE.Mesh(track(new THREE.BoxGeometry(0.32, 0.17, 0.24)), matteTrimMat);
      pod.position.set(hx, hy + 0.02, hz);
      const lid = new THREE.Mesh(track(new THREE.BoxGeometry(0.33, 0.03, 0.26)), paintMat);
      lid.position.set(hx, hy + 0.11, hz + 0.01);
      lid.rotation.x = 0.12;
      const lens = new THREE.Mesh(track(new THREE.BoxGeometry(0.26, 0.12, 0.03)), headlightMat);
      lens.position.set(hx, hy + 0.015, hz - 0.115);
      body.add(pod, lid, lens);

      const blink = new THREE.Mesh(track(new THREE.BoxGeometry(0.24, 0.065, 0.04)), amberMat);
      blink.position.set(side * 0.52, 0.42, fz + 0.04);
      blink.rotation.y = side * -0.18;
      body.add(blink);
      addHeadGlow(hx, hy + 0.01, hz - 0.18, 0.62);
    }
  } else if (spec.bodyStyle === 'gtr') {
    // GT-R R34 recessed twin-slat upper grille + iconic red GT-R emblem + angular quad projector lamps
    const upGrille = new THREE.Mesh(track(new THREE.BoxGeometry(0.66, 0.11, 0.06)), grilleMat);
    upGrille.position.set(0, 0.52, fz + 0.01);
    const badge = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.11, 0.048, 0.02)),
      track(new THREE.MeshStandardMaterial({ color: '#DC2626', emissive: '#7F1D1D', emissiveIntensity: 0.4, roughness: 0.2 })),
    );
    badge.position.set(0.16, 0.52, fz - 0.022);
    body.add(upGrille, badge);

    const projGeo = track(new THREE.CylinderGeometry(0.042, 0.042, 0.03, 12));
    projGeo.rotateX(Math.PI / 2);
    for (const side of [-1, 1] as const) {
      const hx = side * 0.56;
      const hy = 0.53;
      const hz = fz + 0.07;
      const house = new THREE.Mesh(track(new THREE.BoxGeometry(0.4, 0.15, 0.09)), headlightHousingMat);
      house.position.set(hx, hy, hz + 0.02);
      house.rotation.y = side * -0.22;
      body.add(house);
      for (const ox of [-0.075, 0.055]) {
        const p = new THREE.Mesh(projGeo, headlightMat);
        p.position.set(hx + ox, hy, hz - 0.024);
        p.rotation.y = side * -0.22;
        body.add(p);
      }
      const turn = new THREE.Mesh(track(new THREE.BoxGeometry(0.065, 0.11, 0.05)), amberMat);
      turn.position.set(hx + side * 0.16, hy, hz + 0.02);
      turn.rotation.y = side * -0.35;
      body.add(turn);
      addHeadGlow(hx, hy, hz - 0.09, 0.68);
    }
  } else {
    // Supra MK4 (triple-pod), RX-7 FD (twin-pod flush), Silvia S15 (swept projector)
    const podCount = spec.bodyStyle === 'supra' ? 3 : 2;
    const projGeo = track(new THREE.CylinderGeometry(0.036, 0.036, 0.03, 12));
    projGeo.rotateX(Math.PI / 2);
    for (const side of [-1, 1] as const) {
      const hx = side * (spec.bodyStyle === 'supra' ? 0.52 : 0.51);
      const hy = spec.bodyStyle === 's15' ? 0.49 : 0.46;
      const hz = fz + (spec.bodyStyle === 's15' ? 0.095 : 0.12);
      const house = new THREE.Mesh(track(new THREE.BoxGeometry(0.4, 0.135, 0.14)), headlightHousingMat);
      house.position.set(hx, hy, hz + 0.03);
      house.rotation.y = side * -0.34;
      house.rotation.x = 0.24;
      body.add(house);
      for (let k = 0; k < podCount; k++) {
        const t = podCount === 3 ? (k - 1) * 0.092 : (k - 0.5) * 0.11;
        const p = new THREE.Mesh(projGeo, headlightMat);
        p.position.set(hx + t, hy + 0.008, hz - 0.026 + Math.abs(t) * 0.18);
        p.rotation.y = side * -0.34;
        body.add(p);
      }
      addHeadGlow(hx, hy, hz - 0.1, 0.65);
    }
  }

  // Front license plate (offset slightly for JDM intercooler airflow on GTR/S15!)
  const plateTex = getPlateTexture(spec.plateText, spec.plateStyle);
  const plateMat = track(new THREE.MeshStandardMaterial({ map: plateTex, roughness: 0.42, metalness: 0.12 }));
  const pW = spec.plateStyle === 'jp' ? 0.32 : 0.46;
  const pH = spec.plateStyle === 'jp' ? 0.16 : 0.12;
  const frontPlate = new THREE.Mesh(track(new THREE.BoxGeometry(pW, pH, 0.015)), plateMat);
  const plateOffsetX = spec.bodyStyle === 's15' || spec.bodyStyle === 'gtr' ? 0.34 : 0;
  frontPlate.position.set(plateOffsetX, 0.31, fz - 0.024);
  frontPlate.rotation.y = plateOffsetX !== 0 ? -0.14 : 0;
  body.add(frontPlate);

  // =========================================================================
  // 6. CAR-SPECIFIC REAR FASCIA, DIFFUSER, TAILLIGHTS, EXHAUSTS & PLATES
  // =========================================================================
  const rz = bp.rearZEnd;
  const rSt = sampleStation(bp, rz - 0.06);
  const tailSprites: THREE.Sprite[] = [];
  const addTailGlow = (x: number, y: number, z: number, scale = 0.56) => {
    const sp = new THREE.Sprite(tailGlowMat);
    sp.position.set(x, y, z);
    sp.scale.set(scale, scale * 0.68, 1);
    body.add(sp);
    tailSprites.push(sp);
  };

  // Multi-fin 3D carbon rear diffuser
  const diffW = rSt.halfW * 1.56;
  const diffBody = new THREE.Mesh(track(new THREE.BoxGeometry(diffW, 0.15, 0.24)), carbonMat);
  diffBody.position.set(0, 0.22, rz - 0.06);
  body.add(diffBody);
  const finGeo = track(new THREE.BoxGeometry(0.024, 0.14, 0.28));
  for (const fx of [-0.42, -0.14, 0.14, 0.42]) {
    if (spec.bodyStyle === 'm3e46' && Math.abs(fx) < 0.38) continue;
    const fin = new THREE.Mesh(finGeo, carbonMat);
    fin.position.set(fx, 0.21, rz - 0.04);
    body.add(fin);
  }

  // Rear license plate recess & plate
  const rPlate = new THREE.Mesh(track(new THREE.BoxGeometry(pW * 1.04, pH * 1.04, 0.016)), plateMat);
  rPlate.position.set(0, spec.bodyStyle === 'supra' ? 0.49 : 0.55, rz + 0.015);
  body.add(rPlate);

  // Dark rear garnish panel
  const ty = bp.trunkY - 0.22;
  const garnish = new THREE.Mesh(track(new THREE.BoxGeometry(rSt.halfW * 1.72, 0.18, 0.08)), headlightHousingMat);
  garnish.position.set(0, ty, rz - 0.025);
  body.add(garnish);

  if (spec.bodyStyle === 'gtr') {
    // Iconic Nissan Skyline GT-R R34 quad round LED taillights (outer larger, inner smaller)
    const outerGeo = track(new THREE.CylinderGeometry(0.068, 0.068, 0.04, 16));
    outerGeo.rotateX(Math.PI / 2);
    const innerGeo = track(new THREE.CylinderGeometry(0.056, 0.056, 0.04, 16));
    innerGeo.rotateX(Math.PI / 2);
    for (const side of [-1, 1] as const) {
      const o = new THREE.Mesh(outerGeo, tailLightMat);
      o.position.set(side * 0.62, ty, rz + 0.02);
      const inn = new THREE.Mesh(innerGeo, tailLightMat);
      inn.position.set(side * 0.44, ty, rz + 0.022);
      body.add(o, inn);
      addTailGlow(side * 0.54, ty, rz + 0.09, 0.66);
    }
    const rev = new THREE.Mesh(track(new THREE.BoxGeometry(0.14, 0.05, 0.03)), reverseLightMat);
    rev.position.set(0, ty + 0.02, rz + 0.02);
    body.add(rev);
  } else if (spec.bodyStyle === 'supra' || spec.bodyStyle === 'rx7') {
    // Wide smoked pod taillight cluster (Supra 4-pod / RX-7 Kouki 3-ring)
    const count = spec.bodyStyle === 'supra' ? 4 : 3;
    const podGeo = track(new THREE.CylinderGeometry(0.044, 0.044, 0.036, 12));
    podGeo.rotateX(Math.PI / 2);
    for (const side of [-1, 1] as const) {
      for (let k = 0; k < count; k++) {
        const px = side * (0.34 + k * 0.11);
        const pod = new THREE.Mesh(podGeo, k === 0 && spec.bodyStyle === 'supra' ? reverseLightMat : tailLightMat);
        pod.position.set(px, ty, rz + 0.022 - k * 0.008);
        body.add(pod);
      }
      addTailGlow(side * 0.52, ty, rz + 0.09, 0.66);
    }
  } else if (spec.bodyStyle === 'm3e46') {
    // BMW M3 E46 signature red/clear L-shaped taillights
    for (const side of [-1, 1] as const) {
      const redBar = new THREE.Mesh(track(new THREE.BoxGeometry(0.42, 0.11, 0.04)), tailLightMat);
      redBar.position.set(side * 0.53, ty - 0.02, rz + 0.02);
      redBar.rotation.y = side * 0.16;
      const clearTop = new THREE.Mesh(track(new THREE.BoxGeometry(0.28, 0.042, 0.04)), reverseLightMat);
      clearTop.position.set(side * 0.56, ty + 0.05, rz + 0.022);
      clearTop.rotation.y = side * 0.16;
      body.add(redBar, clearTop);
      addTailGlow(side * 0.53, ty, rz + 0.09, 0.62);
    }
  } else {
    // Silvia S15 / AE86 Trueno crisp wide taillights
    const w = spec.bodyStyle === 'ae86' ? 0.48 : 0.44;
    for (const side of [-1, 1] as const) {
      const red = new THREE.Mesh(track(new THREE.BoxGeometry(w, 0.1, 0.04)), tailLightMat);
      red.position.set(side * 0.5, ty, rz + 0.022);
      red.rotation.y = side * 0.15;
      const rev = new THREE.Mesh(track(new THREE.BoxGeometry(0.14, 0.045, 0.042)), spec.bodyStyle === 'ae86' ? amberMat : reverseLightMat);
      rev.position.set(side * (spec.bodyStyle === 'ae86' ? 0.64 : 0.36), ty + 0.025, rz + 0.026);
      body.add(red, rev);
      addTailGlow(side * 0.5, ty, rz + 0.09, 0.62);
    }
  }

  // Hollow burnt-titanium exhaust tips + additive nitro/backfire flames
  const exGeo = track(makeExhaustTipGeometry(bp.exhaustRadius));
  const flameGeo = track(new THREE.ConeGeometry(bp.exhaustRadius * 1.45, 0.9, 8));
  flameGeo.rotateX(Math.PI / 2);
  flameGeo.translate(0, 0, 0.45);
  const flameMat = track(
    new THREE.MeshBasicMaterial({
      color: '#7DD3FC',
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    }),
  );
  const flames: THREE.Mesh[] = [];
  for (const ex of bp.exhaustOffsets) {
    const tip = new THREE.Mesh(exGeo, spec.bodyStyle === 'm3e46' ? chromeMat : titaniumTipMat);
    tip.position.set(ex, 0.215, rz - 0.04);
    body.add(tip);

    const flame = new THREE.Mesh(flameGeo, flameMat);
    flame.position.set(ex, 0.215, rz + 0.12);
    flame.visible = false;
    body.add(flame);
    flames.push(flame);
  }

  // Subtle red rear racing tow strap
  const tow = new THREE.Mesh(
    track(new THREE.TorusGeometry(0.036, 0.009, 6, 12)),
    track(new THREE.MeshStandardMaterial({ color: '#DC2626', roughness: 0.45 })),
  );
  tow.position.set(0.32, 0.19, rz + 0.055);
  tow.rotation.x = Math.PI / 2;
  body.add(tow);

  // =========================================================================
  // 7. THREE SWITCHABLE 3D SPOILERS (STOCK / GT CARBON / DUCKTAIL)
  // =========================================================================
  const spoilerGroups: Record<SpoilerStyle, THREE.Group> = {
    stock: new THREE.Group(),
    gt: new THREE.Group(),
    ducktail: new THREE.Group(),
  };
  body.add(spoilerGroups.stock, spoilerGroups.gt, spoilerGroups.ducktail);

  const deckZ = rz - 0.22;
  const deckY = bp.trunkY;
  const deckW = rSt.halfW * 2.02;

  // 7a. Car-specific authentic stock wing
  if (spec.bodyStyle === 'supra') {
    // Iconic arched curved Toyota Supra MK4 A80 hoop wing!
    const hoopCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-deckW * 0.46, deckY - 0.06, deckZ - 0.06),
      new THREE.Vector3(-deckW * 0.44, deckY + 0.22, deckZ + 0.02),
      new THREE.Vector3(-deckW * 0.2, deckY + 0.29, deckZ + 0.05),
      new THREE.Vector3(deckW * 0.2, deckY + 0.29, deckZ + 0.05),
      new THREE.Vector3(deckW * 0.44, deckY + 0.22, deckZ + 0.02),
      new THREE.Vector3(deckW * 0.46, deckY - 0.06, deckZ - 0.06),
    ]);
    const hoop = new THREE.Mesh(track(new THREE.TubeGeometry(hoopCurve, 26, 0.052, 8, false)), paintMat);
    hoop.scale.set(1, 0.72, 1.9);
    hoop.position.set(0, deckY * 0.28, -deckZ * 0.9);
    hoop.castShadow = true;
    spoilerGroups.stock.add(hoop);
  } else if (spec.bodyStyle === 'gtr') {
    // Iconic GT-R R34 tall painted double-blade wing with wide endplates
    const blade = new THREE.Mesh(track(new THREE.BoxGeometry(deckW * 0.98, 0.055, 0.3)), paintMat);
    blade.position.set(0, deckY + 0.24, deckZ + 0.04);
    blade.rotation.x = 0.06;
    blade.castShadow = true;
    const flap = new THREE.Mesh(track(new THREE.BoxGeometry(deckW * 0.92, 0.03, 0.1)), carbonMat);
    flap.position.set(0, deckY + 0.285, deckZ + 0.14);
    flap.rotation.x = 0.24;
    spoilerGroups.stock.add(blade, flap);
    for (const sx of [-deckW * 0.44, deckW * 0.44]) {
      const leg = new THREE.Mesh(track(new THREE.BoxGeometry(0.065, 0.28, 0.26)), paintMat);
      leg.position.set(sx, deckY + 0.11, deckZ + 0.04);
      spoilerGroups.stock.add(leg);
    }
  } else if (spec.bodyStyle === 'm3e46') {
    // Sleek factory M3 E46 trunk lip spoiler
    const lip = new THREE.Mesh(track(new THREE.BoxGeometry(deckW * 0.9, 0.05, 0.14)), paintMat);
    lip.position.set(0, deckY + 0.02, deckZ + 0.14);
    lip.rotation.x = 0.26;
    spoilerGroups.stock.add(lip);
  } else if (spec.bodyStyle === 'ae86') {
    // Classic matte black TRD ducktail
    const lip = new THREE.Mesh(track(new THREE.BoxGeometry(deckW * 0.92, 0.1, 0.2)), matteTrimMat);
    lip.position.set(0, deckY + 0.03, deckZ + 0.12);
    lip.rotation.x = 0.44;
    spoilerGroups.stock.add(lip);
  } else {
    // S15 Spec-R / RX-7 FD factory sleek curved sport wing
    const blade = new THREE.Mesh(track(new THREE.BoxGeometry(deckW * 0.96, 0.048, 0.26)), paintMat);
    blade.position.set(0, deckY + 0.18, deckZ + 0.04);
    blade.rotation.x = 0.08;
    blade.castShadow = true;
    spoilerGroups.stock.add(blade);
    for (const sx of [-deckW * 0.43, deckW * 0.43]) {
      const leg = new THREE.Mesh(track(new THREE.BoxGeometry(0.06, 0.22, 0.22)), paintMat);
      leg.position.set(sx, deckY + 0.08, deckZ + 0.04);
      spoilerGroups.stock.add(leg);
    }
  }

  // 7b. Tall motorsport carbon GT wing
  const gtY = deckY + 0.34;
  const gtBlade = new THREE.Mesh(track(new THREE.BoxGeometry(deckW + 0.2, 0.042, 0.32)), carbonMat);
  gtBlade.position.set(0, gtY, deckZ + 0.08);
  gtBlade.rotation.x = 0.14;
  gtBlade.castShadow = true;
  spoilerGroups.gt.add(gtBlade);
  for (const sx of [-0.42, 0.42]) {
    const strut = new THREE.Mesh(track(new THREE.BoxGeometry(0.04, 0.36, 0.18)), matteTrimMat);
    strut.position.set(sx, deckY + 0.16, deckZ + 0.04);
    strut.rotation.x = -0.12;
    spoilerGroups.gt.add(strut);
  }
  for (const sx of [-(deckW * 0.5 + 0.1), deckW * 0.5 + 0.1]) {
    const ep = new THREE.Mesh(track(new THREE.BoxGeometry(0.032, 0.22, 0.42)), paintMat);
    ep.position.set(sx, gtY + 0.02, deckZ + 0.08);
    spoilerGroups.gt.add(ep);
  }

  // 7c. Aggressive street ducktail lip
  const dtLip = new THREE.Mesh(track(new THREE.BoxGeometry(deckW * 0.96, 0.11, 0.22)), carbonMat);
  dtLip.position.set(0, deckY + 0.03, deckZ + 0.14);
  dtLip.rotation.x = 0.52;
  dtLip.castShadow = true;
  spoilerGroups.ducktail.add(dtLip);

  const applySpoiler = (style: SpoilerStyle) => {
    spoilerGroups.stock.visible = style === 'stock';
    spoilerGroups.gt.visible = style === 'gt';
    spoilerGroups.ducktail.visible = style === 'ducktail';
  };
  applySpoiler(initialTuning.spoilerStyle);

  // =========================================================================
  // 8. TRUE 3D WHEELS (LATHE TIRE + DEEP BARREL + 3D SPOKES + ROTOR + CALIPER)
  // =========================================================================
  const rimR = bp.wheelR * 0.69;
  const frontTireGeo = track(makeTireGeometry(bp.wheelR, bp.frontWheelW, rimR));
  const rearTireGeo = track(makeTireGeometry(bp.wheelR, bp.rearWheelW, rimR));
  const frontBarrelGeo = track(makeRimBarrelGeometry(rimR, bp.frontWheelW));
  const rearBarrelGeo = track(makeRimBarrelGeometry(rimR, bp.rearWheelW));
  const rotorGeo = track(new THREE.CircleGeometry(rimR * 0.8, 22));
  const caliperGeo = track(new THREE.BoxGeometry(0.075, 0.125, 0.068));

  const spokeSlots: Array<{ spinGroup: THREE.Group; isRight: boolean; halfW: number; current: THREE.Group | null; geos: THREE.BufferGeometry[] }> = [];

  const mountWheel = (
    parent: THREE.Group,
    isRight: boolean,
    isFront: boolean,
    width: number,
  ): THREE.Group => {
    const hw = width * 0.5;
    const sign = isRight ? 1 : -1;

    // Subtle drift stance negative camber knuckle (non-spinning)
    const knuckle = new THREE.Group();
    knuckle.rotation.z = sign * (isFront ? 0.05 : 0.028);
    parent.add(knuckle);

    // Stationary 3D painted Brembo brake caliper (does NOT spin with the wheel!)
    const caliper = new THREE.Mesh(caliperGeo, caliperMat);
    caliper.position.set(sign * (hw * 0.22), 0.015, isFront ? rimR * 0.6 : -rimR * 0.6);
    knuckle.add(caliper);

    // Spinning tire + deep-dish rim + drilled rotor + 3D spokes
    const spin = new THREE.Group();
    knuckle.add(spin);

    const tire = new THREE.Mesh(isFront ? frontTireGeo : rearTireGeo, rubberMat);
    tire.castShadow = true;
    spin.add(tire);

    const barrel = new THREE.Mesh(isFront ? frontBarrelGeo : rearBarrelGeo, chromeMat);
    if (!isRight) barrel.scale.x = -1;
    spin.add(barrel);

    const rotor = new THREE.Mesh(rotorGeo, rotorMat);
    rotor.position.x = sign * (hw * 0.22);
    rotor.rotation.y = isRight ? Math.PI / 2 : -Math.PI / 2;
    spin.add(rotor);

    const slot = { spinGroup: spin, isRight, halfW: hw, current: null as THREE.Group | null, geos: [] as THREE.BufferGeometry[] };
    spokeSlots.push(slot);
    return spin;
  };

  let activeRimStyle: RimStyle = initialTuning.rimStyle;
  const rebuildSpokes = (style: RimStyle) => {
    activeRimStyle = style;
    for (const slot of spokeSlots) {
      if (slot.current) {
        slot.spinGroup.remove(slot.current);
        for (const g of slot.geos) g.dispose();
        slot.current = null;
        slot.geos = [];
      }
      const built = buildRimSpokesGroup(style, rimR, slot.halfW, spokeMat, chromeMat, matteTrimMat);
      if (!slot.isRight) built.group.scale.x = -1;
      slot.spinGroup.add(built.group);
      slot.current = built.group;
      slot.geos = built.disposables;
    }
  };

  const frontAxSt = sampleStation(bp, bp.frontZ);
  const rearAxSt = sampleStation(bp, bp.rearZ);
  const frontTrackX = frontAxSt.halfW * (1 + bp.frontFlare) - bp.frontWheelW * 0.52;
  const rearTrackX = rearAxSt.halfW * (1 + bp.rearFlare) - bp.rearWheelW * 0.5;

  const frontLeftPivot = new THREE.Group();
  frontLeftPivot.position.set(-frontTrackX, bp.wheelR, bp.frontZ);
  const flWheel = mountWheel(frontLeftPivot, false, true, bp.frontWheelW);
  root.add(frontLeftPivot);

  const frontRightPivot = new THREE.Group();
  frontRightPivot.position.set(frontTrackX, bp.wheelR, bp.frontZ);
  const frWheel = mountWheel(frontRightPivot, true, true, bp.frontWheelW);
  root.add(frontRightPivot);

  const rlMount = new THREE.Group();
  rlMount.position.set(-rearTrackX, bp.wheelR, bp.rearZ);
  const rlWheel = mountWheel(rlMount, false, false, bp.rearWheelW);
  root.add(rlMount);

  const rrMount = new THREE.Group();
  rrMount.position.set(rearTrackX, bp.wheelR, bp.rearZ);
  const rrWheel = mountWheel(rrMount, true, false, bp.rearWheelW);
  root.add(rrMount);

  rebuildSpokes(initialTuning.rimStyle);
  const wheels = [flWheel, frWheel, rlWheel, rrWheel];

  // =========================================================================
  // 9. GROUND CONTACT SHADOW, OPTIONAL UNDERGLOW NEON & HEADLIGHT ROAD BEAMS
  // =========================================================================
  const totalLen = Math.abs(bp.rearZEnd - bp.frontZEnd);
  const shadowGeo = track(new THREE.PlaneGeometry(bp.bodyHalfW * 2 + 0.95, totalLen + 0.9));
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = track(
    new THREE.MeshBasicMaterial({
      map: assets.shadowTex,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    }),
  );
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.position.set(0, 0.056, 0);
  shadowMesh.renderOrder = 3;
  root.add(shadowMesh);

  // Neon underglow pool
  const underGeo = track(new THREE.PlaneGeometry(bp.bodyHalfW * 2 + 1.5, totalLen + 1.25));
  underGeo.rotateX(-Math.PI / 2);
  const underMat = track(
    new THREE.MeshBasicMaterial({
      map: assets.underglowTex,
      color: '#22D3EE',
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    }),
  );
  const underMesh = new THREE.Mesh(underGeo, underMat);
  underMesh.position.set(0, 0.059, 0);
  underMesh.renderOrder = 4;
  underMesh.visible = false;
  root.add(underMesh);

  // Road-projected headlight beam pool (strong at night, subtle at sunset)
  const beamGeo = track(new THREE.PlaneGeometry(7.2, 16.5));
  beamGeo.rotateX(-Math.PI / 2);
  const beamMat = track(
    new THREE.MeshBasicMaterial({
      map: assets.beamTex,
      color: spec.bodyStyle === 'ae86' ? '#FFE2B0' : '#DCEEFF',
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    }),
  );
  const beamMesh = new THREE.Mesh(beamGeo, beamMat);
  beamMesh.position.set(0, 0.062, fz - 8.2);
  beamMesh.renderOrder = 4;
  beamMesh.visible = false;
  root.add(beamMesh);

  // Subtle red brake-light road glow behind tail
  const brakePoolGeo = track(new THREE.PlaneGeometry(3.4, 3.2));
  brakePoolGeo.rotateX(-Math.PI / 2);
  const brakePoolMat = track(
    new THREE.MeshBasicMaterial({
      map: assets.glowTex,
      color: '#FF2418',
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    }),
  );
  const brakePool = new THREE.Mesh(brakePoolGeo, brakePoolMat);
  brakePool.position.set(0, 0.062, rz + 1.35);
  brakePool.renderOrder = 4;
  root.add(brakePool);

  let isNight = false;
  let rideDrop = 0;
  let activeUnderglowHex: string | null = getUnderglow(initialTuning.underglowId).hex;

  const refreshLightingState = () => {
    headlightMat.emissiveIntensity = isNight ? 3.8 : 1.7;
    headGlowMat.opacity = isNight ? 0.68 : 0.28;
    for (const sp of headSprites) {
      sp.scale.set(isNight ? 0.92 : 0.56, isNight ? 0.66 : 0.4, 1);
    }
    beamMesh.visible = isNight;
    beamMat.opacity = isNight ? 0.34 : 0;

    if (activeUnderglowHex) {
      underMat.color.set(activeUnderglowHex).multiplyScalar(isNight ? 1.45 : 1.0);
      underMat.opacity = isNight ? 0.68 : 0.22;
      underMesh.visible = true;
    } else {
      underMesh.visible = false;
      underMat.opacity = 0;
    }
  };
  refreshLightingState();

  const applyPaint = (paint: PaintFinish) => {
    for (const m of [paintMat, hullPaintMat]) {
      m.color.set(paint.hex);
      m.metalness = paint.metalness;
      m.roughness = paint.roughness;
      m.clearcoat = paint.clearcoat;
      m.clearcoatRoughness = paint.clearcoatRoughness;
      m.iridescence = paint.iridescence ?? 0;
    }
    caliperMat.color.set(paint.caliperHex);
  };

  return {
    root,
    body,
    frontLeftPivot,
    frontRightPivot,
    wheels,
    tailLightMat,
    flames,
    hoodCamOffset: {
      y: cab.frontRoofY + 0.04,
      z: cab.frontBaseZ + 0.18,
    },
    tailOffsets: {
      x: bp.bodyHalfW * 0.72,
      y: Math.max(0.58, bp.trunkY - 0.14),
      z: rz + 0.04,
    },
    updateVisuals: ({ steerVisual, wheelSpin, roll, pitch, braking, drifting, boosting, backfire, time }) => {
      body.rotation.z = roll;
      body.rotation.x = pitch;
      body.position.y = -rideDrop + Math.abs(roll) * 0.1;
      frontLeftPivot.rotation.y = steerVisual;
      frontRightPivot.rotation.y = steerVisual;
      for (let i = 0; i < 4; i++) {
        wheels[i].rotation.x = wheelSpin;
      }

      const targetEmissive = braking ? 4.2 : drifting ? 2.4 : isNight ? 1.7 : 0.85;
      tailLightMat.emissiveIntensity += (targetEmissive - tailLightMat.emissiveIntensity) * 0.3;
      const targetGlow = braking ? (isNight ? 0.85 : 0.56) : drifting ? (isNight ? 0.58 : 0.36) : isNight ? 0.42 : 0.18;
      tailGlowMat.opacity += (targetGlow - tailGlowMat.opacity) * 0.28;
      const tScale = braking ? (isNight ? 1.05 : 0.78) : isNight ? 0.68 : 0.48;
      for (let i = 0; i < tailSprites.length; i++) {
        tailSprites[i].scale.set(tScale, tScale * 0.66, 1);
      }
      const targetPool = isNight ? (braking ? 0.46 : drifting ? 0.26 : 0.16) : braking ? 0.12 : 0;
      brakePoolMat.opacity += (targetPool - brakePoolMat.opacity) * 0.25;

      const showFlame = boosting || backfire > 0.05;
      if (showFlame) {
        if (boosting) {
          flameMat.color.setRGB(1.0, 2.45, 3.5);
        } else {
          flameMat.color.setRGB(3.5, 1.5, 0.3);
        }
      }
      for (let i = 0; i < flames.length; i++) {
        const f = flames[i];
        f.visible = showFlame;
        if (showFlame) {
          const flicker = 0.78 + Math.sin(time * 62 + i * 2.1) * 0.3;
          if (boosting) {
            f.scale.set(1.05, 1.05, 1.18 + flicker * 0.58);
          } else {
            f.scale.set(0.88, 0.88, backfire * flicker * 1.25);
          }
        }
      }
    },
    setPaint: applyPaint,
    setTuning: (tuning: CarTuning) => {
      if (tuning.rimStyle !== activeRimStyle) {
        rebuildSpokes(tuning.rimStyle);
      }
      const rc = getRimColor(tuning.rimColorId);
      spokeMat.color.set(rc.hex);
      spokeMat.metalness = rc.metalness;
      spokeMat.roughness = rc.roughness;
      applySpoiler(tuning.spoilerStyle);
      activeUnderglowHex = getUnderglow(tuning.underglowId).hex;
      refreshLightingState();
    },
    setRideDrop: (drop: number) => {
      rideDrop = Math.max(0, Math.min(0.08, drop));
      body.position.y = -rideDrop;
    },
    setNightMode: (night: boolean) => {
      if (isNight === night) return;
      isNight = night;
      refreshLightingState();
    },
    dispose: () => {
      for (const slot of spokeSlots) {
        for (const g of slot.geos) g.dispose();
      }
      for (const d of disposables) d.dispose();
    },
  };
}
