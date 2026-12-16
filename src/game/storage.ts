import type {
  CameraMode,
  CarId,
  CarTuning,
  DriftRank,
  GraphicsQuality,
  MusicTrackId,
  RimColorId,
  RimStyle,
  SavedState,
  SpoilerStyle,
  TouchControlScheme,
  TrackId,
  TrackRecord,
  UnderglowId,
} from './types';

const STORAGE_KEY = 'apex_drift_save_v1';

const RANK_ORDER: Record<DriftRank, number> = { C: 0, B: 1, A: 2, S: 3 };
const VALID_TRACKS: TrackId[] = ['tokyo', 'akagi', 'minato', 'solaris'];
const VALID_CARS: CarId[] = ['gtr', 'supra', 'm3e46', 's15', 'rx7', 'ae86'];
const VALID_CAMERAS: CameraMode[] = ['chase', 'hood', 'elevated'];
const VALID_RIM_STYLES: RimStyle[] = ['te37', 'bbs', 'five'];
const VALID_RIM_COLORS: RimColorId[] = ['silver', 'bronze', 'black', 'gold'];
const VALID_SPOILERS: SpoilerStyle[] = ['stock', 'gt', 'ducktail'];
const VALID_UNDERGLOW: UnderglowId[] = ['none', 'cyan', 'amber', 'crimson', 'violet'];
const VALID_MUSIC: MusicTrackId[] = ['shibuya', 'wangan', 'akagi', 'solaris'];

function emptyRecord(): TrackRecord {
  return { bestDriftScore: 0, bestRaceTime: null, bestRank: null };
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
    trackId: 'tokyo',
    carId: 'gtr',
    paintId: 'cobalt',
    tuning: {
      rimStyle: 'te37',
      rimColorId: 'bronze',
      spoilerStyle: 'stock',
      underglowId: 'cyan',
    },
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

    const records: Record<TrackId, TrackRecord> = {
      tokyo: { ...emptyRecord(), ...(parsed.records?.tokyo ?? {}) },
      akagi: { ...emptyRecord(), ...(parsed.records?.akagi ?? {}) },
      minato: { ...emptyRecord(), ...(parsed.records?.minato ?? {}) },
      solaris: { ...emptyRecord(), ...(parsed.records?.solaris ?? {}) },
    };

    const musicTrackId = VALID_MUSIC.includes(parsed.musicTrackId as MusicTrackId)
      ? (parsed.musicTrackId as MusicTrackId)
      : fallback.musicTrackId;
    const graphicsQuality: GraphicsQuality =
      parsed.graphicsQuality === 'standard' ? 'standard' : 'ultra';

    return {
      trackId,
      carId,
      paintId: typeof parsed.paintId === 'string' ? parsed.paintId : fallback.paintId,
      tuning,
      mode,
      cameraMode,
      muted: Boolean(parsed.muted),
      musicEnabled: typeof parsed.musicEnabled === 'boolean' ? parsed.musicEnabled : true,
      musicTrackId,
      graphicsQuality,
      touchScheme,
      autoThrottle,
      records,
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
