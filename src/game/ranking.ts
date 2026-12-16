import { getCarSpec } from './catalog';
import type {
  CarId,
  DriftRank,
  GameMode,
  SavedState,
  TrackId,
} from './types';

export interface RatingTier {
  id: string;
  name: string;
  division: string;
  minRp: number;
  nextMinRp: number | null;
  color: string;
  progress: number; // 0..1 within current tier
}

const TIER_DEFS: Array<Omit<RatingTier, 'progress'>> = [
  { id: 'rookie', name: 'Новичок', division: 'Лига III', minRp: 0, nextMinRp: 1150, color: '#CBD5E1' },
  { id: 'street', name: 'Уличный', division: 'Лига II', minRp: 1150, nextMinRp: 1400, color: '#4ADE80' },
  { id: 'drifter', name: 'Дрифтер', division: 'Лига I', minRp: 1400, nextMinRp: 1700, color: '#38BDF8' },
  { id: 'pro', name: 'Профи', division: 'Мастер', minRp: 1700, nextMinRp: 2050, color: '#A78BFA' },
  { id: 'elite', name: 'Элита', division: 'Гран-при', minRp: 2050, nextMinRp: 2450, color: '#FB923C' },
  { id: 'legend', name: 'Легенда', division: 'Апекс', minRp: 2450, nextMinRp: null, color: '#F5B038' },
];

export function getRatingTier(rp: number): RatingTier {
  const safe = Math.max(0, Math.round(rp));
  let matched = TIER_DEFS[0];
  for (const t of TIER_DEFS) {
    if (safe >= t.minRp) matched = t;
  }
  const progress =
    matched.nextMinRp === null
      ? 1
      : Math.max(0, Math.min(1, (safe - matched.minRp) / Math.max(1, matched.nextMinRp - matched.minRp)));
  return { ...matched, progress };
}

interface RivalProfile {
  id: string;
  name: string;
  carId: CarId;
  color: string;
  ratingPoints: number;
  wins: number;
  races: number;
  bestScore: number;
}

const CHAMPIONSHIP_RIVALS: RivalProfile[] = [
  { id: 'rv-kenji', name: 'Кэндзи М.', carId: 'gtr', color: '#2563EB', ratingPoints: 2680, wins: 48, races: 61, bestScore: 34200 },
  { id: 'rv-takumi', name: 'Такуми К.', carId: 'ae86', color: '#F8FAFC', ratingPoints: 2490, wins: 42, races: 56, bestScore: 31800 },
  { id: 'rv-ren', name: 'Рэн Сато', carId: 'rx7', color: '#EAB308', ratingPoints: 2210, wins: 34, races: 50, bestScore: 27400 },
  { id: 'rv-dmitry', name: 'Дмитрий К.', carId: 'supra', color: '#F97316', ratingPoints: 1960, wins: 27, races: 44, bestScore: 24100 },
  { id: 'rv-alexey', name: 'Алексей В.', carId: 'm3e46', color: '#94A3B8', ratingPoints: 1740, wins: 22, races: 39, bestScore: 20800 },
  { id: 'rv-hiro', name: 'Хиро Т.', carId: 's15', color: '#EF4444', ratingPoints: 1560, wins: 17, races: 34, bestScore: 18500 },
  { id: 'rv-arina', name: 'Арина С.', carId: 'rx7', color: '#8B5CF6', ratingPoints: 1390, wins: 13, races: 29, bestScore: 15900 },
  { id: 'rv-timur', name: 'Тимур А.', carId: 'gtr', color: '#06B6D4', ratingPoints: 1240, wins: 10, races: 26, bestScore: 13200 },
  { id: 'rv-max', name: 'Максим Л.', carId: 'supra', color: '#FB7185', ratingPoints: 1110, wins: 7, races: 22, bestScore: 10800 },
  { id: 'rv-yuki', name: 'Юки Н.', carId: 's15', color: '#10B981', ratingPoints: 960, wins: 4, races: 17, bestScore: 8400 },
  { id: 'rv-artem', name: 'Артём Р.', carId: 'm3e46', color: '#64748B', ratingPoints: 840, wins: 2, races: 13, bestScore: 6100 },
];

export interface GlobalLeaderboardRow {
  rank: number;
  id: string;
  name: string;
  carName: string;
  color: string;
  ratingPoints: number;
  tier: RatingTier;
  wins: number;
  bestScore: number;
  isPlayer: boolean;
}

export function buildGlobalLeaderboard(saved: SavedState): {
  rows: GlobalLeaderboardRow[];
  playerRank: number;
} {
  const activeCar = getCarSpec(saved.carId);
  const combined: Array<Omit<GlobalLeaderboardRow, 'rank' | 'tier'>> = [
    ...CHAMPIONSHIP_RIVALS.map((r) => ({
      id: r.id,
      name: r.name,
      carName: getCarSpec(r.carId).shortName,
      color: r.color,
      ratingPoints: r.ratingPoints,
      wins: r.wins,
      bestScore: r.bestScore,
      isPlayer: false,
    })),
    {
      id: 'player',
      name: saved.playerName.trim() || 'Игрок',
      carName: activeCar.shortName,
      color: '#F5B038',
      ratingPoints: Math.max(0, Math.round(saved.ratingPoints)),
      wins: saved.stats.wins,
      bestScore: saved.stats.bestScore,
      isPlayer: true,
    },
  ];

  combined.sort((a, b) => {
    if (b.ratingPoints !== a.ratingPoints) return b.ratingPoints - a.ratingPoints;
    if (b.wins !== a.wins) return b.wins - a.wins;
    return a.isPlayer ? -1 : b.isPlayer ? 1 : 0;
  });

  let playerRank = combined.length;
  const rows: GlobalLeaderboardRow[] = combined.map((entry, idx) => {
    if (entry.isPlayer) playerRank = idx + 1;
    return {
      ...entry,
      rank: idx + 1,
      tier: getRatingTier(entry.ratingPoints),
    };
  });

  return { rows, playerRank };
}

interface TrackBenchmark {
  driftTop: number;
  driftStep: number;
  timeBest: number;
  timeStep: number;
}

const TRACK_BENCHMARKS: Record<TrackId, TrackBenchmark> = {
  tokyo: { driftTop: 29500, driftStep: 3600, timeBest: 74.8, timeStep: 4.9 },
  akagi: { driftTop: 27800, driftStep: 3400, timeBest: 61.4, timeStep: 4.2 },
  minato: { driftTop: 24600, driftStep: 3000, timeBest: 68.9, timeStep: 4.5 },
  solaris: { driftTop: 32400, driftStep: 3900, timeBest: 72.2, timeStep: 4.7 },
};

const TRACK_RIVAL_ORDER: Record<TrackId, string[]> = {
  tokyo: ['rv-kenji', 'rv-dmitry', 'rv-ren', 'rv-timur', 'rv-alexey', 'rv-max', 'rv-yuki'],
  akagi: ['rv-takumi', 'rv-ren', 'rv-hiro', 'rv-kenji', 'rv-arina', 'rv-alexey', 'rv-yuki'],
  minato: ['rv-ren', 'rv-kenji', 'rv-hiro', 'rv-dmitry', 'rv-arina', 'rv-max', 'rv-artem'],
  solaris: ['rv-dmitry', 'rv-kenji', 'rv-alexey', 'rv-takumi', 'rv-timur', 'rv-max', 'rv-artem'],
};

export interface TrackLeaderboardRow {
  rank: number;
  id: string;
  name: string;
  carName: string;
  color: string;
  value: number; // drift score or race time in seconds
  isPlayer: boolean;
}

export function buildTrackLeaderboard(
  saved: SavedState,
  trackId: TrackId,
  metric: 'drift' | 'time',
): { rows: TrackLeaderboardRow[]; playerRank: number | null } {
  const bench = TRACK_BENCHMARKS[trackId];
  const order = TRACK_RIVAL_ORDER[trackId];
  const list: Array<Omit<TrackLeaderboardRow, 'rank'>> = [];

  order.forEach((rvId, idx) => {
    const rv = CHAMPIONSHIP_RIVALS.find((r) => r.id === rvId);
    if (!rv) return;
    const jitter = ((idx * 37 + trackId.charCodeAt(0)) % 5) - 2;
    const val =
      metric === 'drift'
        ? Math.max(2500, Math.round((bench.driftTop - idx * bench.driftStep + jitter * 220) / 50) * 50)
        : Number((bench.timeBest + idx * bench.timeStep + jitter * 0.28).toFixed(2));
    list.push({
      id: rv.id,
      name: rv.name,
      carName: getCarSpec(rv.carId).shortName,
      color: rv.color,
      value: val,
      isPlayer: false,
    });
  });

  const rec = saved.records[trackId];
  const hasPlayer =
    metric === 'drift' ? rec.bestDriftScore > 0 : rec.bestRaceTime !== null && rec.bestRaceTime > 0;
  if (hasPlayer) {
    list.push({
      id: 'player',
      name: saved.playerName.trim() || 'Игрок',
      carName: getCarSpec(saved.carId).shortName,
      color: '#F5B038',
      value: metric === 'drift' ? rec.bestDriftScore : (rec.bestRaceTime as number),
      isPlayer: true,
    });
  }

  list.sort((a, b) => (metric === 'drift' ? b.value - a.value : a.value - b.value));

  let playerRank: number | null = null;
  const rows = list.map((item, idx) => {
    if (item.isPlayer) playerRank = idx + 1;
    return { ...item, rank: idx + 1 };
  });

  return { rows, playerRank };
}

export function computeRaceRewards(params: {
  mode: GameMode;
  position: number;
  driftScore: number;
  rank: DriftRank;
  clipsHit: number;
  isNewBestScore: boolean;
  isNewBestTime: boolean;
  cheated: boolean;
}): { creditsEarned: number; rpDelta: number } {
  const { mode, position, driftScore, rank, clipsHit, isNewBestScore, isNewBestTime } = params;
  const rankCredits = rank === 'S' ? 2800 : rank === 'A' ? 1600 : rank === 'B' ? 750 : 250;
  const placeCredits =
    mode === 'race'
      ? position === 1
        ? 4500
        : position === 2
          ? 2800
          : position === 3
            ? 1600
            : 900
      : 1800;
  const driftCredits = Math.min(25000, Math.round(driftScore * 0.24));
  const clipCredits = clipsHit * 180;
  const creditsEarned = Math.round((placeCredits + rankCredits + driftCredits + clipCredits) / 10) * 10;

  const rankRp = rank === 'S' ? 75 : rank === 'A' ? 42 : rank === 'B' ? 18 : 5;
  const placeRp =
    mode === 'race'
      ? position === 1
        ? 95
        : position === 2
          ? 48
          : position === 3
            ? 18
            : -12
      : 45;
  const recordRp = (isNewBestScore ? 28 : 0) + (isNewBestTime ? 22 : 0);
  const rpDelta = placeRp + rankRp + recordRp;

  return { creditsEarned, rpDelta };
}
