export function formatRaceTime(seconds: number): string {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const hundredths = Math.floor((safe - Math.floor(safe)) * 100);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}

export function formatScore(value: number): string {
  return Math.round(value).toLocaleString('ru-RU');
}

export function formatPlace(position: number): string {
  return `${position}-е место`;
}

export function formatMoney(value: number): string {
  return `${Math.round(value).toLocaleString('ru-RU')} $`;
}

export function formatRp(value: number): string {
  return `${Math.round(value).toLocaleString('ru-RU')} RP`;
}

export function formatSignedRp(delta: number): string {
  const n = Math.round(delta);
  return `${n >= 0 ? '+' : ''}${n.toLocaleString('ru-RU')} RP`;
}
