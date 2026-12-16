import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Maximize2,
  Minimize2,
  Music,
  SlidersHorizontal,
  Terminal,
  Trophy,
  Volume2,
  VolumeX,
  Wrench,
} from 'lucide-react';
import { useState } from 'react';
import { CAR_SPECS, PAINT_FINISHES, TRACK_CONFIGS } from '../game/catalog';
import { getMusicTrackMeta } from '../game/music';
import type {
  CarId,
  CarTuning,
  CarUpgradeKey,
  CarUpgrades,
  ComputedCarPerf,
  GameMode,
  MusicTrackId,
  TouchControlScheme,
  TrackId,
  TrackRecord,
} from '../game/types';
import { getCarClassColor } from '../game/upgrades';
import { formatMoney, formatRaceTime, formatRp, formatScore } from './format';
import { GarageTuningPanel } from './GarageTuningPanel';

interface MenuOverlayProps {
  trackId: TrackId;
  carId: CarId;
  paintId: string;
  tuning: CarTuning;
  upgrades: CarUpgrades;
  perf: ComputedCarPerf;
  credits: number;
  ratingPoints: number;
  playerRank: number;
  freeUpgrades: boolean;
  activeCheatCount: number;
  mode: GameMode;
  muted: boolean;
  musicEnabled: boolean;
  musicTrackId: MusicTrackId;
  showTouchControls: boolean;
  touchScheme: TouchControlScheme;
  autoThrottle: boolean;
  canFullscreen: boolean;
  isFullscreen: boolean;
  record: TrackRecord;
  onSelectTrack: (id: TrackId) => void;
  onSelectCar: (id: CarId) => void;
  onSelectPaint: (id: string) => void;
  onUpdateTuning: (patch: Partial<CarTuning>) => void;
  onBuyUpgrade: (key: CarUpgradeKey) => void;
  onSelectMode: (mode: GameMode) => void;
  onSelectTouchScheme: (scheme: TouchControlScheme) => void;
  onToggleAutoThrottle: () => void;
  onToggleMute: () => void;
  onToggleMusic: () => void;
  onStepMusicTrack: (dir: 1 | -1) => void;
  onToggleFullscreen: () => void;
  onOpenLeaderboard: () => void;
  onOpenCheats: () => void;
  onStart: () => void;
}

const SCHEME_OPTIONS: Array<{ id: TouchControlScheme; label: string }> = [
  { id: 'slider', label: 'Слайдер' },
  { id: 'buttons', label: 'Кнопки' },
  { id: 'wheel', label: 'Руль' },
];

export function MenuOverlay({
  trackId,
  carId,
  paintId,
  tuning,
  upgrades,
  perf,
  credits,
  ratingPoints,
  playerRank,
  freeUpgrades,
  activeCheatCount,
  mode,
  muted,
  musicEnabled,
  musicTrackId,
  showTouchControls,
  touchScheme,
  autoThrottle,
  canFullscreen,
  isFullscreen,
  record,
  onSelectTrack,
  onSelectCar,
  onSelectPaint,
  onUpdateTuning,
  onBuyUpgrade,
  onSelectMode,
  onSelectTouchScheme,
  onToggleAutoThrottle,
  onToggleMute,
  onToggleMusic,
  onStepMusicTrack,
  onToggleFullscreen,
  onOpenLeaderboard,
  onOpenCheats,
  onStart,
}: MenuOverlayProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [tuningOpen, setTuningOpen] = useState(false);
  const [controlsOpen, setControlsOpen] = useState(false);

  const activeTrack = TRACK_CONFIGS.find((t) => t.id === trackId) ?? TRACK_CONFIGS[0];
  const activeCar = CAR_SPECS.find((c) => c.id === carId) ?? CAR_SPECS[0];
  const activePaint = PAINT_FINISHES.find((p) => p.id === paintId) ?? PAINT_FINISHES[0];
  const activeMusic = getMusicTrackMeta(musicTrackId);
  const musicActive = musicEnabled && !muted;

  const handleToggleCollapse = () => {
    setCollapsed((prev) => {
      const next = !prev;
      if (next) {
        setTuningOpen(false);
        setControlsOpen(false);
      }
      return next;
    });
  };

  const handleToggleTuning = () => {
    setTuningOpen((prev) => {
      const next = !prev;
      if (next) setControlsOpen(false);
      return next;
    });
  };

  const handleToggleControls = () => {
    setControlsOpen((prev) => {
      const next = !prev;
      if (next) setTuningOpen(false);
      return next;
    });
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between">
      {/* Subtle top edge scrim for crisp white typography over bright skies */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 h-28 bg-gradient-to-b from-[#0A0D12]/78 via-[#0A0D12]/30 to-transparent"
      />

      {/* Top row: Brand wordmark + compact record readout & utility buttons */}
      <div className="safe-top relative z-10 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-3xl font-bold tracking-tight text-white uppercase leading-none sm:text-5xl [@media(max-height:480px)]:text-2xl">
            Апекс Дрифт
          </h1>
          <p className="mt-1 text-[11px] font-medium tracking-wide text-white/82 sm:text-sm [@media(max-height:480px)]:hidden">
            {showTouchControls
              ? 'Покрути машину пальцем · выбери трассу и авто'
              : 'Четыре трассы · Шесть реальных авто · Тюнинг'}
          </p>
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2 shrink-0">
          <div className="hidden xl:flex items-center gap-2 rounded-xl border border-white/14 bg-[#0E1116]/86 px-3.5 py-2.5 text-xs text-white/85 tabular-nums">
            {record.bestDriftScore > 0 || record.bestRaceTime !== null ? (
              <>
                <span className="text-white/58">Рекорд</span>
                <span className="font-semibold text-white">{formatScore(record.bestDriftScore)}</span>
                {record.bestRank && (
                  <>
                    <span aria-hidden="true" className="text-white/35">·</span>
                    <span className="font-display text-sm font-bold text-[#F5B038]">Ранг {record.bestRank}</span>
                  </>
                )}
                {record.bestRaceTime !== null && (
                  <>
                    <span aria-hidden="true" className="text-white/35">·</span>
                    <span className="font-mono text-white/90">{formatRaceTime(record.bestRaceTime)}</span>
                  </>
                )}
              </>
            ) : (
              <span className="text-white/65">Рекорд трассы не установлен</span>
            )}
          </div>

          <button
            type="button"
            onClick={onOpenLeaderboard}
            title="Открыть рейтинг и таблицу рекордов"
            className="flex h-11 items-center gap-1.5 rounded-xl border border-white/14 bg-[#0E1116]/88 px-2.5 text-xs text-white/90 tabular-nums transition-colors hover:bg-[#1A2029] hover:text-white active:scale-95 whitespace-nowrap sm:gap-2 sm:px-3.5"
          >
            <span className="font-semibold text-[#F5B038]">{formatMoney(credits)}</span>
            <span aria-hidden="true" className="hidden text-white/30 sm:inline">·</span>
            <span className="hidden font-semibold text-[#38BDF8] sm:inline">{formatRp(ratingPoints)}</span>
            <span aria-hidden="true" className="hidden text-white/30 sm:inline">·</span>
            <span className="hidden font-display text-sm font-bold text-white/90 sm:inline">#{playerRank}</span>
          </button>

          {canFullscreen && (
            <button
              type="button"
              onClick={onToggleFullscreen}
              aria-label={isFullscreen ? 'Выйти из полноэкранного режима' : 'На весь экран'}
              title={isFullscreen ? 'Свернуть экран' : 'На весь экран'}
              className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/14 bg-[#0E1116]/86 text-white/90 transition-colors hover:bg-[#1A2029] hover:text-white active:scale-95 shrink-0"
            >
              {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            </button>
          )}

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Включить звук' : 'Выключить звук'}
            title={muted ? 'Включить звук (M)' : 'Выключить звук (M)'}
            className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/14 bg-[#0E1116]/86 text-white/90 transition-colors hover:bg-[#1A2029] hover:text-white active:scale-95 shrink-0"
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Unified collapsible bottom control dock */}
      <div className="safe-bottom relative z-10 flex flex-col items-center">
        <div className="mb-1.5 flex max-w-full flex-wrap items-center justify-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={handleToggleCollapse}
            className="pointer-events-auto flex h-9 items-center gap-1.5 rounded-lg border border-white/14 bg-[#0E1116]/90 px-3 text-xs font-medium text-white/84 transition-colors hover:bg-[#191F28] hover:text-white whitespace-nowrap shrink-0"
          >
            {collapsed ? (
              <>
                <ChevronUp className="h-3.5 w-3.5" />
                <span>Открыть гараж</span>
              </>
            ) : (
              <>
                <ChevronDown className="h-3.5 w-3.5" />
                <span>Свернуть</span>
              </>
            )}
          </button>

          {!collapsed && (
            <button
              type="button"
              onClick={handleToggleTuning}
              className={`pointer-events-auto flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                tuningOpen
                  ? 'border-[#F5B038]/65 bg-[#1B160D]/94 text-[#FCD34D]'
                  : 'border-white/14 bg-[#0E1116]/90 text-white/86 hover:bg-[#191F28] hover:text-white'
              }`}
            >
              <Wrench className="h-3.5 w-3.5" />
              <span>Тюнинг</span>
              {perf.totalLevels > 0 && (
                <span className="text-[11px] font-semibold text-[#F5B038] tabular-nums">
                  {perf.totalLevels}/{perf.maxTotalLevels}
                </span>
              )}
              <span
                aria-hidden="true"
                className="ml-0.5 h-2.5 w-2.5 rounded-xs border border-white/40"
                style={{ backgroundColor: activePaint.hex }}
              />
            </button>
          )}

          {!collapsed && (
            <button
              type="button"
              onClick={onOpenLeaderboard}
              className="pointer-events-auto flex h-9 items-center gap-1.5 rounded-lg border border-white/14 bg-[#0E1116]/90 px-3 text-xs font-medium text-white/86 transition-colors hover:bg-[#191F28] hover:text-white whitespace-nowrap shrink-0"
            >
              <Trophy className="h-3.5 w-3.5 text-[#F5B038]" />
              <span>Рейтинг</span>
            </button>
          )}

          {!collapsed && (
            <button
              type="button"
              onClick={onOpenCheats}
              title="Чит-меню (F9)"
              className={`pointer-events-auto flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                activeCheatCount > 0
                  ? 'border-[#F5B038]/65 bg-[#1B160D]/94 text-[#FCD34D]'
                  : 'border-white/14 bg-[#0E1116]/90 text-white/86 hover:bg-[#191F28] hover:text-white'
              }`}
            >
              <Terminal className="h-3.5 w-3.5" />
              <span>Читы{activeCheatCount > 0 ? ` · ${activeCheatCount}` : ''}</span>
            </button>
          )}

          {!collapsed && showTouchControls && (
            <button
              type="button"
              onClick={handleToggleControls}
              className={`pointer-events-auto flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                controlsOpen
                  ? 'border-[#F5B038]/65 bg-[#1B160D]/94 text-[#FCD34D]'
                  : 'border-white/14 bg-[#0E1116]/90 text-white/84 hover:bg-[#191F28] hover:text-white'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Управление</span>
            </button>
          )}

          {/* Compact soundtrack switcher */}
          <div className="pointer-events-auto flex h-9 items-center rounded-lg border border-white/14 bg-[#0E1116]/90 text-xs shrink-0">
            <button
              type="button"
              onClick={() => onStepMusicTrack(-1)}
              aria-label="Предыдущий трек"
              className="flex h-full w-7 items-center justify-center rounded-l-lg text-white/70 transition-colors hover:bg-white/8 hover:text-white"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={onToggleMusic}
              title={`${activeMusic.title} · ${activeMusic.genre} · ${musicEnabled ? 'выключить музыку' : 'включить музыку'}`}
              aria-label={musicEnabled ? 'Выключить музыку' : 'Включить музыку'}
              className={`flex h-full items-center gap-1.5 px-1.5 font-medium tracking-wide transition-colors whitespace-nowrap ${
                musicActive ? 'text-white/90 hover:text-white' : 'text-white/42 line-through hover:text-white/70'
              }`}
            >
              <Music className={`h-3 w-3 shrink-0 ${musicActive ? 'text-[#F5B038]' : 'text-white/40'}`} />
              <span className="max-w-[116px] truncate sm:max-w-[144px]">{activeMusic.title}</span>
            </button>
            <button
              type="button"
              onClick={() => onStepMusicTrack(1)}
              aria-label="Следующий трек"
              className="flex h-full w-7 items-center justify-center rounded-r-lg text-white/70 transition-colors hover:bg-white/8 hover:text-white"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Garage tuning & realistic performance upgrades panel */}
        {!collapsed && tuningOpen && (
          <GarageTuningPanel
            car={activeCar}
            paintId={paintId}
            tuning={tuning}
            upgrades={upgrades}
            perf={perf}
            credits={credits}
            freeUpgrades={freeUpgrades}
            onSelectPaint={onSelectPaint}
            onUpdateTuning={onUpdateTuning}
            onBuyUpgrade={onBuyUpgrade}
          />
        )}

        {/* Optional compact touch-control settings bar right above the dock */}
        {!collapsed && controlsOpen && showTouchControls && (
          <div className="pointer-events-auto mb-2 flex w-full max-w-[1160px] flex-wrap items-center justify-between gap-2.5 rounded-xl border border-white/15 bg-[#0F131A]/95 px-3.5 py-2.5 text-xs">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-white/75 whitespace-nowrap">Руль</span>
              <div className="flex items-center gap-1 rounded-lg bg-[#181E28] p-1">
                {SCHEME_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onSelectTouchScheme(opt.id)}
                    className={`h-8 rounded-md px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                      touchScheme === opt.id
                        ? 'bg-[#F4F5F7] text-[#101318]'
                        : 'text-white/70 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={onToggleAutoThrottle}
              className={`flex h-9 items-center gap-2 rounded-lg border px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                autoThrottle
                  ? 'border-[#F5B038]/55 bg-[#1E180D] text-[#FCD34D]'
                  : 'border-white/14 bg-[#181E28] text-white/75'
              }`}
            >
              <span>Автогаз: {autoThrottle ? 'Вкл' : 'Выкл'}</span>
            </button>
          </div>
        )}

        <div
          className={`pointer-events-auto w-full max-w-[1160px] rounded-2xl border border-white/15 bg-[#0E1116]/92 shadow-[0_18px_50px_rgba(0,0,0,0.54)] ${
            collapsed ? 'hidden' : 'block'
          }`}
        >
          <div className="grid grid-cols-1 gap-2.5 p-3 sm:gap-3 sm:p-4 lg:grid-cols-[0.95fr_1.35fr_auto] lg:items-center lg:gap-0 lg:p-0 [@media(max-height:480px)]:grid-cols-[0.9fr_1.25fr_auto] [@media(max-height:480px)]:items-center [@media(max-height:480px)]:gap-2 [@media(max-height:480px)]:p-2.5">
            {/* Track selector (4 tracks) */}
            <div className="min-w-0 lg:border-r lg:border-white/10 lg:px-5 lg:py-4">
              <div className="mb-1.5 flex items-baseline justify-between gap-2 text-xs [@media(max-height:480px)]:mb-1">
                <span className="truncate font-semibold text-white/92">{activeTrack.name}</span>
                <span className="truncate text-white/56 tabular-nums shrink-0">
                  {record.bestDriftScore > 0
                    ? `рек. ${formatScore(record.bestDriftScore)}`
                    : `${activeTrack.location} · ${activeTrack.lengthLabel}`}
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1 rounded-xl bg-[#161B23] p-1">
                {TRACK_CONFIGS.map((track) => {
                  const selected = track.id === trackId;
                  return (
                    <button
                      key={track.id}
                      type="button"
                      onClick={() => onSelectTrack(track.id)}
                      className={`h-10 rounded-lg px-1 text-[11px] font-semibold transition-colors whitespace-nowrap truncate sm:px-2 sm:text-xs ${
                        selected
                          ? 'bg-[#F4F5F7] text-[#101318]'
                          : 'text-white/75 hover:bg-white/6 hover:text-white'
                      }`}
                    >
                      {track.shortName}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Car selector (6 real-world cars, swipeable on narrow screens) */}
            <div className="min-w-0 lg:border-r lg:border-white/10 lg:px-5 lg:py-4">
              <div className="mb-1.5 flex items-baseline justify-between gap-2 text-xs [@media(max-height:480px)]:mb-1">
                <span className="flex min-w-0 items-baseline gap-1.5">
                  <span
                    className="font-display text-sm font-bold shrink-0 tabular-nums"
                    style={{ color: getCarClassColor(perf.carClass) }}
                  >
                    {perf.carClass} {perf.rating}
                  </span>
                  <span className="truncate font-semibold text-white/92">{activeCar.name}</span>
                </span>
                <span className="truncate text-white/60 tabular-nums shrink-0 [@media(max-height:480px)]:hidden">
                  <span className="hidden sm:inline">
                    {activeCar.year} · {activeCar.engine} ·{' '}
                  </span>
                  <span className={perf.powerHp > activeCar.powerHp ? 'font-semibold text-[#F5B038]' : ''}>
                    {perf.powerHp} л.с.
                  </span>{' '}
                  · {activeCar.drivetrain}
                </span>
              </div>
              <div className="flex gap-1 overflow-x-auto no-scrollbar touch-pan-x snap-x rounded-xl bg-[#161B23] p-1">
                {CAR_SPECS.map((car) => {
                  const selected = car.id === carId;
                  return (
                    <button
                      key={car.id}
                      type="button"
                      onClick={() => onSelectCar(car.id)}
                      className={`h-10 shrink-0 snap-start rounded-lg px-2.5 text-[11px] font-semibold transition-colors whitespace-nowrap sm:px-3 sm:text-xs xl:flex-1 [@media(max-height:480px)]:px-2 [@media(max-height:480px)]:text-[10px] ${
                        selected
                          ? 'bg-[#F4F5F7] text-[#101318]'
                          : 'text-white/75 hover:bg-white/6 hover:text-white'
                      }`}
                    >
                      {car.shortName}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Mode toggle + primary CTA */}
            <div className="flex items-center gap-2 lg:flex-col lg:items-stretch lg:px-5 lg:py-4 [@media(max-height:480px)]:flex-col [@media(max-height:480px)]:items-stretch">
              <div className="grid grid-cols-2 gap-1 rounded-xl bg-[#161B23] p-1 shrink-0 lg:w-48 [@media(max-height:480px)]:w-40">
                <button
                  type="button"
                  onClick={() => onSelectMode('race')}
                  className={`h-10 rounded-lg px-2 text-[11px] font-semibold transition-colors whitespace-nowrap lg:h-8 sm:text-xs [@media(max-height:480px)]:h-7 ${
                    mode === 'race'
                      ? 'bg-[#2A313D] text-white'
                      : 'text-white/65 hover:text-white'
                  }`}
                >
                  Гонка · {activeTrack.lapsRace}
                </button>
                <button
                  type="button"
                  onClick={() => onSelectMode('drift')}
                  className={`h-10 rounded-lg px-2 text-[11px] font-semibold transition-colors whitespace-nowrap lg:h-8 sm:text-xs [@media(max-height:480px)]:h-7 ${
                    mode === 'drift'
                      ? 'bg-[#2A313D] text-white'
                      : 'text-white/65 hover:text-white'
                  }`}
                >
                  Дрифт · {activeTrack.lapsDrift}
                </button>
              </div>

              <button
                type="button"
                onClick={onStart}
                className="flex h-12 flex-1 items-center justify-center rounded-xl bg-[#E03A2F] px-5 text-sm font-bold tracking-wide text-white transition-colors hover:bg-[#EE4B40] active:bg-[#C72F25] whitespace-nowrap shrink-0 lg:h-11 [@media(max-height:480px)]:h-10"
              >
                Начать заезд
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
