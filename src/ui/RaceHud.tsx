import { Camera, Pause, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import type { HudSnapshot, InputState, TouchControlScheme } from '../game/types';
import { formatRaceTime, formatScore } from './format';
import { TouchControls } from './TouchControls';

type ButtonKey = Exclude<keyof InputState, 'steerAxis'>;

interface RaceHudProps {
  hud: HudSnapshot;
  minimapPath: string;
  muted: boolean;
  showTouchControls: boolean;
  touchScheme: TouchControlScheme;
  autoThrottle: boolean;
  onToggleCamera: () => void;
  onToggleMute: () => void;
  onPause: () => void;
  onRespawn: () => void;
  onTouchInput: (key: ButtonKey, pressed: boolean) => void;
  onTouchSteer: (axis: number | null) => void;
}

export function RaceHud({
  hud,
  minimapPath,
  muted,
  showTouchControls,
  touchScheme,
  autoThrottle,
  onToggleCamera,
  onToggleMute,
  onPause,
  onRespawn,
  onTouchInput,
  onTouchSteer,
}: RaceHudProps) {
  const showCombo = hud.pendingDriftScore > 15;
  const rpmColor =
    hud.rpmRatio > 0.87 ? '#EF4444' : hud.rpmRatio > 0.72 ? '#F59E0B' : '#F4F5F7';
  const nitroColor = hud.isBoosting ? '#38BDF8' : hud.nitro > 25 ? '#F5B038' : '#7C8594';

  return (
    <div className="safe-area-hud pointer-events-none fixed inset-0 z-10 flex flex-col justify-between">
      {/* Top row: Telemetry | Minimap & utility buttons */}
      <div className="flex items-start justify-between gap-2">
        {/* Top-left compact telemetry bar */}
        <div className="flex flex-col gap-1.5 min-w-0">
          <div className="relative flex flex-wrap items-center gap-x-2.5 gap-y-1 overflow-hidden rounded-xl border border-white/14 bg-[#0E1116]/84 px-2.5 py-2 text-white tabular-nums sm:gap-x-3.5 sm:px-3.5">
            {hud.mode === 'race' && (
              <>
                <div className="flex items-baseline gap-0.5">
                  <span className="font-display text-xl font-bold leading-none sm:text-2xl">
                    {hud.position}
                  </span>
                  <span className="text-[11px] font-medium text-white/55">/{hud.totalCars}</span>
                </div>
                <div aria-hidden="true" className="h-5 w-px bg-white/14" />
              </>
            )}

            <div className="flex flex-col leading-tight">
              <span className="text-[10px] font-medium text-white/56">Круг</span>
              <span className="font-display text-base font-semibold leading-none sm:text-lg">
                {hud.lap}/{hud.totalLaps}
              </span>
            </div>

            <div aria-hidden="true" className="h-5 w-px bg-white/14" />

            <div className="flex flex-col leading-tight">
              <span className="text-[10px] font-medium text-white/56">Дрифт</span>
              <span className="font-display text-base font-semibold leading-none text-[#F5B038] sm:text-lg">
                {formatScore(hud.totalDriftScore)}
              </span>
            </div>

            <div aria-hidden="true" className="hidden h-5 w-px bg-white/14 sm:block" />

            <div className="hidden flex-col leading-tight sm:flex">
              <span className="text-[10px] font-medium text-white/56">Время</span>
              <span className="font-mono text-sm font-semibold leading-tight text-white/95">
                {formatRaceTime(hud.raceTime)}
              </span>
            </div>

            {/* Inline speed on touch devices so the bottom half stays 100% clear for driving */}
            {showTouchControls && (
              <>
                <div aria-hidden="true" className="hidden h-5 w-px bg-white/14 min-[460px]:block" />
                <div className="hidden items-baseline gap-1 min-[460px]:flex">
                  <span className="font-display text-xl font-bold leading-none text-white sm:text-2xl">
                    {hud.speedKmh}
                  </span>
                  <span className="text-[10px] text-white/55">км/ч</span>
                  <span className="ml-0.5 font-display text-sm font-bold text-[#F5B038]">
                    {hud.gear}
                  </span>
                </div>
                {/* Slim bottom RPM hairline */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] origin-left"
                  style={{
                    transform: `scaleX(${hud.rpmRatio})`,
                    backgroundColor: rpmColor,
                  }}
                />
              </>
            )}
          </div>

          {/* Ultra-compact speed & time sub-strip on narrow portrait phones */}
          {showTouchControls && (
            <div className="flex w-fit items-center gap-2 rounded-lg border border-white/12 bg-[#0E1116]/76 px-2.5 py-1 text-xs tabular-nums min-[460px]:hidden">
              <span className="font-display text-base font-bold leading-none text-white">
                {hud.speedKmh}
              </span>
              <span className="text-[10px] text-white/55">км/ч</span>
              <span aria-hidden="true" className="text-white/25">·</span>
              <span className="font-display text-sm font-bold leading-none text-[#F5B038]">
                {hud.isDrifting ? `${hud.driftAngleDeg}°` : `G${hud.gear}`}
              </span>
              <span aria-hidden="true" className="text-white/25">·</span>
              <span className="font-mono text-[11px] text-white/82">
                {formatRaceTime(hud.raceTime)}
              </span>
            </div>
          )}
        </div>

        {/* Top-center dynamic drift combo, countdown & wrong-way banner */}
        <div className="pointer-events-none fixed inset-x-0 top-[max(5.2rem,calc(env(safe-area-inset-top)+4.5rem))] flex flex-col items-center sm:top-[max(0.85rem,env(safe-area-inset-top))]">
          {hud.phase === 'countdown' && hud.countdownValue > 0 && (
            <div
              key={hud.countdownValue}
              className="animate-countdown-beat mt-6 flex flex-col items-center sm:mt-8 [@media(max-height:460px)]:mt-2"
            >
              <span className="font-display text-7xl font-bold leading-none text-white drop-shadow-[0_8px_24px_rgba(0,0,0,0.68)] sm:text-8xl">
                {hud.countdownValue}
              </span>
              <span className="mt-2 rounded-md border border-white/14 bg-[#0E1116]/86 px-3 py-1 text-xs font-semibold text-white/88">
                Приготовьтесь
              </span>
            </div>
          )}

          {hud.wrongWay && hud.phase === 'racing' && (
            <button
              type="button"
              onClick={onRespawn}
              className="pointer-events-auto rounded-lg border border-[#F87171]/55 bg-[#7F1D1D]/92 px-3.5 py-2 text-xs font-bold tracking-wide text-white sm:text-sm"
            >
              Неверное направление · {showTouchControls ? 'Нажми для сброса' : 'R — сброс'}
            </button>
          )}

          {showCombo && !hud.wrongWay && (
            <div className="flex min-w-[148px] flex-col items-center rounded-xl border border-white/16 bg-[#0E1116]/86 px-3.5 py-1.5 tabular-nums sm:min-w-[172px] sm:px-4 sm:py-2">
              <div className="flex items-baseline gap-1.5 sm:gap-2">
                <span className="font-display text-2xl font-bold leading-none text-white sm:text-4xl">
                  +{formatScore(hud.pendingDriftScore)}
                </span>
                <span
                  className={`font-display text-lg font-bold leading-none sm:text-2xl ${
                    hud.driftMultiplier >= 4
                      ? 'text-[#F04A3A]'
                      : hud.driftMultiplier >= 2
                        ? 'text-[#F5B038]'
                        : 'text-white/75'
                  }`}
                >
                  ×{hud.driftMultiplier}
                </span>
              </div>
              <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-white/14">
                <div
                  className="h-full origin-left bg-[#F5B038]"
                  style={{ transform: `scaleX(${hud.driftGraceRatio})` }}
                />
              </div>
            </div>
          )}

          {hud.callout && (
            <div
              key={hud.callout.id}
              className={`animate-drift-pop mt-1.5 flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-bold sm:px-3 sm:py-1.5 sm:text-sm ${
                hud.callout.tone === 'bonus'
                  ? 'border-[#F5B038]/45 bg-[#1B170E]/92 text-[#FCD34D]'
                  : hud.callout.tone === 'warn'
                    ? 'border-[#F87171]/45 bg-[#2A1215]/92 text-[#FCA5A5]'
                    : 'border-white/16 bg-[#0E1116]/88 text-white'
              }`}
            >
              <span>{hud.callout.text}</span>
              {hud.callout.subtext && (
                <span className="font-medium text-white/75">{hud.callout.subtext}</span>
              )}
            </div>
          )}
        </div>

        {/* Top-right compact action toolbar + minimap */}
        <div className="flex flex-col items-end gap-1.5 shrink-0">
          <div className="pointer-events-auto flex items-center gap-1.5">
            <button
              type="button"
              onClick={onRespawn}
              aria-label="Сбросить машину на трассу"
              title="Сброс на трассу (R)"
              className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/14 bg-[#0E1116]/84 text-white/85 transition-colors hover:bg-[#1B222C] hover:text-white active:scale-95"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onToggleCamera}
              aria-label={`Переключить камеру (${hud.cameraMode === 'chase' ? 'Погоня' : hud.cameraMode === 'hood' ? 'Капот' : 'Обзор'})`}
              title={`Камера: ${hud.cameraMode === 'chase' ? 'Погоня' : hud.cameraMode === 'hood' ? 'Капот' : 'Обзор'} (C)`}
              className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/14 bg-[#0E1116]/84 text-white/85 transition-colors hover:bg-[#1B222C] hover:text-white active:scale-95"
            >
              <Camera className="h-4 w-4" />
            </button>
            {!showTouchControls && (
              <button
                type="button"
                onClick={onToggleMute}
                aria-label={muted ? 'Включить звук' : 'Выключить звук'}
                title={muted ? 'Включить звук (M)' : 'Выключить звук (M)'}
                className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/14 bg-[#0E1116]/84 text-white/85 transition-colors hover:bg-[#1B222C] hover:text-white"
              >
                {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>
            )}
            <button
              type="button"
              onClick={onPause}
              aria-label="Пауза и настройки управления"
              title="Пауза (Esc)"
              className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/14 bg-[#0E1116]/84 text-white/90 transition-colors hover:bg-[#1B222C] hover:text-white active:scale-95"
            >
              <Pause className="h-4 w-4" />
            </button>
          </div>

          {/* Crisp scaled minimap */}
          <div className="flex h-[70px] w-[70px] items-center justify-center rounded-xl border border-white/14 bg-[#0E1116]/76 p-1 sm:h-24 sm:w-24 sm:p-1.5 [@media(max-height:430px)]:h-[60px] [@media(max-height:430px)]:w-[60px]">
            <svg viewBox="0 0 100 100" className="h-full w-full" aria-label="Карта трассы">
              <path
                d={minimapPath}
                fill="none"
                stroke="rgba(255,255,255,0.22)"
                strokeWidth="8"
                strokeLinejoin="round"
              />
              <path
                d={minimapPath}
                fill="none"
                stroke="rgba(255,255,255,0.74)"
                strokeWidth="2.8"
                strokeLinejoin="round"
              />
              {hud.minimapCars
                .filter((c) => !c.isPlayer)
                .map((c) => (
                  <circle
                    key={c.id}
                    cx={c.x}
                    cy={c.y}
                    r="3.4"
                    fill="#D1D5DB"
                    stroke="#0E1116"
                    strokeWidth="1.2"
                  />
                ))}
              {hud.minimapCars
                .filter((c) => c.isPlayer)
                .map((c) => (
                  <g
                    key={c.id}
                    transform={`translate(${c.x}, ${c.y}) rotate(${(-c.heading * 180) / Math.PI})`}
                  >
                    <polygon
                      points="0,-5.8 4.2,4.4 0,2 -4.2,4.4"
                      fill="#F04A3A"
                      stroke="#FFFFFF"
                      strokeWidth="1.1"
                    />
                  </g>
                ))}
            </svg>
          </div>
        </div>
      </div>

      {/* Bottom zone: Native touch controls on phones/tablets OR desktop speedometer */}
      {showTouchControls ? (
        <TouchControls
          scheme={touchScheme}
          autoThrottle={autoThrottle}
          nitro={hud.nitro}
          isBoosting={hud.isBoosting}
          speedKmh={hud.speedKmh}
          showHints={hud.phase === 'countdown' || hud.raceTime < 3.5}
          onSteerAxis={onTouchSteer}
          onButton={onTouchInput}
        />
      ) : (
        <div className="flex items-end justify-between gap-4">
          <div className="rounded-md border border-white/10 bg-[#0E1116]/72 px-3 py-1.5 text-xs text-white/68">
            WASD / Стрелки — руль и газ · Пробел — ручник · Shift — нитро · C — камера · R — сброс
          </div>

          <div className="ml-auto w-52 rounded-xl border border-white/14 bg-[#0E1116]/88 px-4 py-3 tabular-nums">
            <div className="flex items-end justify-between gap-2">
              <div className="flex items-baseline gap-1.5">
                <span className="font-display text-5xl font-bold leading-none text-white">
                  {hud.speedKmh}
                </span>
                <span className="text-xs font-medium text-white/56">км/ч</span>
              </div>

              <div className="flex flex-col items-end leading-none">
                <span className="font-display text-xl font-bold text-[#F5B038]">
                  {hud.gear}
                </span>
                <span className="mt-1 text-[11px] font-medium text-white/55">
                  {hud.isDrifting ? `${hud.driftAngleDeg}°` : 'передача'}
                </span>
              </div>
            </div>

            <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-white/12">
              <div
                className="h-full origin-left transition-colors duration-75"
                style={{
                  transform: `scaleX(${hud.rpmRatio})`,
                  backgroundColor: rpmColor,
                }}
              />
            </div>

            <div className="mt-2 flex items-center justify-between text-[11px] font-medium">
              <span className={hud.isBoosting ? 'text-[#38BDF8]' : 'text-white/62'}>
                Нитро · Shift
              </span>
              <span className="text-white/75">{Math.round(hud.nitro)}%</span>
            </div>
            <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white/12">
              <div
                className="h-full origin-left"
                style={{
                  transform: `scaleX(${hud.nitro / 100})`,
                  backgroundColor: nitroColor,
                }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
