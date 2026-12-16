import type {
  CameraMode,
  CarId,
  CarTuning,
  CarUpgrades,
  DriftRank,
  GraphicsQuality,
  MusicTrackId,
  PlayerStats,
  RimColorId,
  RimStyle,
  RunHistoryEntry,
  SavedState,
  SpoilerStyle,
  TouchControlScheme,
  TrackId,
  TrackRecord,
  UnderglowId,
} from './types';
import { clampUpgradeLevel, createDefaultUpgradesByCar, createEmptyUpgrades, UPGRADE_KEYS } from './upgrades';

const STORAGE_KEY = 'apex_drift_save_v1';
const MAX_HISTORY_ENTRIES = 20;

const RANK_ORDER: Record<DriftRank, number> = { C: 0, B: 1, A: 2, S: 3 };
const VALID_TRACKS: TrackId[] = ['tokyo', 'akagi', 'minato', 'solaris'];
const VALID_CARS: CarId[] = ['gtr', 'supra', 'm3e46', 's15', 'rx7', 'ae86'];
const VALID_CAMERAS: CameraMode[] = ['chase', 'hood', 'elevated'];
const VALID_RIM_STYLES: RimStyle[] = ['te37', 'bbs', 'five'];
const VALID_RIM_COLORS: RimColorId[] = ['silver', 'bronze', 'black', 'gold'];
const VALID_SPOILERS: SpoilerStyle[] = ['stock', 'gt', 'ducktail'];
const VALID_UNDERGLOW: UnderglowId[] = ['none', 'cyan', 'amber', 'crimson', 'violet'];
const VALID_MUSIC: MusicTrackId[] = ['shibuya', 'wangan', 'akagi', 'solaris'];
const VALID_RANKS: DriftRank[] = ['S', 'A', 'B', 'C'];

function emptyRecord(): TrackRecord {
  return { bestDriftScore: 0, bestRaceTime: null, bestRank: null };
}

function emptyStats(): PlayerStats {
  return { races: 0, wins: 0, totalDrift: 0, bestCombo: 0, bestScore: 0 };
}

function safeNonNeg(value: unknown, fallback = 0): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.round(value));
}

function sanitizeUpgrades(raw: unknown): CarUpgrades {
  const base = createEmptyUpgrades();
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Record<string, unknown>;
  for (const key of UPGRADE_KEYS) {
    base[key] = clampUpgradeLevel(obj[key]);
  }
  return base;
}

function sanitizeHistory(raw: unknown): RunHistoryEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: RunHistoryEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Partial<RunHistoryEntry>;
    if (!VALID_TRACKS.includes(r.trackId as TrackId)) continue;
    if (!VALID_CARS.includes(r.carId as CarId)) continue;
    const rank = VALID_RANKS.includes(r.rank as DriftRank) ? (r.rank as DriftRank) : 'C';
    out.push({
      id: typeof r.id === 'string' && r.id.length > 0 ? r.id : `run-${out.length}`,
      trackId: r.trackId as TrackId,
      mode: r.mode === 'drift' ? 'drift' : 'race',
      carId: r.carId as CarId,
      driftScore: safeNonNeg(r.driftScore),
      raceTime: typeof r.raceTime === 'number' && Number.isFinite(r.raceTime) ? Math.max(0, r.raceTime) : 0,
      position: Math.max(1, Math.min(4, safeNonNeg(r.position, 1))),
      rank,
      rpDelta: typeof r.rpDelta === 'number' && Number.isFinite(r.rpDelta) ? Math.round(r.rpDelta) : 0,
      creditsEarned: safeNonNeg(r.creditsEarned),
      cheated: Boolean(r.cheated),
      timestamp: safeNonNeg(r.timestamp, Date.now()),
    });
    if (out.length >= MAX_HISTORY_ENTRIES) break;
  }
  return out;
}

export function isLikelyTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const anyCoarse = window.matchMedia?.('(any-pointer: coarse)').matches ?? false;
  const points = typeof navigator !== 'undefined' ? navigator.maxTouchPoints > 0 : false;
  return coarse || (anyCoarse && points && window.innerWidth <= 1180);
}

export function getDefaultSavedState(): SavedState {
  const touch = isLikelyTouchDevice();
  return {
    playerName: 'Игрок',
    credits: 12000,
    ratingPoints: 1000,
    trackId: 'tokyo',
    carId: 'gtr',
    paintId: 'cobalt',
    tuning: {
      rimStyle: 'te37',
      rimColorId: 'bronze',
      spoilerStyle: 'stock',
      underglowId: 'cyan',
    },
    upgradesByCar: createDefaultUpgradesByCar(),
    mode: 'race',
    cameraMode: 'chase',
    muted: false,
    musicEnabled: true,
    musicTrackId: 'shibuya',
    graphicsQuality: 'ultra',
    touchScheme: 'slider',
    autoThrottle: touch,
    records: {
      tokyo: emptyRecord(),
      akagi: emptyRecord(),
      minato: emptyRecord(),
      solaris: emptyRecord(),
    },
    stats: emptyStats(),
    runHistory: [],
  };
}

export function loadSavedState(): SavedState {
  const fallback = getDefaultSavedState();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<SavedState>;
    const trackId = VALID_TRACKS.includes(parsed.trackId as TrackId)
      ? (parsed.trackId as TrackId)
      : fallback.trackId;
    const carId = VALID_CARS.includes(parsed.carId as CarId)
      ? (parsed.carId as CarId)
      : fallback.carId;
    const mode = parsed.mode === 'drift' ? 'drift' : 'race';
    const cameraMode = VALID_CAMERAS.includes(parsed.cameraMode as CameraMode)
      ? (parsed.cameraMode as CameraMode)
      : fallback.cameraMode;
    const validSchemes: TouchControlScheme[] = ['slider', 'buttons', 'wheel'];
    const touchScheme = validSchemes.includes(parsed.touchScheme as TouchControlScheme)
      ? (parsed.touchScheme as TouchControlScheme)
      : fallback.touchScheme;
    const autoThrottle =
      typeof parsed.autoThrottle === 'boolean' ? parsed.autoThrottle : fallback.autoThrottle;

    const pt = (parsed.tuning ?? {}) as Partial<CarTuning>;
    const tuning: CarTuning = {
      rimStyle: VALID_RIM_STYLES.includes(pt.rimStyle as RimStyle)
        ? (pt.rimStyle as RimStyle)
        : fallback.tuning.rimStyle,
      rimColorId: VALID_RIM_COLORS.includes(pt.rimColorId as RimColorId)
        ? (pt.rimColorId as RimColorId)
        : fallback.tuning.rimColorId,
      spoilerStyle: VALID_SPOILERS.includes(pt.spoilerStyle as SpoilerStyle)
        ? (pt.spoilerStyle as SpoilerStyle)
        : fallback.tuning.spoilerStyle,
      underglowId: VALID_UNDERGLOW.includes(pt.underglowId as UnderglowId)
        ? (pt.underglowId as UnderglowId)
        : fallback.tuning.underglowId,
    };

    const rawUp = (parsed.upgradesByCar ?? {}) as Record<string, unknown>;
    const upgradesByCar = createDefaultUpgradesByCar();
    for (const cid of VALID_CARS) {
      upgradesByCar[cid] = sanitizeUpgrades(rawUp[cid]);
    }

    const records: Record<TrackId, TrackRecord> = {
      tokyo: { ...emptyRecord(), ...(parsed.records?.tokyo ?? {}) },
      akagi: { ...emptyRecord(), ...(parsed.records?.akagi ?? {}) },
      minato: { ...emptyRecord(), ...(parsed.records?.minato ?? {}) },
      solaris: { ...emptyRecord(), ...(parsed.records?.solaris ?? {}) },
    };

    const rawStats = (parsed.stats ?? {}) as Partial<PlayerStats>;
    const maxRecScore = Math.max(
      records.tokyo.bestDriftScore,
      records.akagi.bestDriftScore,
      records.minato.bestDriftScore,
      records.solaris.bestDriftScore,
    );
    const stats: PlayerStats = {
      races: safeNonNeg(rawStats.races),
      wins: safeNonNeg(rawStats.wins),
      totalDrift: safeNonNeg(rawStats.totalDrift),
      bestCombo: safeNonNeg(rawStats.bestCombo),
      bestScore: Math.max(safeNonNeg(rawStats.bestScore), maxRecScore),
    };

    const musicTrackId = VALID_MUSIC.includes(parsed.musicTrackId as MusicTrackId)
      ? (parsed.musicTrackId as MusicTrackId)
      : fallback.musicTrackId;
    const graphicsQuality: GraphicsQuality =
      parsed.graphicsQuality === 'standard' ? 'standard' : 'ultra';

    const cleanName =
      typeof parsed.playerName === 'string'
        ? parsed.playerName.trim().slice(0, 18) || fallback.playerName
        : fallback.playerName;

    return {
      playerName: cleanName,
      credits: typeof parsed.credits === 'number' ? Math.min(99999999, safeNonNeg(parsed.credits, fallback.credits)) : fallback.credits,
      ratingPoints:
        typeof parsed.ratingPoints === 'number'
          ? Math.min(99999, safeNonNeg(parsed.ratingPoints, fallback.ratingPoints))
          : fallback.ratingPoints,
      trackId,
      carId,
      paintId: typeof parsed.paintId === 'string' ? parsed.paintId : fallback.paintId,
      tuning,
      upgradesByCar,
      mode,
      cameraMode,
      muted: Boolean(parsed.muted),
      musicEnabled: typeof parsed.musicEnabled === 'boolean' ? parsed.musicEnabled : true,
      musicTrackId,
      graphicsQuality,
      touchScheme,
      autoThrottle,
      records,
      stats,
      runHistory: sanitizeHistory(parsed.runHistory),
    };
  } catch {
    return fallback;
  }
}

export function persistSavedState(state: SavedState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore quota or storage restriction errors
  }
}

export function updateTrackRecord(
  current: TrackRecord,
  driftScore: number,
  raceTime: number | null,
  rank: DriftRank,
): { next: TrackRecord; isNewBestScore: boolean; isNewBestTime: boolean } {
  const isNewBestScore = driftScore > current.bestDriftScore && driftScore > 0;
  const isNewBestTime =
    raceTime !== null && (current.bestRaceTime === null || raceTime < current.bestRaceTime);
  const bestRank =
    current.bestRank === null || RANK_ORDER[rank] > RANK_ORDER[current.bestRank]
      ? rank
      : current.bestRank;

  return {
    next: {
      bestDriftScore: isNewBestScore ? driftScore : current.bestDriftScore,
      bestRaceTime: isNewBestTime ? raceTime : current.bestRaceTime,
      bestRank,
    },
    isNewBestScore,
    isNewBestTime,
  };
}
