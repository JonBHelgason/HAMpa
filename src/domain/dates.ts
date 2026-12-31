export const ICELANDIC_WEEKDAYS_SHORT = [
  'Mán',
  'Þri',
  'Mið',
  'Fim',
  'Fös',
  'Lau',
  'Sun',
] as const;

export const ICELANDIC_MONTHS = [
  'janúar',
  'febrúar',
  'mars',
  'apríl',
  'maí',
  'júní',
  'júlí',
  'ágúst',
  'september',
  'október',
  'nóvember',
  'desember',
] as const;

export const ICELANDIC_WEEKDAYS_FULL = [
  'sunnudagur',
  'mánudagur',
  'þriðjudagur',
  'miðvikudagur',
  'fimmtudagur',
  'föstudagur',
  'laugardagur',
] as const;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/** Format a local Date into YYYY-MM-DD without UTC conversion drift. */
export function toDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = pad2(date.getMonth() + 1);
  const day = pad2(date.getDate());
  return `${year}-${month}-${day}`;
}

/**
 * Logical "today" for the daily rhythm (05:00–04:59).
 * Between 00:00 and 04:59, returns the previous calendar day so late-night
 * evening check-ins still belong to the evening before midnight.
 */
export function getLogicalTodayKey(now: Date = new Date()): string {
  const d = new Date(now);
  if (d.getHours() < 5) {
    d.setDate(d.getDate() - 1);
  }
  return toDateKey(d);
}

export function parseDateKey(dateKey: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) return new Date(NaN);
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const parsed = new Date(y, m - 1, d, 12, 0, 0, 0);
  if (
    parsed.getFullYear() !== y ||
    parsed.getMonth() !== m - 1 ||
    parsed.getDate() !== d
  ) {
    return new Date(NaN);
  }
  return parsed;
}

export function shiftDateKey(dateKey: string, deltaDays: number): string {
  const base = parseDateKey(dateKey);
  if (Number.isNaN(base.getTime())) return dateKey;
  base.setDate(base.getDate() + deltaDays);
  return toDateKey(base);
}

export function getMondayOfWeek(date: Date): Date {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12, 0, 0, 0);
  const day = d.getDay(); // 0 = Sun, 1 = Mon...
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d;
}

export function getWeekDateKeys(anchorDateKey: string): string[] {
  const monday = getMondayOfWeek(parseDateKey(anchorDateKey));
  const mondayKey = toDateKey(monday);
  return Array.from({ length: 7 }, (_, i) => shiftDateKey(mondayKey, i));
}

export interface MonthGridCell {
  dateKey: string;
  dayNumber: number;
  inCurrentMonth: boolean;
}

export function getMonthGrid(year: number, monthIndex: number): MonthGridCell[] {
  const firstDay = new Date(year, monthIndex, 1, 12, 0, 0, 0);
  const lastDay = new Date(year, monthIndex + 1, 0, 12, 0, 0, 0);
  const startMonday = getMondayOfWeek(firstDay);
  const totalDays = lastDay.getDate();
  const firstWeekdayOffset = (firstDay.getDay() + 6) % 7; // Mon=0..Sun=6
  const totalCells = Math.ceil((firstWeekdayOffset + totalDays) / 7) * 7;

  const startKey = toDateKey(startMonday);
  const cells: MonthGridCell[] = [];
  for (let i = 0; i < totalCells; i++) {
    const cellKey = shiftDateKey(startKey, i);
    const cellDate = parseDateKey(cellKey);
    cells.push({
      dateKey: cellKey,
      dayNumber: cellDate.getDate(),
      inCurrentMonth:
        cellDate.getFullYear() === year && cellDate.getMonth() === monthIndex,
    });
  }
  return cells;
}

export function formatIcelandicDate(dateKey: string): string {
  const d = parseDateKey(dateKey);
  if (Number.isNaN(d.getTime())) return dateKey;
  const weekday = ICELANDIC_WEEKDAYS_FULL[d.getDay()];
  const month = ICELANDIC_MONTHS[d.getMonth()];
  if (!weekday || !month) return dateKey;
  const capWeekday = weekday.charAt(0).toUpperCase() + weekday.slice(1);
  return `${capWeekday}, ${d.getDate()}. ${month} ${d.getFullYear()}`;
}

export function formatShortIcelandicDate(dateKey: string): string {
  const d = parseDateKey(dateKey);
  if (Number.isNaN(d.getTime())) return dateKey;
  const month = ICELANDIC_MONTHS[d.getMonth()];
  if (!month) return dateKey;
  return `${d.getDate()}. ${month}`;
}

export function formatIcelandicMonthYear(year: number, monthIndex: number): string {
  const month = ICELANDIC_MONTHS[monthIndex];
  if (!month) return `${year}`;
  return `${month.charAt(0).toUpperCase() + month.slice(1)} ${year}`;
}

export function formatTimeOfDay(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export function toLocalDatetimeValue(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export function formatRelativeAge(iso: string, now: Date = new Date()): string {
  const then = new Date(iso);
  if (Number.isNaN(then.getTime()) || Number.isNaN(now.getTime())) return '';
  const diffMs = Math.max(0, now.getTime() - then.getTime());
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Rétt í þessu';
  if (mins < 60) return `Fyrir ${mins} mín.`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `Fyrir ${hours} klst.`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'Fyrir 1 degi';
  return `Fyrir ${days} dögum`;
}
