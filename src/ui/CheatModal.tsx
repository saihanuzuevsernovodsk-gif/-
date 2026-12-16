import { RotateCcw, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { CheatState } from '../game/types';
import { countActiveCheats } from '../game/upgrades';

interface CheatModalProps {
  cheats: CheatState;
  inRace: boolean;
  carName: string;
  onUpdateCheats: (patch: Partial<CheatState>) => void;
  onResetCheats: () => void;
  onAddCredits: (amount: number) => void;
  onAddRating: (amount: number) => void;
  onMaxCurrentCar: () => void;
  onMaxAllCars: () => void;
  onBoostForward: () => void;
  onAddDriftScore: () => void;
  onInstantWin: () => void;
  onClose: () => void;
}

const SPEED_OPTIONS = [1, 1.25, 1.5, 2, 2.5];
const DRIFT_OPTIONS = [1, 2, 5, 10];

interface ToggleDef {
  key: 'infiniteNitro' | 'godCombo' | 'noWallSlow' | 'autoDrift' | 'freezeRivals' | 'slowMotion' | 'freeUpgrades';
  label: string;
  hint: string;
}

const TOGGLES: ToggleDef[] = [
  { key: 'infiniteNitro', label: 'Бесконечное нитро', hint: 'Баллон всегда 100%' },
  { key: 'godCombo', label: 'Несгораемое комбо', hint: 'Удары не сбрасывают серию' },
  { key: 'noWallSlow', label: 'Без торможения о стены', hint: 'Скольжение вдоль отбойника' },
  { key: 'autoDrift', label: 'Усиленный дрифт', hint: 'Шире угол и легче занос' },
  { key: 'freezeRivals', label: 'Заморозить соперников', hint: 'Боты стоят на месте' },
  { key: 'slowMotion', label: 'Замедление времени', hint: 'Плавный темп 0,55×' },
  { key: 'freeUpgrades', label: 'Бесплатный тюнинг', hint: 'Все узлы в гараже за 0 $' },
];

export function CheatModal({
  cheats,
  inRace,
  carName,
  onUpdateCheats,
  onResetCheats,
  onAddCredits,
  onAddRating,
  onMaxCurrentCar,
  onMaxAllCars,
  onBoostForward,
  onAddDriftScore,
  onInstantWin,
  onClose,
}: CheatModalProps) {
  const [notice, setNotice] = useState<string>('');
  const activeCount = countActiveCheats(cheats);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const fire = (msg: string, fn: () => void) => {
    fn();
    setNotice(msg);
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#080A0E]/80 p-3 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Чит-меню"
    >
      <div
        className="flex max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-[#F5B038]/30 bg-[#101319] shadow-[0_24px_60px_rgba(0,0,0,0.7)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-white/10 px-4 py-3.5 sm:px-6">
          <div>
            <h2 className="font-display text-2xl font-bold uppercase tracking-tight text-white sm:text-3xl">
              Чит-меню
            </h2>
            <p className="mt-0.5 text-xs text-white/58 tabular-nums">
              Активно: {activeCount} · клавиша F9 или ~
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть чит-меню"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/12 bg-[#171C24] text-white/80 transition-colors hover:bg-[#222936] hover:text-white shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto touch-pan-y px-4 py-3.5 sm:px-6">
          <div className="flex flex-col gap-4">
            {/* Multipliers */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <div className="mb-1.5 flex items-baseline justify-between text-xs">
                  <span className="font-semibold text-white/85">Скорость и разгон</span>
                  <span className="font-mono text-[#F5B038] tabular-nums">{cheats.speedMultiplier}×</span>
                </div>
                <div className="grid grid-cols-5 gap-1 rounded-xl bg-[#161B23] p-1">
                  {SPEED_OPTIONS.map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => onUpdateCheats({ speedMultiplier: val })}
                      className={`h-9 rounded-lg text-[11px] font-semibold transition-colors tabular-nums ${
                        cheats.speedMultiplier === val
                          ? 'bg-[#F5B038] text-[#101318]'
                          : 'text-white/70 hover:text-white'
                      }`}
                    >
                      {val}×
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex items-baseline justify-between text-xs">
                  <span className="font-semibold text-white/85">Множитель дрифта</span>
                  <span className="font-mono text-[#F5B038] tabular-nums">{cheats.driftScoreMult}×</span>
                </div>
                <div className="grid grid-cols-4 gap-1 rounded-xl bg-[#161B23] p-1">
                  {DRIFT_OPTIONS.map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => onUpdateCheats({ driftScoreMult: val })}
                      className={`h-9 rounded-lg text-[11px] font-semibold transition-colors tabular-nums ${
                        cheats.driftScoreMult === val
                          ? 'bg-[#F5B038] text-[#101318]'
                          : 'text-white/70 hover:text-white'
                      }`}
                    >
                      {val}×
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Toggles */}
            <div>
              <h3 className="mb-2 text-xs font-semibold text-white/62">Модификаторы</h3>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {TOGGLES.map((item) => {
                  const on = cheats[item.key];
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => onUpdateCheats({ [item.key]: !on })}
                      aria-pressed={on}
                      className={`flex min-h-[52px] items-center justify-between gap-3 rounded-xl border px-3.5 py-2 text-left transition-colors ${
                        on
                          ? 'border-[#F5B038]/55 bg-[#1E180D] text-white'
                          : 'border-white/12 bg-[#161B23] text-white/82 hover:bg-[#1C222D]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold">{item.label}</div>
                        <div className="truncate text-[10px] text-white/52">{item.hint}</div>
                      </div>
                      <span
                        className={`text-[11px] font-bold shrink-0 ${
                          on ? 'text-[#FCD34D]' : 'text-white/42'
                        }`}
                      >
                        {on ? 'Вкл' : 'Выкл'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Instant actions */}
            <div>
              <h3 className="mb-2 text-xs font-semibold text-white/62">Быстрые действия</h3>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                <button
                  type="button"
                  onClick={() => fire('Начислено +50 000 $', () => onAddCredits(50000))}
                  className="flex h-11 items-center justify-center rounded-xl border border-white/14 bg-[#171C24] px-3 text-xs font-semibold text-[#FCD34D] transition-colors hover:bg-[#222936] whitespace-nowrap"
                >
                  +50 000 $
                </button>
                <button
                  type="button"
                  onClick={() => fire('Начислено +500 RP', () => onAddRating(500))}
                  className="flex h-11 items-center justify-center rounded-xl border border-white/14 bg-[#171C24] px-3 text-xs font-semibold text-[#38BDF8] transition-colors hover:bg-[#222936] whitespace-nowrap"
                >
                  +500 RP
                </button>
                <button
                  type="button"
                  onClick={() => fire(`${carName}: макс. тюнинг`, onMaxCurrentCar)}
                  className="flex h-11 items-center justify-center rounded-xl border border-white/14 bg-[#171C24] px-3 text-xs font-semibold text-white/90 transition-colors hover:bg-[#222936] whitespace-nowrap"
                >
                  Фулл-тюнинг авто
                </button>
                <button
                  type="button"
                  onClick={() => fire('Все 6 авто прокачаны на максимум', onMaxAllCars)}
                  className="flex h-11 items-center justify-center rounded-xl border border-white/14 bg-[#171C24] px-3 text-xs font-semibold text-white/90 transition-colors hover:bg-[#222936] whitespace-nowrap"
                >
                  Все авто в макс.
                </button>
                <button
                  type="button"
                  disabled={!inRace}
                  onClick={() => fire('Рывок +150 м выполнен', onBoostForward)}
                  className={`flex h-11 items-center justify-center rounded-xl border px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                    inRace
                      ? 'border-white/14 bg-[#171C24] text-white/90 hover:bg-[#222936]'
                      : 'cursor-not-allowed border-white/8 bg-[#13171F] text-white/32'
                  }`}
                >
                  Рывок +150 м
                </button>
                <button
                  type="button"
                  disabled={!inRace}
                  onClick={() => fire('Добавлено +10 000 дрифта', onAddDriftScore)}
                  className={`flex h-11 items-center justify-center rounded-xl border px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                    inRace
                      ? 'border-white/14 bg-[#171C24] text-white/90 hover:bg-[#222936]'
                      : 'cursor-not-allowed border-white/8 bg-[#13171F] text-white/32'
                  }`}
                >
                  +10 000 дрифта
                </button>
                <button
                  type="button"
                  disabled={!inRace}
                  onClick={() => {
                    onInstantWin();
                    onClose();
                  }}
                  className={`col-span-2 flex h-11 items-center justify-center rounded-xl border px-3 text-xs font-semibold transition-colors whitespace-nowrap sm:col-span-3 ${
                    inRace
                      ? 'border-[#4ADE80]/40 bg-[#12261B] text-[#4ADE80] hover:bg-[#173324]'
                      : 'cursor-not-allowed border-white/8 bg-[#13171F] text-white/32'
                  }`}
                >
                  Победить в заезде (доступно во время гонки)
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            {activeCount > 0 && (
              <button
                type="button"
                onClick={() => fire('Все читы выключены', onResetCheats)}
                className="flex h-10 items-center gap-1.5 rounded-xl border border-white/14 bg-[#171C24] px-3 text-xs font-semibold text-white/80 transition-colors hover:bg-[#222936] hover:text-white whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Сбросить</span>
              </button>
            )}
            {notice && <span className="truncate text-xs text-[#4ADE80]">{notice}</span>}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="flex h-10 items-center justify-center rounded-xl bg-[#E03A2F] px-5 text-xs font-bold text-white transition-colors hover:bg-[#EE4B40] whitespace-nowrap shrink-0"
          >
            Готово
          </button>
        </div>
      </div>
    </div>
  );
}
