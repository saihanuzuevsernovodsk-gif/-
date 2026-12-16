import { Check, Pencil, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { getCarSpec, TRACK_CONFIGS } from '../game/catalog';
import {
  buildGlobalLeaderboard,
  buildTrackLeaderboard,
  getRatingTier,
} from '../game/ranking';
import type { SavedState, TrackId } from '../game/types';
import { formatMoney, formatRaceTime, formatRp, formatScore, formatSignedRp } from './format';

interface LeaderboardModalProps {
  saved: SavedState;
  initialTrackId: TrackId;
  onRenamePlayer: (name: string) => void;
  onClose: () => void;
}

type BoardTab = 'global' | 'tracks' | 'history';

export function LeaderboardModal({
  saved,
  initialTrackId,
  onRenamePlayer,
  onClose,
}: LeaderboardModalProps) {
  const [tab, setTab] = useState<BoardTab>('global');
  const [selectedTrack, setSelectedTrack] = useState<TrackId>(initialTrackId);
  const [metric, setMetric] = useState<'drift' | 'time'>('drift');
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState(saved.playerName);

  useEffect(() => {
    setDraftName(saved.playerName);
  }, [saved.playerName]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (editingName) setEditingName(false);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editingName, onClose]);

  const tier = useMemo(() => getRatingTier(saved.ratingPoints), [saved.ratingPoints]);
  const globalBoard = useMemo(() => buildGlobalLeaderboard(saved), [saved]);
  const trackBoard = useMemo(
    () => buildTrackLeaderboard(saved, selectedTrack, metric),
    [saved, selectedTrack, metric],
  );

  const commitName = () => {
    const trimmed = draftName.trim().slice(0, 18);
    if (trimmed) onRenamePlayer(trimmed);
    else setDraftName(saved.playerName);
    setEditingName(false);
  };

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center bg-[#080A0E]/80 p-3 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Рейтинг и таблица лидеров"
    >
      <div
        className="flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#101319] shadow-[0_24px_60px_rgba(0,0,0,0.68)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3.5 sm:px-6">
          <h2 className="font-display text-2xl font-bold uppercase tracking-tight text-white sm:text-3xl">
            Рейтинг и таблица
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть рейтинг"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/12 bg-[#171C24] text-white/80 transition-colors hover:bg-[#222936] hover:text-white shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Player rating summary */}
        <div className="border-b border-white/10 bg-[#141820] px-4 py-3.5 sm:px-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              {editingName ? (
                <form
                  className="flex items-center gap-1.5"
                  onSubmit={(e) => {
                    e.preventDefault();
                    commitName();
                  }}
                >
                  <input
                    type="text"
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value)}
                    onBlur={commitName}
                    maxLength={18}
                    autoFocus
                    aria-label="Имя пилота"
                    className="h-9 w-44 rounded-lg border border-white/25 bg-[#0E1116] px-2.5 text-sm font-semibold text-white outline-none focus:border-[#F5B038]"
                  />
                  <button
                    type="submit"
                    aria-label="Сохранить имя"
                    className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#E03A2F] text-white hover:bg-[#EE4B40]"
                  >
                    <Check className="h-4 w-4" />
                  </button>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => setEditingName(true)}
                  title="Изменить имя пилота"
                  className="group flex items-center gap-1.5 text-left text-base font-bold text-white hover:text-[#FCD34D] transition-colors"
                >
                  <span className="truncate max-w-[200px]">{saved.playerName}</span>
                  <Pencil className="h-3.5 w-3.5 text-white/45 group-hover:text-[#FCD34D] shrink-0" />
                </button>
              )}
              <p className="mt-0.5 text-xs text-white/65">
                <span className="font-semibold" style={{ color: tier.color }}>
                  {tier.name}
                </span>
                <span aria-hidden="true" className="mx-1.5 text-white/28">·</span>
                <span>{tier.division}</span>
                <span aria-hidden="true" className="mx-1.5 text-white/28">·</span>
                <span className="tabular-nums">
                  {globalBoard.playerRank}-е место из {globalBoard.rows.length}
                </span>
              </p>
            </div>

            <div className="text-right tabular-nums leading-none">
              <div className="font-display text-3xl font-bold text-[#F5B038]">
                {formatRp(saved.ratingPoints)}
              </div>
              <div className="mt-1 text-[11px] text-white/55">
                {tier.nextMinRp !== null
                  ? `Ещё ${Math.max(0, tier.nextMinRp - saved.ratingPoints).toLocaleString('ru-RU')} RP до следующей лиги`
                  : 'Высшая лига достигнута'}
              </div>
            </div>
          </div>

          {/* Tier progress bar */}
          <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full origin-left"
              style={{ transform: `scaleX(${tier.progress})`, backgroundColor: tier.color }}
            />
          </div>

          <p className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-white/65 tabular-nums">
            <span>Заездов: {saved.stats.races}</span>
            <span aria-hidden="true" className="text-white/25">·</span>
            <span>Побед: {saved.stats.wins}</span>
            <span aria-hidden="true" className="text-white/25">·</span>
            <span>Всего дрифта: {formatScore(saved.stats.totalDrift)}</span>
            <span aria-hidden="true" className="text-white/25">·</span>
            <span className="text-white/85">Баланс: {formatMoney(saved.credits)}</span>
          </p>
        </div>

        {/* Navigation tabs */}
        <div className="px-4 pt-3 sm:px-6">
          <div className="grid grid-cols-3 gap-1 rounded-xl bg-[#161B23] p-1">
            {(
              [
                { id: 'global', label: 'Общий рейтинг' },
                { id: 'tracks', label: 'Рекорды трасс' },
                { id: 'history', label: 'История' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`h-10 rounded-lg px-2 text-xs font-semibold transition-colors whitespace-nowrap truncate ${
                  tab === item.id
                    ? 'bg-[#F4F5F7] text-[#101318]'
                    : 'text-white/70 hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {/* Scrollable content */}
        <div className="flex-1 overflow-y-auto touch-pan-y px-4 py-3 sm:px-6 sm:pb-5">
          {tab === 'global' && (
            <div className="overflow-hidden rounded-xl border border-white/10">
              <table className="w-full border-collapse text-left text-xs tabular-nums">
                <thead>
                  <tr className="border-b border-white/10 bg-[#151A22] text-white/55">
                    <th className="w-10 px-3 py-2.5 font-medium">#</th>
                    <th className="px-3 py-2.5 font-medium">Пилот</th>
                    <th className="px-3 py-2.5 font-medium">Авто</th>
                    <th className="hidden px-3 py-2.5 font-medium sm:table-cell">Лига</th>
                    <th className="hidden px-3 py-2.5 text-right font-medium sm:table-cell">Победы</th>
                    <th className="px-3 py-2.5 text-right font-medium">Рейтинг</th>
                  </tr>
                </thead>
                <tbody>
                  {globalBoard.rows.map((row) => (
                    <tr
                      key={row.id}
                      className={`border-b border-white/6 last:border-b-0 ${
                        row.isPlayer ? 'bg-[#F5B038]/12 font-semibold text-white' : 'text-white/80'
                      }`}
                    >
                      <td className="px-3 py-2.5 font-display text-sm">
                        <span className={row.rank === 1 ? 'text-[#F5B038]' : row.rank <= 3 ? 'text-white' : 'text-white/55'}>
                          {row.rank}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 max-w-[140px] truncate">
                        {row.name}
                        {row.isPlayer && <span className="ml-1.5 text-[10px] font-normal text-[#FCD34D]">вы</span>}
                      </td>
                      <td className="px-3 py-2.5 text-white/60 whitespace-nowrap">{row.carName}</td>
                      <td className="hidden px-3 py-2.5 sm:table-cell whitespace-nowrap" style={{ color: row.tier.color }}>
                        {row.tier.name}
                      </td>
                      <td className="hidden px-3 py-2.5 text-right text-white/70 sm:table-cell">
                        {row.wins}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-semibold text-white">
                        {formatScore(row.ratingPoints)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'tracks' && (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="grid flex-1 grid-cols-4 gap-1 rounded-xl bg-[#161B23] p-1 min-w-[220px]">
                  {TRACK_CONFIGS.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setSelectedTrack(t.id)}
                      className={`h-9 rounded-lg px-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap truncate ${
                        selectedTrack === t.id
                          ? 'bg-[#2A313D] text-white'
                          : 'text-white/65 hover:text-white'
                      }`}
                    >
                      {t.shortName}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-1 rounded-xl bg-[#161B23] p-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setMetric('drift')}
                    className={`h-9 rounded-lg px-3 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                      metric === 'drift'
                        ? 'bg-[#F4F5F7] text-[#101318]'
                        : 'text-white/65 hover:text-white'
                    }`}
                  >
                    Дрифт
                  </button>
                  <button
                    type="button"
                    onClick={() => setMetric('time')}
                    className={`h-9 rounded-lg px-3 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                      metric === 'time'
                        ? 'bg-[#F4F5F7] text-[#101318]'
                        : 'text-white/65 hover:text-white'
                    }`}
                  >
                    Время
                  </button>
                </div>
              </div>

              <div className="overflow-hidden rounded-xl border border-white/10">
                <table className="w-full border-collapse text-left text-xs tabular-nums">
                  <thead>
                    <tr className="border-b border-white/10 bg-[#151A22] text-white/55">
                      <th className="w-10 px-3 py-2.5 font-medium">#</th>
                      <th className="px-3 py-2.5 font-medium">Пилот</th>
                      <th className="px-3 py-2.5 font-medium">Авто</th>
                      <th className="px-3 py-2.5 text-right font-medium">
                        {metric === 'drift' ? 'Очки' : '3 круга'}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {trackBoard.rows.map((row) => (
                      <tr
                        key={row.id}
                        className={`border-b border-white/6 last:border-b-0 ${
                          row.isPlayer ? 'bg-[#F5B038]/12 font-semibold text-white' : 'text-white/80'
                        }`}
                      >
                        <td className="px-3 py-2.5 font-display text-sm">
                          <span className={row.rank === 1 ? 'text-[#F5B038]' : row.rank <= 3 ? 'text-white' : 'text-white/55'}>
                            {row.rank}
                          </span>
                        </td>
                        <td className="px-3 py-2.5">
                          {row.name}
                          {row.isPlayer && <span className="ml-1.5 text-[10px] font-normal text-[#FCD34D]">вы</span>}
                        </td>
                        <td className="px-3 py-2.5 text-white/60">{row.carName}</td>
                        <td className="px-3 py-2.5 text-right font-mono font-semibold text-white">
                          {metric === 'drift' ? formatScore(row.value) : formatRaceTime(row.value)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {trackBoard.playerRank === null && (
                <p className="text-center text-xs text-white/52">
                  Завершите {metric === 'drift' ? 'заезд' : 'гонку'} на этой трассе, чтобы ваш рекорд появился в таблице.
                </p>
              )}
            </div>
          )}

          {tab === 'history' && (
            saved.runHistory.length === 0 ? (
              <div className="rounded-xl border border-white/10 bg-[#141820] px-4 py-10 text-center text-xs text-white/58">
                Завершённых заездов пока нет. Финишируйте в гонке или дрифте — здесь появятся результаты и награды.
              </div>
            ) : (
              <div className="overflow-hidden rounded-xl border border-white/10">
                <table className="w-full border-collapse text-left text-xs tabular-nums">
                  <thead>
                    <tr className="border-b border-white/10 bg-[#151A22] text-white/55">
                      <th className="px-3 py-2.5 font-medium">Трасса</th>
                      <th className="hidden px-3 py-2.5 font-medium sm:table-cell">Авто</th>
                      <th className="px-3 py-2.5 font-medium">Итог</th>
                      <th className="px-3 py-2.5 text-right font-medium">Дрифт</th>
                      <th className="px-3 py-2.5 text-right font-medium">Награда</th>
                    </tr>
                  </thead>
                  <tbody>
                    {saved.runHistory.map((run) => {
                      const track = TRACK_CONFIGS.find((t) => t.id === run.trackId);
                      const car = getCarSpec(run.carId);
                      return (
                        <tr key={run.id} className="border-b border-white/6 text-white/82 last:border-b-0">
                          <td className="px-3 py-2.5">
                            <div className="font-medium text-white">{track?.shortName ?? run.trackId}</div>
                            <div className="text-[10px] text-white/48">
                              {run.mode === 'race' ? 'Гонка' : 'Дрифт'}
                              {run.cheated && ' · чит'}
                            </div>
                          </td>
                          <td className="hidden px-3 py-2.5 text-white/60 sm:table-cell">{car.shortName}</td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            {run.mode === 'race' ? `${run.position}-е` : 'Финиш'} ·{' '}
                            <span className="font-semibold text-[#F5B038]">{run.rank}</span>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono">{formatScore(run.driftScore)}</td>
                          <td className="px-3 py-2.5 text-right whitespace-nowrap">
                            <div className="font-medium text-[#4ADE80]">+{formatMoney(run.creditsEarned)}</div>
                            <div className={`text-[10px] ${run.rpDelta >= 0 ? 'text-[#38BDF8]' : 'text-[#F87171]'}`}>
                              {formatSignedRp(run.rpDelta)}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )
          )}
        </div>
      </div>
    </div>
  );
}
