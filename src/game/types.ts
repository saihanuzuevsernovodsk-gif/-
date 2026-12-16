export type TrackId = 'akagi' | 'minato' | 'solaris' | 'tokyo';
export type CarId = 'gtr' | 'supra' | 'm3e46' | 's15' | 'rx7' | 'ae86';
export type GameMode = 'race' | 'drift';
export type GamePhase = 'menu' | 'countdown' | 'racing' | 'paused' | 'finished';
export type CameraMode = 'chase' | 'hood' | 'elevated';
export type DriftRank = 'S' | 'A' | 'B' | 'C';
export type TouchControlScheme = 'slider' | 'buttons' | 'wheel';
export type MusicTrackId = 'shibuya' | 'wangan' | 'akagi' | 'solaris';
export type GraphicsQuality = 'ultra' | 'standard';

export type RimStyle = 'te37' | 'bbs' | 'five';
export type RimColorId = 'silver' | 'bronze' | 'black' | 'gold';
export type SpoilerStyle = 'stock' | 'gt' | 'ducktail';
export type UnderglowId = 'none' | 'cyan' | 'amber' | 'crimson' | 'violet';

export interface CarTuning {
  rimStyle: RimStyle;
  rimColorId: RimColorId;
  spoilerStyle: SpoilerStyle;
  underglowId: UnderglowId;
}

export interface PaintFinish {
  id: string;
  name: string;
  hex: string;
  accentHex: string;
  rimHex: string;
  caliperHex: string;
  metalness: number;
  roughness: number;
  clearcoat: number;
  clearcoatRoughness: number;
  iridescence?: number;
}

export interface RimColorOption {
  id: RimColorId;
  name: string;
  hex: string;
  metalness: number;
  roughness: number;
}

export interface UnderglowOption {
  id: UnderglowId;
  name: string;
  hex: string | null;
}

export interface CarSpec {
  id: CarId;
  brand: string;
  name: string;
  shortName: string;
  year: number;
  engine: string;
  powerHp: number;
  drivetrain: 'RWD' | 'AWD';
  isRhd: boolean;
  plateText: string;
  plateStyle: 'jp' | 'eu';
  subtitle: string;
  defaultPaintId: string;
  defaultRimStyle: RimStyle;
  defaultRimColorId: RimColorId;
  bodyStyle: 'gtr' | 'supra' | 'm3e46' | 's15' | 'rx7' | 'ae86';
  engineTone: number; // base frequency multiplier
  engineKind: 'i6' | 'rotary' | 'i4';
  stats: {
    speed: number; // 0-100 display
    drift: number; // 0-100 display
    accel: number; // 0-100 display
  };
  physics: {
    maxSpeed: number; // world units/sec (~m/s, display * 3.8 => km/h)
    accel: number;
    brake: number;
    turnRate: number;
    driftGrip: number; // lower = wider slide
    grip: number;
    driftBoostRetention: number;
    nitroRate: number; // gain multiplier
  };
}

export interface TrackTheme {
  isNight?: boolean;
  wetAsphalt?: boolean;
  skyZenith: string;
  skyHorizon: string;
  sunColor: string;
  sunDirection: [number, number, number];
  fogColor: string;
  fogDensity: number;
  sunIntensity: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  rimColor: string;
  rimIntensity: number;
  asphaltBase: string;
  asphaltLine: string;
  shoulderColor: string;
  curbPrimary: string;
  curbSecondary: string;
  terrainKind: 'mountain' | 'harbor' | 'canyon' | 'city';
  groundLow: string;
  groundMid: string;
  groundHigh: string;
  waterColor?: string;
}

export interface TrackConfig {
  id: TrackId;
  name: string;
  shortName: string;
  location: string;
  difficulty: string;
  lengthLabel: string;
  roadHalfWidth: number;
  shoulderWidth: number;
  lapsRace: number;
  lapsDrift: number;
  rankThresholds: {
    S: number;
    A: number;
    B: number;
  };
  controlPoints: Array<[number, number]>; // [x, z]
  theme: TrackTheme;
}

export interface ClippingZone {
  id: number;
  startIdx: number;
  endIdx: number;
  side: 1 | -1; // +1 = right outer, -1 = left outer
  midS: number;
}

export interface TrackSample {
  x: number;
  z: number;
  tx: number; // unit tangent x
  tz: number; // unit tangent z
  rx: number; // unit right x (t × up)
  rz: number; // unit right z
  s: number; // cumulative arc length
  curvature: number; // signed: + right turn, - left turn
}

export interface MinimapCar {
  id: string;
  x: number; // 0..100 normalized SVG coords
  y: number;
  heading: number;
  color: string;
  isPlayer: boolean;
}

export interface DriftCallout {
  id: number;
  text: string;
  subtext?: string;
  tone: 'bonus' | 'bank' | 'warn';
}

export interface StandingEntry {
  id: string;
  name: string;
  carName: string;
  color: string;
  isPlayer: boolean;
  position: number;
  finishTime: number; // seconds
  finished: boolean;
  driftScore: number;
}

export type CarUpgradeKey =
  | 'engine'
  | 'turbo'
  | 'ecu'
  | 'transmission'
  | 'suspension'
  | 'tires'
  | 'weight'
  | 'nitro';

export type UpgradeLevel = 0 | 1 | 2 | 3 | 4;

export type CarUpgrades = Record<CarUpgradeKey, UpgradeLevel>;

export type CarClass = 'C' | 'B' | 'A' | 'S' | 'S+' | 'X';

export interface ComputedCarPerf {
  powerHp: number;
  torqueNm: number;
  weightKg: number;
  boostBar: number;
  zeroToHundred: number;
  topSpeedKmh: number;
  rating: number;
  carClass: CarClass;
  isTurbo: boolean;
  rideDrop: number;
  rollStiffness: number;
  maxSafeSlipBonus: number;
  nitroPowerMult: number;
  nitroDrainMult: number;
  popcornBonus: number;
  maxGears: number;
  totalLevels: number;
  maxTotalLevels: number;
  stats: {
    speed: number;
    accel: number;
    drift: number;
    handling: number;
  };
  baseStats: {
    speed: number;
    accel: number;
    drift: number;
    handling: number;
  };
  physics: CarSpec['physics'];
}

export interface CheatState {
  infiniteNitro: boolean;
  speedMultiplier: number; // 1 | 1.25 | 1.5 | 2 | 2.5
  driftScoreMult: number; // 1 | 2 | 5 | 10
  godCombo: boolean;
  noWallSlow: boolean;
  freezeRivals: boolean;
  slowMotion: boolean;
  autoDrift: boolean;
  freeUpgrades: boolean;
}

export interface RunHistoryEntry {
  id: string;
  trackId: TrackId;
  mode: GameMode;
  carId: CarId;
  driftScore: number;
  raceTime: number;
  position: number;
  rank: DriftRank;
  rpDelta: number;
  creditsEarned: number;
  cheated: boolean;
  timestamp: number;
}

export interface RaceRewardSummary {
  creditsEarned: number;
  rpDelta: number;
  cheated: boolean;
  isNewBestScore: boolean;
  isNewBestTime: boolean;
}

export interface PlayerStats {
  races: number;
  wins: number;
  totalDrift: number;
  bestCombo: number;
  bestScore: number;
}

export interface HudSnapshot {
  phase: GamePhase;
  mode: GameMode;
  countdownValue: number; // 3, 2, 1, 0 (GO)
  speedKmh: number;
  gear: number;
  rpmRatio: number; // 0..1
  nitro: number; // 0..100
  isBoosting: boolean;
  lap: number;
  totalLaps: number;
  position: number;
  totalCars: number;
  raceTime: number;
  totalDriftScore: number;
  pendingDriftScore: number;
  driftMultiplier: number;
  driftGraceRatio: number; // 0..1
  driftAngleDeg: number;
  isDrifting: boolean;
  bestCombo: number;
  clipsHit: number;
  wrongWay: boolean;
  cameraMode: CameraMode;
  callout: DriftCallout | null;
  minimapCars: MinimapCar[];
  standings: StandingEntry[];
  rank: DriftRank;
  isNewBestScore: boolean;
  isNewBestTime: boolean;
  lastReward: RaceRewardSummary | null;
}

export interface TrackRecord {
  bestDriftScore: number;
  bestRaceTime: number | null;
  bestRank: DriftRank | null;
}

export interface SavedState {
  playerName: string;
  credits: number;
  ratingPoints: number;
  trackId: TrackId;
  carId: CarId;
  paintId: string;
  tuning: CarTuning;
  upgradesByCar: Record<CarId, CarUpgrades>;
  mode: GameMode;
  cameraMode: CameraMode;
  muted: boolean;
  musicEnabled: boolean;
  musicTrackId: MusicTrackId;
  graphicsQuality: GraphicsQuality;
  touchScheme: TouchControlScheme;
  autoThrottle: boolean;
  records: Record<TrackId, TrackRecord>;
  stats: PlayerStats;
  runHistory: RunHistoryEntry[];
}

export interface InputState {
  throttle: boolean;
  brake: boolean;
  left: boolean;
  right: boolean;
  handbrake: boolean;
  nitro: boolean;
  /** Optional continuous analog steering in [-1 (right), +1 (left)]. When null, falls back to left/right booleans. */
  steerAxis?: number | null;
}
