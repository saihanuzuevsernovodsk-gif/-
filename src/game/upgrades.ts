import type {
  CarClass,
  CarId,
  CarSpec,
  CarUpgradeKey,
  CarUpgrades,
  CheatState,
  ComputedCarPerf,
  UpgradeLevel,
} from './types';

const SPEED_TO_KMH = 3.7;

export const MAX_UPGRADE_LEVEL: UpgradeLevel = 4;

export interface UpgradeStageInfo {
  name: string;
  cost: number;
  effectLabel: string;
}

export interface UpgradePartDef {
  key: CarUpgradeKey;
  label: string;
  shortLabel: string;
  description: string;
  /** Index 0 is stock (cost 0), indices 1..4 are purchasable stages */
  stages: [UpgradeStageInfo, UpgradeStageInfo, UpgradeStageInfo, UpgradeStageInfo, UpgradeStageInfo];
}

export const UPGRADE_PARTS: UpgradePartDef[] = [
  {
    key: 'engine',
    label: 'Двигатель',
    shortLabel: 'Мотор',
    description: 'Впуск, поршневая и рабочий объём',
    stages: [
      { name: 'Сток', cost: 0, effectLabel: 'Заводская сборка' },
      { name: 'Спорт-валы и впуск', cost: 2600, effectLabel: '+9% л.с. · +разгон' },
      { name: 'Кованая поршневая', cost: 5800, effectLabel: '+19% л.с. · +скорость' },
      { name: 'Строкер-кит', cost: 11500, effectLabel: '+31% л.с. · +тяга' },
      { name: 'Титановый билд Pro', cost: 21000, effectLabel: '+45% л.с. · макс. мощь' },
    ],
  },
  {
    key: 'turbo',
    label: 'Турбонаддув',
    shortLabel: 'Турбо',
    description: 'Турбина, интеркулер и давление буста',
    stages: [
      { name: 'Сток', cost: 0, effectLabel: 'Без доработок' },
      { name: 'Увеличенный кулер', cost: 2800, effectLabel: '+0,3 бар · блоу-офф' },
      { name: 'Гибридная турбина', cost: 6400, effectLabel: '+0,65 бар · резкий старт' },
      { name: 'Твин-турбо кит', cost: 12800, effectLabel: '+1,05 бар · +скорость' },
      { name: 'Битурбо Race', cost: 23000, effectLabel: '+1,45 бар · пик тяги' },
    ],
  },
  {
    key: 'ecu',
    label: 'Выхлоп и ЭБУ',
    shortLabel: 'ЭБУ',
    description: 'Прошивка блока, титановая трасса и отстрелы',
    stages: [
      { name: 'Сток', cost: 0, effectLabel: 'Заводская карта' },
      { name: 'Stage 1 + прямоток', cost: 2000, effectLabel: '+отклик · +отстрелы' },
      { name: 'Stage 2 + даунпайп', cost: 4600, effectLabel: '+тяга в дрифте' },
      { name: 'Stage 3 + титан', cost: 9200, effectLabel: '+нитро · попкорн' },
      { name: 'ЭБУ Motec M1', cost: 16500, effectLabel: 'Гоночная отсечка' },
    ],
  },
  {
    key: 'transmission',
    label: 'КПП и редуктор',
    shortLabel: 'КПП',
    description: 'Сцепление, блокировка LSD и ряды передач',
    stages: [
      { name: 'Сток', cost: 0, effectLabel: '6 передач' },
      { name: 'Спорт-сцепление', cost: 2100, effectLabel: '+разгон с места' },
      { name: 'Короткая пара', cost: 4800, effectLabel: '+тяга на выходе' },
      { name: 'LSD 2-Way (7 ст.)', cost: 9600, effectLabel: '7 передач · стабильный занос' },
      { name: 'Секвентальная КПП', cost: 17500, effectLabel: 'Мгновенные переключения' },
    ],
  },
  {
    key: 'suspension',
    label: 'Подвеска',
    shortLabel: 'Подвеска',
    description: 'Койловеры, занижение и угол выворота колёс',
    stages: [
      { name: 'Сток', cost: 0, effectLabel: 'Стандартный клиренс' },
      { name: 'Пружины −15 мм', cost: 1900, effectLabel: '−15 мм · меньше крен' },
      { name: 'Койловеры −30 мм', cost: 4400, effectLabel: '−30 мм · острее руль' },
      { name: 'Рычаги выворота', cost: 8800, effectLabel: '−45 мм · больше угол' },
      { name: 'Про-кит Wisefab', cost: 16000, effectLabel: '−60 мм · макс. контроль' },
    ],
  },
  {
    key: 'tires',
    label: 'Шины',
    shortLabel: 'Шины',
    description: 'Состав резины для зацепа и широкой дуги',
    stages: [
      { name: 'Сток', cost: 0, effectLabel: 'Дорожная резина' },
      { name: 'Спорт UHP', cost: 1800, effectLabel: '+зацеп на прямой' },
      { name: 'Полуслики', cost: 4200, effectLabel: 'Чище выход из дуги' },
      { name: 'Дрифт-компаунд Pro', cost: 8400, effectLabel: 'Длиннее скольжение' },
      { name: 'Гоночные слики R', cost: 15200, effectLabel: 'Идеальный баланс' },
    ],
  },
  {
    key: 'weight',
    label: 'Тормоза и вес',
    shortLabel: 'Вес',
    description: 'Тормоза Brembo и карбоновые детали кузова',
    stages: [
      { name: 'Сток', cost: 0, effectLabel: 'Полный салон' },
      { name: 'Колодки + диски', cost: 1900, effectLabel: '−30 кг · +тормоз' },
      { name: 'Brembo + ковши', cost: 4500, effectLabel: '−70 кг · +динамика' },
      { name: 'Карбоновый капот', cost: 9000, effectLabel: '−125 кг · резче вход' },
      { name: 'Полный карбон', cost: 16800, effectLabel: '−190 кг · про-тормоза' },
    ],
  },
  {
    key: 'nitro',
    label: 'Система NOS',
    shortLabel: 'Нитро',
    description: 'Мощность впрыска и скорость наполнения',
    stages: [
      { name: 'Сток', cost: 0, effectLabel: 'Базовый баллон' },
      { name: 'Форсунки Стрит', cost: 2200, effectLabel: '+тяга · +зарядка' },
      { name: 'Двойной впрыск', cost: 5000, effectLabel: 'Меньше расход нитро' },
      { name: 'Мокрый NOS Pro', cost: 9800, effectLabel: '+20% сила ускорения' },
      { name: 'Твин-баллон Race', cost: 18000, effectLabel: 'Макс. впрыск и запас' },
    ],
  },
];

export const UPGRADE_KEYS: CarUpgradeKey[] = UPGRADE_PARTS.map((p) => p.key);

const BASE_WEIGHT_KG: Record<CarId, number> = {
  gtr: 1560,
  supra: 1510,
  m3e46: 1549,
  s15: 1240,
  rx7: 1280,
  ae86: 940,
};

const BASE_BOOST_BAR: Record<CarId, number> = {
  gtr: 1.2,
  supra: 1.35,
  m3e46: 0,
  s15: 1.05,
  rx7: 1.15,
  ae86: 0,
};

export function createEmptyUpgrades(): CarUpgrades {
  return {
    engine: 0,
    turbo: 0,
    ecu: 0,
    transmission: 0,
    suspension: 0,
    tires: 0,
    weight: 0,
    nitro: 0,
  };
}

export function createMaxUpgrades(): CarUpgrades {
  return {
    engine: 4,
    turbo: 4,
    ecu: 4,
    transmission: 4,
    suspension: 4,
    tires: 4,
    weight: 4,
    nitro: 4,
  };
}

export function createDefaultUpgradesByCar(): Record<CarId, CarUpgrades> {
  return {
    gtr: createEmptyUpgrades(),
    supra: createEmptyUpgrades(),
    m3e46: createEmptyUpgrades(),
    s15: createEmptyUpgrades(),
    rx7: createEmptyUpgrades(),
    ae86: createEmptyUpgrades(),
  };
}

export function createDefaultCheats(): CheatState {
  return {
    infiniteNitro: false,
    speedMultiplier: 1,
    driftScoreMult: 1,
    godCombo: false,
    noWallSlow: false,
    freezeRivals: false,
    slowMotion: false,
    autoDrift: false,
    freeUpgrades: false,
  };
}

export function countActiveCheats(cheats: CheatState): number {
  let n = 0;
  if (cheats.infiniteNitro) n++;
  if (cheats.speedMultiplier > 1) n++;
  if (cheats.driftScoreMult > 1) n++;
  if (cheats.godCombo) n++;
  if (cheats.noWallSlow) n++;
  if (cheats.freezeRivals) n++;
  if (cheats.slowMotion) n++;
  if (cheats.autoDrift) n++;
  if (cheats.freeUpgrades) n++;
  return n;
}

export function clampUpgradeLevel(value: unknown): UpgradeLevel {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  const n = Math.round(value);
  if (n <= 0) return 0;
  if (n >= 4) return 4;
  return n as UpgradeLevel;
}

export function getUpgradeCost(key: CarUpgradeKey, currentLevel: UpgradeLevel, free = false): number | null {
  if (currentLevel >= MAX_UPGRADE_LEVEL) return null;
  if (free) return 0;
  const def = UPGRADE_PARTS.find((p) => p.key === key);
  if (!def) return null;
  return def.stages[currentLevel + 1].cost;
}

export function getCarClass(rating: number): CarClass {
  if (rating >= 920) return 'X';
  if (rating >= 820) return 'S+';
  if (rating >= 710) return 'S';
  if (rating >= 600) return 'A';
  if (rating >= 490) return 'B';
  return 'C';
}

export function getCarClassColor(cls: CarClass): string {
  switch (cls) {
    case 'X':
      return '#F43F5E';
    case 'S+':
      return '#F5B038';
    case 'S':
      return '#FB923C';
    case 'A':
      return '#38BDF8';
    case 'B':
      return '#4ADE80';
    default:
      return '#CBD5E1';
  }
}

export function computeUpgradedCar(spec: CarSpec, up: CarUpgrades): ComputedCarPerf {
  const b = spec.physics;
  const eng = up.engine;
  const trb = up.turbo;
  const ecu = up.ecu;
  const trn = up.transmission;
  const sus = up.suspension;
  const tir = up.tires;
  const wgt = up.weight;
  const nos = up.nitro;

  const hpMult =
    1 +
    [0, 0.09, 0.19, 0.31, 0.45][eng] +
    [0, 0.08, 0.18, 0.30, 0.44][trb] +
    [0, 0.04, 0.09, 0.15, 0.22][ecu];
  const powerHp = Math.round(spec.powerHp * hpMult);

  const torqueFactor = spec.engineKind === 'rotary' ? 0.92 : spec.engineKind === 'i4' ? 1.08 : 1.18;
  const torqueNm = Math.round(powerHp * torqueFactor * (1 + trb * 0.03));

  const weightDrop = [0, 30, 70, 125, 190][wgt] + tir * 6;
  const weightKg = Math.max(720, BASE_WEIGHT_KG[spec.id] - weightDrop);
  const weightRatioBonus = (BASE_WEIGHT_KG[spec.id] - weightKg) / BASE_WEIGHT_KG[spec.id]; // 0..~0.2

  const boostAdd = [0, 0.3, 0.65, 1.05, 1.45][trb];
  const baseBoost = BASE_BOOST_BAR[spec.id];
  const boostBar = baseBoost > 0 || trb > 0 ? Number((Math.max(0.45 * (trb > 0 ? 1 : 0), baseBoost) + boostAdd).toFixed(2)) : 0;
  const isTurbo = baseBoost > 0 || trb > 0;

  // Upgraded physics (real, noticeable feel without breaking track drivability)
  const maxSpeed = b.maxSpeed * (1 + eng * 0.038 + trb * 0.034 + ecu * 0.016 + trn * 0.02 + weightRatioBonus * 0.12);
  const accel = b.accel * (1 + eng * 0.048 + trb * 0.052 + ecu * 0.024 + trn * 0.036 + tir * 0.015 + weightRatioBonus * 0.38);
  const brake = b.brake * (1 + wgt * 0.075 + tir * 0.035);
  const turnRate = b.turnRate * (1 + sus * 0.045 + tir * 0.018 + weightRatioBonus * 0.15);
  const grip = b.grip * (1 + tir * 0.048 + sus * 0.022);
  // Keep driftGrip sweet: wider at high suspension/tires without turning into ice
  const driftGrip = Math.max(1.25, b.driftGrip * (1 - sus * 0.025 + tir * 0.015));
  const driftBoostRetention = Math.min(1.06, b.driftBoostRetention + ecu * 0.018 + trn * 0.018 + tir * 0.014);
  const nitroRate = b.nitroRate * (1 + nos * 0.12 + ecu * 0.06);

  const physics: CarSpec['physics'] = {
    maxSpeed,
    accel,
    brake,
    turnRate,
    driftGrip,
    grip,
    driftBoostRetention,
    nitroRate,
  };

  const topSpeedKmh = Math.round(maxSpeed * SPEED_TO_KMH);
  // Realistic 0-100 km/h estimate from acceleration & drivetrain
  const awdLaunch = spec.drivetrain === 'AWD' ? 0.91 : 1.0;
  const rawZero = (158 / accel) * awdLaunch * (1 - tir * 0.018);
  const zeroToHundred = Number(Math.max(1.7, Math.min(6.4, rawZero)).toFixed(1));

  const clampPct = (v: number) => Math.max(20, Math.min(100, Math.round(v)));
  const baseStats = {
    speed: clampPct((b.maxSpeed - 44) * 2.1),
    accel: clampPct((b.accel - 26) * 2.2),
    drift: clampPct(spec.stats.drift * 0.72),
    handling: clampPct((b.turnRate - 1.9) * 38 + (b.grip - 6) * 6),
  };
  const stats = {
    speed: clampPct((maxSpeed - 44) * 2.1),
    accel: clampPct((accel - 26) * 2.2),
    drift: clampPct(baseStats.drift + sus * 4.2 + trn * 2.8 + tir * 2.6 + ecu * 1.8),
    handling: clampPct((turnRate - 1.9) * 38 + (grip - 6) * 6 + wgt * 2.2),
  };

  const totalLevels = eng + trb + ecu + trn + sus + tir + wgt + nos;
  const basePi = Math.round(spec.powerHp * 0.36 + (1650 - BASE_WEIGHT_KG[spec.id]) * 0.12 + 275);
  const rating = Math.min(999, Math.round(basePi + totalLevels * 15.2));

  return {
    powerHp,
    torqueNm,
    weightKg,
    boostBar,
    zeroToHundred,
    topSpeedKmh,
    rating,
    carClass: getCarClass(rating),
    isTurbo,
    rideDrop: sus * 0.015,
    rollStiffness: 1 - sus * 0.11,
    maxSafeSlipBonus: sus * 0.045,
    nitroPowerMult: 1 + nos * 0.065,
    nitroDrainMult: 1 - nos * 0.1,
    popcornBonus: ecu * 0.25,
    maxGears: trn >= 3 ? 7 : 6,
    totalLevels,
    maxTotalLevels: UPGRADE_PARTS.length * MAX_UPGRADE_LEVEL,
    stats,
    baseStats,
    physics,
  };
}
