import { Check } from 'lucide-react';
import { useState } from 'react';
import {
  PAINT_FINISHES,
  RIM_COLOR_OPTIONS,
  RIM_STYLE_OPTIONS,
  SPOILER_STYLE_OPTIONS,
  UNDERGLOW_OPTIONS,
} from '../game/catalog';
import type {
  CarSpec,
  CarTuning,
  CarUpgradeKey,
  CarUpgrades,
  ComputedCarPerf,
} from '../game/types';
import {
  getCarClassColor,
  getUpgradeCost,
  MAX_UPGRADE_LEVEL,
  UPGRADE_PARTS,
} from '../game/upgrades';
import { formatMoney } from './format';

interface GarageTuningPanelProps {
  car: CarSpec;
  paintId: string;
  tuning: CarTuning;
  upgrades: CarUpgrades;
  perf: ComputedCarPerf;
  credits: number;
  freeUpgrades: boolean;
  onSelectPaint: (id: string) => void;
  onUpdateTuning: (patch: Partial<CarTuning>) => void;
  onBuyUpgrade: (key: CarUpgradeKey) => void;
}

type TuningTab = 'parts' | 'visual';

function StatBar({ label, base, current }: { label: string; base: number; current: number }) {
  const safeBase = Math.max(0, Math.min(100, base));
  const safeCur = Math.max(safeBase, Math.min(100, current));
  const gain = safeCur - safeBase;
  return (
    <div className="min-w-0">
      <div className="mb-1 flex items-baseline justify-between gap-2 text-[11px] tabular-nums">
        <span className="text-white/62">{label}</span>
        <span className="font-semibold text-white/92">
          {safeCur}
          {gain > 0 && <span className="ml-1 text-[#F5B038]">+{gain}</span>}
        </span>
      </div>
      <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-white/10">
        {gain > 0 && (
          <div
            className="absolute inset-y-0 left-0 origin-left bg-[#F5B038]"
            style={{ transform: `scaleX(${safeCur / 100})`, width: '100%' }}
          />
        )}
        <div
          className="absolute inset-y-0 left-0 origin-left bg-white/75"
          style={{ transform: `scaleX(${safeBase / 100})`, width: '100%' }}
        />
      </div>
    </div>
  );
}

export function GarageTuningPanel({
  car,
  paintId,
  tuning,
  upgrades,
  perf,
  credits,
  freeUpgrades,
  onSelectPaint,
  onUpdateTuning,
  onBuyUpgrade,
}: GarageTuningPanelProps) {
  const [tab, setTab] = useState<TuningTab>('parts');
  const activePaint = PAINT_FINISHES.find((p) => p.id === paintId) ?? PAINT_FINISHES[0];
  const classColor = getCarClassColor(perf.carClass);
  const hpGain = perf.powerHp - car.powerHp;

  return (
    <div className="pointer-events-auto mb-2 max-h-[48dvh] w-full max-w-[1160px] overflow-y-auto touch-pan-y rounded-xl border border-white/15 bg-[#0F131A]/96 px-3.5 py-3 text-xs shadow-[0_14px_40px_rgba(0,0,0,0.55)]">
      {/* Header row: tabs + real dyno telemetry summary + balance */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-white/10 pb-2.5">
        <div className="flex items-center gap-1 rounded-lg bg-[#171D27] p-1 shrink-0">
          <button
            type="button"
            onClick={() => setTab('parts')}
            className={`h-8 rounded-md px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
              tab === 'parts'
                ? 'bg-[#F4F5F7] text-[#101318]'
                : 'text-white/72 hover:text-white'
            }`}
          >
            Узлы и мотор
          </button>
          <button
            type="button"
            onClick={() => setTab('visual')}
            className={`h-8 rounded-md px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
              tab === 'visual'
                ? 'bg-[#F4F5F7] text-[#101318]'
                : 'text-white/72 hover:text-white'
            }`}
          >
            Внешний вид
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-white/78 tabular-nums">
          <span className="font-display text-sm font-bold" style={{ color: classColor }}>
            Класс {perf.carClass} · {perf.rating}
          </span>
          <span aria-hidden="true" className="text-white/25">·</span>
          <span>
            <strong className="font-semibold text-white">{perf.powerHp} л.с.</strong>
            {hpGain > 0 && <span className="ml-1 text-[#4ADE80]">+{hpGain}</span>}
          </span>
          <span aria-hidden="true" className="text-white/25">·</span>
          <span>{perf.torqueNm} Н·м</span>
          <span aria-hidden="true" className="hidden text-white/25 sm:inline">·</span>
          <span className="hidden sm:inline">
            {perf.boostBar > 0 ? `${perf.boostBar.toFixed(2).replace('.', ',')} бар` : 'Атмо'}
          </span>
          <span aria-hidden="true" className="text-white/25">·</span>
          <span>{perf.weightKg.toLocaleString('ru-RU')} кг</span>
          <span aria-hidden="true" className="hidden text-white/25 md:inline">·</span>
          <span className="hidden md:inline">0–100: {perf.zeroToHundred.toFixed(1).replace('.', ',')} с</span>
          <span aria-hidden="true" className="hidden text-white/25 md:inline">·</span>
          <span className="hidden md:inline">{perf.topSpeedKmh} км/ч</span>
        </div>

        <div className="flex items-center gap-2 text-xs tabular-nums shrink-0">
          <span className="text-white/52">Баланс</span>
          <span className="font-display text-base font-bold text-[#F5B038]">
            {formatMoney(credits)}
          </span>
        </div>
      </div>

      {tab === 'parts' ? (
        <div className="mt-2.5 flex flex-col gap-3">
          {/* 4 live comparison bars */}
          <div className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
            <StatBar label="Скорость" base={perf.baseStats.speed} current={perf.stats.speed} />
            <StatBar label="Разгон" base={perf.baseStats.accel} current={perf.stats.accel} />
            <StatBar label="Дрифт" base={perf.baseStats.drift} current={perf.stats.drift} />
            <StatBar label="Управление" base={perf.baseStats.handling} current={perf.stats.handling} />
          </div>

          {/* 8 authentic mechanical car upgrades */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {UPGRADE_PARTS.map((part) => {
              const level = upgrades[part.key];
              const isMax = level >= MAX_UPGRADE_LEVEL;
              const currentStage = part.stages[level];
              const nextStage = isMax ? null : part.stages[level + 1];
              const cost = getUpgradeCost(part.key, level, freeUpgrades);
              const canAfford = cost !== null && (freeUpgrades || credits >= cost);

              return (
                <div
                  key={part.key}
                  className="flex flex-col justify-between gap-2 rounded-lg border border-white/10 bg-[#151A23] p-2.5"
                >
                  <div>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-semibold text-white/95 truncate">{part.label}</span>
                      <span className="text-[11px] font-mono text-white/55 tabular-nums shrink-0">
                        {level}/{MAX_UPGRADE_LEVEL}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-[11px] text-white/68">
                      {currentStage.name}
                    </p>

                    {/* 4 stage indicator bars */}
                    <div className="mt-2 grid grid-cols-4 gap-1" aria-hidden="true">
                      {[1, 2, 3, 4].map((step) => (
                        <div
                          key={step}
                          className={`h-1 rounded-xs ${
                            level >= step ? 'bg-[#F5B038]' : 'bg-white/12'
                          }`}
                        />
                      ))}
                    </div>

                    <p className="mt-1.5 truncate text-[10px] text-white/50">
                      {nextStage ? `${nextStage.name} · ${nextStage.effectLabel}` : currentStage.effectLabel}
                    </p>
                  </div>

                  {isMax ? (
                    <div className="flex h-9 items-center justify-center gap-1.5 rounded-md bg-white/6 text-[11px] font-semibold text-[#4ADE80]">
                      <Check className="h-3.5 w-3.5" />
                      <span>Максимум</span>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={!canAfford}
                      onClick={() => onBuyUpgrade(part.key)}
                      className={`flex h-9 items-center justify-between rounded-md px-3 text-[11px] font-semibold transition-colors tabular-nums ${
                        canAfford
                          ? 'bg-[#E03A2F] text-white hover:bg-[#EE4B40] active:bg-[#C72F25]'
                          : 'cursor-not-allowed bg-white/8 text-white/38'
                      }`}
                    >
                      <span>Улучшить</span>
                      <span>{freeUpgrades ? 'Бесплатно' : formatMoney(cost ?? 0)}</span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-x-5 gap-y-3">
          {/* Paint finish */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-white/75 whitespace-nowrap">
              Цвет <span className="hidden sm:inline font-normal text-white/50">· {activePaint.name}</span>
            </span>
            <div className="flex items-center gap-1.5" role="group" aria-label="Цвет кузова">
              {PAINT_FINISHES.map((paint) => {
                const selected = paint.id === paintId;
                return (
                  <button
                    key={paint.id}
                    type="button"
                    onClick={() => onSelectPaint(paint.id)}
                    aria-label={`Цвет ${paint.name}`}
                    title={paint.name}
                    className={`h-8 w-8 rounded-md border transition-transform ${
                      selected
                        ? 'scale-110 border-white ring-2 ring-white/45'
                        : 'border-white/25 hover:scale-105'
                    }`}
                    style={{ backgroundColor: paint.hex }}
                  />
                );
              })}
            </div>
          </div>

          {/* Rims style + color */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-white/75 whitespace-nowrap">Диски</span>
            <div className="flex items-center gap-1 rounded-lg bg-[#181E28] p-1">
              {RIM_STYLE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdateTuning({ rimStyle: opt.id })}
                  className={`h-8 rounded-md px-2.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                    tuning.rimStyle === opt.id
                      ? 'bg-[#F4F5F7] text-[#101318]'
                      : 'text-white/72 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1.5" role="group" aria-label="Цвет дисков">
              {RIM_COLOR_OPTIONS.map((rc) => {
                const selected = tuning.rimColorId === rc.id;
                return (
                  <button
                    key={rc.id}
                    type="button"
                    onClick={() => onUpdateTuning({ rimColorId: rc.id })}
                    aria-label={`Диски: ${rc.name}`}
                    title={rc.name}
                    className={`h-7 w-7 rounded-full border transition-transform ${
                      selected
                        ? 'scale-110 border-white ring-2 ring-white/45'
                        : 'border-white/28 hover:scale-105'
                    }`}
                    style={{ backgroundColor: rc.hex }}
                  />
                );
              })}
            </div>
          </div>

          {/* Spoiler */}
          <div className="flex items-center gap-2">
            <span className="font-semibold text-white/75 whitespace-nowrap">Спойлер</span>
            <div className="flex items-center gap-1 rounded-lg bg-[#181E28] p-1">
              {SPOILER_STYLE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdateTuning({ spoilerStyle: opt.id })}
                  className={`h-8 rounded-md px-2.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                    tuning.spoilerStyle === opt.id
                      ? 'bg-[#F4F5F7] text-[#101318]'
                      : 'text-white/72 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Underglow */}
          <div className="flex items-center gap-2">
            <span className="font-semibold text-white/75 whitespace-nowrap">Неон</span>
            <div className="flex items-center gap-1.5" role="group" aria-label="Неоновая подсветка">
              {UNDERGLOW_OPTIONS.map((ug) => {
                const selected = tuning.underglowId === ug.id;
                return (
                  <button
                    key={ug.id}
                    type="button"
                    onClick={() => onUpdateTuning({ underglowId: ug.id })}
                    aria-label={`Неон: ${ug.name}`}
                    title={ug.name}
                    className={`flex h-7 w-7 items-center justify-center rounded-md border text-[10px] font-bold transition-transform ${
                      selected
                        ? 'scale-110 border-white ring-2 ring-white/45'
                        : 'border-white/25 hover:scale-105'
                    } ${ug.hex === null ? 'bg-[#181E28] text-white/65' : ''}`}
                    style={ug.hex ? { backgroundColor: ug.hex } : undefined}
                  >
                    {ug.hex === null ? '×' : null}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
