import { ChevronLeft, ChevronRight, Music, Terminal, Trophy } from 'lucide-react';
import { getMusicTrackMeta } from '../game/music';
import type {
  GraphicsQuality,
  HudSnapshot,
  MusicTrackId,
  TouchControlScheme,
  TrackConfig,
} from '../game/types';
import { formatMoney, formatPlace, formatRaceTime, formatScore, formatSignedRp } from './format';

const SCHEME_OPTIONS: Array<{ id: TouchControlScheme; label: string }> = [
  { id: 'slider', label: 'Слайдер' },
  { id: 'buttons', label: 'Кнопки' },
  { id: 'wheel', label: 'Руль' },
];

interface PauseModalProps {
  track: TrackConfig;
  carName: string;
  cameraMode: HudSnapshot['cameraMode'];
  muted: boolean;
  musicEnabled: boolean;
  musicTrackId: MusicTrackId;
  graphicsQuality: GraphicsQuality;
  showTouchControls: boolean;
  touchScheme: TouchControlScheme;
  autoThrottle: boolean;
  activeCheatCount: number;
  onResume: () => void;
  onRestart: () => void;
  onToggleCamera: () => void;
  onToggleMute: () => void;
  onToggleMusic: () => void;
  onStepMusicTrack: (dir: 1 | -1) => void;
  onToggleGraphics: () => void;
  onOpenCheats: () => void;
  onSelectTouchScheme: (scheme: TouchControlScheme) => void;
  onToggleAutoThrottle: () => void;
  onToggleTouchControls: () => void;
  onMenu: () => void;
}

export function PauseModal({
  track,
  carName,
  cameraMode,
  muted,
  musicEnabled,
  musicTrackId,
  graphicsQuality,
  showTouchControls,
  touchScheme,
  autoThrottle,
  activeCheatCount,
  onResume,
  onRestart,
  onToggleCamera,
  onToggleMute,
  onToggleMusic,
  onStepMusicTrack,
  onToggleGraphics,
  onOpenCheats,
  onSelectTouchScheme,
  onToggleAutoThrottle,
  onToggleTouchControls,
  onMenu,
}: PauseModalProps) {
  const activeMusic = getMusicTrackMeta(musicTrackId);
  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center bg-[#090B0F]/72 p-4">
      <div className="max-h-[92dvh] w-full max-w-sm overflow-y-auto rounded-2xl border border-white/15 bg-[#101319] p-5 shadow-[0_24px_60px_rgba(0,0,0,0.6)] sm:p-6">
        <h2 className="font-display text-3xl font-bold uppercase tracking-tight text-white">
          Пауза
        </h2>
        <p className="mt-1 text-xs text-white/62">
          {track.name} · {carName}
        </p>

        <div className="mt-5 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onResume}
            className="flex h-12 items-center justify-center rounded-xl bg-[#E03A2F] px-4 text-sm font-bold text-white transition-colors hover:bg-[#EE4B40]"
          >
            Продолжить
          </button>
          <button
            type="button"
            onClick={onRestart}
            className="flex h-11 items-center justify-center rounded-xl border border-white/14 bg-[#171C24] px-4 text-sm font-semibold text-white/90 transition-colors hover:bg-[#202733]"
          >
            Начать заново
          </button>

          {/* Touch control customization */}
          <div className="mt-1 border-t border-white/10 pt-3">
            <div className="mb-1.5 flex items-center justify-between text-xs text-white/68">
              <span className="font-semibold">Сенсорный руль</span>
              <button
                type="button"
                onClick={onToggleTouchControls}
                className="text-[11px] font-semibold text-white/85 underline underline-offset-2"
              >
                {showTouchControls ? 'Скрыть кнопки' : 'Показать кнопки'}
              </button>
            </div>

            {showTouchControls && (
              <div className="flex flex-col gap-2">
                <div className="grid grid-cols-3 gap-1 rounded-xl bg-[#171C24] p-1">
                  {SCHEME_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onSelectTouchScheme(opt.id)}
                      className={`h-9 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                        touchScheme === opt.id
                          ? 'bg-[#F4F5F7] text-[#101318]'
                          : 'text-white/70 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={onToggleAutoThrottle}
                  className={`flex h-10 items-center justify-center rounded-xl border px-3 text-xs font-semibold transition-colors ${
                    autoThrottle
                      ? 'border-[#F5B038]/50 bg-[#1E180D] text-[#FCD34D]'
                      : 'border-white/14 bg-[#171C24] text-white/82'
                  }`}
                >
                  Автогаз: {autoThrottle ? 'Включён' : 'Выключен'}
                </button>
              </div>
            )}
          </div>

          {/* Music selector row */}
          <div className="flex h-10 items-center rounded-xl border border-white/14 bg-[#171C24] text-xs">
            <button
              type="button"
              onClick={() => onStepMusicTrack(-1)}
              aria-label="Предыдущий трек"
              className="flex h-full w-10 items-center justify-center rounded-l-xl text-white/75 transition-colors hover:bg-[#202733] hover:text-white shrink-0"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onToggleMusic}
              className={`flex h-full min-w-0 flex-1 items-center justify-center gap-1.5 px-2 font-semibold transition-colors ${
                musicEnabled && !muted ? 'text-white/90 hover:text-white' : 'text-white/48 hover:text-white/75'
              }`}
            >
              <Music className={`h-3.5 w-3.5 shrink-0 ${musicEnabled && !muted ? 'text-[#F5B038]' : 'text-white/40'}`} />
              <span className="truncate">{activeMusic.title}</span>
              <span className="text-white/45 shrink-0">· {musicEnabled ? 'Вкл' : 'Выкл'}</span>
            </button>
            <button
              type="button"
              onClick={() => onStepMusicTrack(1)}
              aria-label="Следующий трек"
              className="flex h-full w-10 items-center justify-center rounded-r-xl text-white/75 transition-colors hover:bg-[#202733] hover:text-white shrink-0"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onToggleCamera}
              className="flex h-10 items-center justify-center rounded-xl border border-white/14 bg-[#171C24] px-3 text-xs font-semibold text-white/85 transition-colors hover:bg-[#202733] whitespace-nowrap"
            >
              Камера: {cameraMode === 'chase' ? 'Погоня' : cameraMode === 'hood' ? 'Капот' : 'Обзор'}
            </button>
            <button
              type="button"
              onClick={onToggleMute}
              className="flex h-10 items-center justify-center rounded-xl border border-white/14 bg-[#171C24] px-3 text-xs font-semibold text-white/85 transition-colors hover:bg-[#202733] whitespace-nowrap"
            >
              Звук: {muted ? 'Выкл' : 'Вкл'}
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onToggleGraphics}
              className="flex h-10 items-center justify-center rounded-xl border border-white/14 bg-[#171C24] px-3 text-xs font-semibold text-white/85 transition-colors hover:bg-[#202733] whitespace-nowrap"
            >
              Графика: {graphicsQuality === 'ultra' ? 'Ультра' : 'Стандарт'}
            </button>
            <button
              type="button"
              onClick={onOpenCheats}
              className={`flex h-10 items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                activeCheatCount > 0
                  ? 'border-[#F5B038]/55 bg-[#1E180D] text-[#FCD34D] hover:bg-[#282012]'
                  : 'border-white/14 bg-[#171C24] text-white/85 hover:bg-[#202733]'
              }`}
            >
              <Terminal className="h-3.5 w-3.5 shrink-0" />
              <span>Чит-меню{activeCheatCount > 0 ? ` · ${activeCheatCount}` : ''}</span>
            </button>
          </div>
          <button
            type="button"
            onClick={onMenu}
            className="mt-1 flex h-10 items-center justify-center rounded-xl px-4 text-sm font-medium text-white/68 transition-colors hover:bg-white/6 hover:text-white"
          >
            Выйти в гараж
          </button>
        </div>
      </div>
    </div>
  );
}

interface FinishModalProps {
  hud: HudSnapshot;
  track: TrackConfig;
  carName: string;
  onRestart: () => void;
  onOpenLeaderboard: () => void;
  onMenu: () => void;
}

export function FinishModal({
  hud,
  track,
  carName,
  onRestart,
  onOpenLeaderboard,
  onMenu,
}: FinishModalProps) {
  const playerStanding = hud.standings.find((s) => s.isPlayer);
  const headline =
    hud.mode === 'race' && playerStanding
      ? formatPlace(playerStanding.position)
      : 'Заезд завершён';

  const rankColor =
    hud.rank === 'S'
      ? 'text-[#F5B038]'
      : hud.rank === 'A'
        ? 'text-[#4ADE80]'
        : hud.rank === 'B'
          ? 'text-[#60A5FA]'
          : 'text-white/75';

  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center bg-[#090B0F]/74 p-3 sm:p-4">
      <div className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-white/15 bg-[#101319] p-5 shadow-[0_24px_60px_rgba(0,0,0,0.65)] sm:p-6">
        <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-3.5">
          <div>
            <p className="text-xs font-medium text-white/58">
              {track.name} · {carName}
              {(hud.isNewBestScore || hud.isNewBestTime) && (
                <span className="ml-2 font-semibold text-[#F5B038]">Новый рекорд</span>
              )}
            </p>
            <h2 className="font-display mt-1 text-3xl font-bold uppercase tracking-tight text-white sm:text-4xl">
              {headline}
            </h2>
          </div>

          <div className="flex flex-col items-end leading-none">
            <span className="text-[11px] font-medium text-white/55">Ранг</span>
            <span className={`font-display mt-1 text-4xl font-bold sm:text-5xl ${rankColor}`}>
              {hud.rank}
            </span>
          </div>
        </div>

        {/* 4 compact KPI metrics */}
        <div className="grid grid-cols-2 gap-y-3 border-b border-white/10 py-3.5 tabular-nums sm:grid-cols-4">
          <div className="pr-3 sm:border-r sm:border-white/10">
            <div className="text-[11px] text-white/56">Очки дрифта</div>
            <div className="font-display mt-0.5 text-2xl font-bold text-[#F5B038]">
              {formatScore(hud.totalDriftScore)}
            </div>
          </div>
          <div className="sm:border-r sm:border-white/10 sm:px-3">
            <div className="text-[11px] text-white/56">Лучшая серия</div>
            <div className="font-display mt-0.5 text-2xl font-bold text-white">
              {formatScore(hud.bestCombo)}
            </div>
          </div>
          <div className="pr-3 sm:border-r sm:border-white/10 sm:px-3">
            <div className="text-[11px] text-white/56">Время</div>
            <div className="font-mono mt-1 text-base font-semibold text-white">
              {formatRaceTime(hud.raceTime)}
            </div>
          </div>
          <div className="sm:pl-3">
            <div className="text-[11px] text-white/56">Клиппинги</div>
            <div className="font-display mt-0.5 text-2xl font-bold text-white">
              {hud.clipsHit}
            </div>
          </div>
        </div>

        {/* Race rewards strip */}
        {hud.lastReward && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 py-2.5 text-xs tabular-nums">
            <span className="text-white/62">
              Награда за заезд
              {hud.lastReward.cheated && (
                <span className="ml-1.5 text-[#F5B038]/85">· с читами</span>
              )}
            </span>
            <span className="flex items-center gap-2 font-semibold">
              <span className="text-[#4ADE80]">+{formatMoney(hud.lastReward.creditsEarned)}</span>
              <span aria-hidden="true" className="text-white/30">·</span>
              <span
                className={hud.lastReward.rpDelta >= 0 ? 'text-[#38BDF8]' : 'text-[#F87171]'}
              >
                {formatSignedRp(hud.lastReward.rpDelta)}
              </span>
            </span>
          </div>
        )}

        {/* Race standings table */}
        {hud.mode === 'race' && hud.standings.length > 0 && (
          <div className="mt-3.5 overflow-hidden rounded-xl border border-white/10">
            <table className="w-full border-collapse text-left text-xs tabular-nums">
              <thead>
                <tr className="border-b border-white/10 bg-[#151921] text-white/56">
                  <th className="px-3 py-2 font-medium">#</th>
                  <th className="px-3 py-2 font-medium">Пилот</th>
                  <th className="px-3 py-2 font-medium">Машина</th>
                  <th className="px-3 py-2 text-right font-medium">Время</th>
                </tr>
              </thead>
              <tbody>
                {hud.standings.map((row) => (
                  <tr
                    key={row.id}
                    className={`border-b border-white/6 last:border-b-0 ${
                      row.isPlayer ? 'bg-white/8 text-white font-semibold' : 'text-white/78'
                    }`}
                  >
                    <td className="px-3 py-2 font-display text-sm">{row.position}</td>
                    <td className="px-3 py-2">
                      <span className="inline-flex items-center gap-2">
                        <span
                          aria-hidden="true"
                          className="h-2.5 w-2.5 rounded-xs shrink-0"
                          style={{ backgroundColor: row.color }}
                        />
                        {row.name}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-white/62">{row.carName}</td>
                    <td className="px-3 py-2 text-right font-mono">
                      {formatRaceTime(row.finishTime)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="mt-5 flex flex-wrap items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onOpenLeaderboard}
            className="flex h-12 items-center justify-center gap-1.5 rounded-xl border border-white/14 bg-[#171C24] px-4 text-sm font-semibold text-white/88 transition-colors hover:bg-[#202733] whitespace-nowrap sm:mr-auto"
          >
            <Trophy className="h-4 w-4 text-[#F5B038] shrink-0" />
            <span>Рейтинг</span>
          </button>
          <button
            type="button"
            onClick={onMenu}
            className="flex h-12 flex-1 items-center justify-center rounded-xl border border-white/14 bg-[#171C24] px-5 text-sm font-semibold text-white/90 transition-colors hover:bg-[#202733] whitespace-nowrap sm:flex-initial"
          >
            В гараж
          </button>
          <button
            type="button"
            onClick={onRestart}
            className="flex h-12 flex-1 items-center justify-center rounded-xl bg-[#E03A2F] px-6 text-sm font-bold text-white transition-colors hover:bg-[#EE4B40] whitespace-nowrap sm:flex-initial"
          >
            Ещё раз
          </button>
        </div>
      </div>
    </div>
  );
}

export function WebGlFallback() {
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#11141A] p-6">
      <div className="max-w-md rounded-2xl border border-white/14 bg-[#171C24] p-6 text-center">
        <h1 className="font-display text-3xl font-bold uppercase text-white">Апекс Дрифт</h1>
        <p className="mt-3 text-sm text-white/72">
          Не удалось запустить 3D-графику WebGL. Проверьте аппаратное ускорение в настройках браузера и обновите страницу.
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-5 h-11 rounded-xl bg-[#E03A2F] px-5 text-sm font-semibold text-white hover:bg-[#EE4B40]"
        >
          Обновить страницу
        </button>
      </div>
    </div>
  );
}
