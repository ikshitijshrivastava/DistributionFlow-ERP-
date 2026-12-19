/**
 * Single Source of Truth for ALL calendar dates, GST periods, Financial Year boundaries,
 * day-close dates, invoice dates, same-day edit windows, and reminder schedules in India Time (Asia/Kolkata, UTC+05:30).
 *
 * NEVER use `new Date().toISOString().slice(0, 10)` or `new Date(...T00:00:00Z)` elsewhere in the app,
 * because between 00:00 AM and 05:29 AM IST, UTC is still the previous calendar day (and on 1 April
 * 00:00–05:29 AM IST, UTC is still 31 March of the previous Indian Financial Year!).
 */

export const IST_TIMEZONE = 'Asia/Kolkata';
export const IST_OFFSET_MINUTES = 330; // +05:30 fixed (India has no DST)
export const IST_OFFSET_MS = IST_OFFSET_MINUTES * 60 * 1000;
const MS_PER_DAY = 86_400_000;

export type IstWeekdayCode = 'SUN' | 'MON' | 'TUE' | 'WED' | 'THU' | 'FRI' | 'SAT';
const WEEKDAY_CODES: readonly IstWeekdayCode[] = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

export interface IstDateParts {
  year: number;
  month: number; // 1-12
  day: number;   // 1-31
  hour: number;  // 0-23
  minute: number;
  second: number;
  weekdayIndex: number; // 0 (SUN) - 6 (SAT)
}

function pad2(n: number): string {
  return String(Math.floor(Math.abs(n))).padStart(2, '0');
}

function pad4(n: number): string {
  return String(Math.floor(Math.abs(n))).padStart(4, '0');
}

/**
 * Extracts exact calendar parts in India Standard Time (Asia/Kolkata).
 * Uses deterministic UTC+05:30 arithmetic (matching Asia/Kolkata 100% since India has no DST)
 * so results are identical across Node, jsdom, Android Chrome, iOS Safari, and UTC CI runners.
 */
export function getIstDateParts(input: Date | number = new Date()): IstDateParts {
  const epochMs = typeof input === 'number' ? input : input.getTime();
  const safeMs = Number.isFinite(epochMs) ? epochMs : Date.now();
  const shifted = new Date(safeMs + IST_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
    second: shifted.getUTCSeconds(),
    weekdayIndex: shifted.getUTCDay()
  };
}

/** Returns `YYYY-MM-DD` in India time (Asia/Kolkata). */
export function getIstDateIso(input: Date | number = new Date()): string {
  const p = getIstDateParts(input);
  return `${pad4(p.year)}-${pad2(p.month)}-${pad2(p.day)}`;
}

/** Returns `YYYY-MM` in India time (Asia/Kolkata). */
export function getIstMonthIso(input: Date | number = new Date()): string {
  const p = getIstDateParts(input);
  return `${pad4(p.year)}-${pad2(p.month)}`;
}

/** Returns `HH:MM` (24-hour) in India time (Asia/Kolkata). */
export function getIstTimeHHMM(input: Date | number = new Date()): string {
  const p = getIstDateParts(input);
  return `${pad2(p.hour)}:${pad2(p.minute)}`;
}

/** Returns full ISO-8601 timestamp with explicit `+05:30` offset: `YYYY-MM-DDTHH:MM:SS+05:30`. */
export function getIstDateTimeIso(input: Date | number = new Date()): string {
  const p = getIstDateParts(input);
  return `${pad4(p.year)}-${pad2(p.month)}-${pad2(p.day)}T${pad2(p.hour)}:${pad2(p.minute)}:${pad2(p.second)}+05:30`;
}

/** Parses `YYYY-MM-DD` cleanly into `{ year, month, day }`, falling back to today in IST if invalid. */
export function parseIsoDateComponents(dateIso: string): { year: number; month: number; day: number } {
  const clean = (dateIso || '').trim().slice(0, 10);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(clean);
  if (!m) {
    const p = getIstDateParts(new Date());
    return { year: p.year, month: p.month, day: p.day };
  }
  return {
    year: Number.parseInt(m[1], 10),
    month: Number.parseInt(m[2], 10),
    day: Number.parseInt(m[3], 10)
  };
}

/** Normalizes a `Date`, epoch ms, or ISO date string into an IST `YYYY-MM-DD` string. */
export function normalizeToIstDateIso(input: string | Date | number = new Date()): string {
  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
    if (/^\d{4}-\d{2}-\d{2}T/.test(trimmed)) {
      const parsed = Date.parse(trimmed);
      if (Number.isFinite(parsed)) return getIstDateIso(parsed);
      return trimmed.slice(0, 10);
    }
    const parsed = Date.parse(trimmed);
    if (Number.isFinite(parsed)) return getIstDateIso(parsed);
    return getIstDateIso(new Date());
  }
  return getIstDateIso(input);
}

/** Returns epoch ms for `00:00:00.000+05:30` on the given IST calendar date `YYYY-MM-DD`. */
export function parseIstDateStartMs(dateIso: string): number {
  const { year, month, day } = parseIsoDateComponents(dateIso);
  return Date.UTC(year, month - 1, day, 0, 0, 0, 0) - IST_OFFSET_MS;
}

/** Returns epoch ms for `23:59:59.999+05:30` on the given IST calendar date `YYYY-MM-DD`. */
export function parseIstDateEndMs(dateIso: string): number {
  const { year, month, day } = parseIsoDateComponents(dateIso);
  return Date.UTC(year, month - 1, day, 23, 59, 59, 999) - IST_OFFSET_MS;
}

/** Adds (or subtracts, if negative) whole calendar days in IST and returns `YYYY-MM-DD`. */
export function addDaysIst(base: string | Date | number, deltaDays: number): string {
  const baseIso = normalizeToIstDateIso(base);
  const startMs = parseIstDateStartMs(baseIso);
  const shiftedMs = startMs + Math.trunc(deltaDays) * MS_PER_DAY;
  return getIstDateIso(shiftedMs);
}

/** Computes exact integer calendar day difference (`toIso - fromIso`) in IST. */
export function diffDaysIst(fromIso: string, toIso: string): number {
  const a = parseIstDateStartMs(fromIso);
  const b = parseIstDateStartMs(toIso);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round((b - a) / MS_PER_DAY);
}

/** Returns weekday code (`'SUN'`..`'SAT'`) for an IST date string or Date/timestamp. */
export function getIstWeekdayCode(input: string | Date | number = new Date()): IstWeekdayCode {
  if (typeof input === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.trim())) {
    const ms = parseIstDateStartMs(input.trim()) + 12 * 3600 * 1000; // noon IST
    return WEEKDAY_CODES[getIstDateParts(ms).weekdayIndex] ?? 'MON';
  }
  const ms = typeof input === 'string' ? Date.parse(input) : typeof input === 'number' ? input : input.getTime();
  return WEEKDAY_CODES[getIstDateParts(Number.isFinite(ms) ? ms : Date.now()).weekdayIndex] ?? 'MON';
}

/** Formats an IST date as `DD/MM/YYYY` (used in Indian GST E-Invoice QR & statutory printouts). */
export function formatIstDDMMYYYY(input: string | Date | number = new Date()): string {
  const iso = normalizeToIstDateIso(input);
  const { year, month, day } = parseIsoDateComponents(iso);
  return `${pad2(day)}/${pad2(month)}/${pad4(year)}`;
}

/** Computes exact Indian Financial Year (`FY YYYY-YY`, April 1 – March 31) in India time (Asia/Kolkata). */
export function getIstFinancialYear(input: Date | number | string = new Date()): string {
  const iso = normalizeToIstDateIso(input);
  const { year, month } = parseIsoDateComponents(iso);
  if (month >= 4) {
    return `FY ${year}-${String(year + 1).slice(-2)}`;
  }
  return `FY ${year - 1}-${String(year).slice(-2)}`;
}

/** Computes exact Indian GST Return Period (`YYYY-MM`, `MMYYYY`, `FY`, `Q1`–`Q4`) in India time. */
export function getIstGstPeriod(input: Date | number | string = new Date()): {
  monthIso: string;
  mmYYYY: string;
  fy: string;
  quarter: 'Q1' | 'Q2' | 'Q3' | 'Q4';
} {
  const iso = normalizeToIstDateIso(input);
  const { year, month } = parseIsoDateComponents(iso);
  const monthIso = `${pad4(year)}-${pad2(month)}`;
  const mmYYYY = `${pad2(month)}${pad4(year)}`;
  const fy = getIstFinancialYear(iso);
  const quarter: 'Q1' | 'Q2' | 'Q3' | 'Q4' =
    month >= 4 && month <= 6
      ? 'Q1'
      : month >= 7 && month <= 9
        ? 'Q2'
        : month >= 10 && month <= 12
          ? 'Q3'
          : 'Q4';
  return { monthIso, mmYYYY, fy, quarter };
}

/** Returns exact month start (`YYYY-MM-01`), month end (`YYYY-MM-28/29/30/31`), and daysInMonth in IST. */
export function getIstMonthBounds(input: string | Date | number = new Date()): {
  monthIso: string;
  startIso: string;
  endIso: string;
  daysInMonth: number;
} {
  let year: number;
  let month: number;
  if (typeof input === 'string' && /^\d{4}-\d{2}$/.test(input.trim())) {
    year = Number.parseInt(input.trim().slice(0, 4), 10);
    month = Number.parseInt(input.trim().slice(5, 7), 10);
  } else {
    const iso = normalizeToIstDateIso(input);
    const parts = parseIsoDateComponents(iso);
    year = parts.year;
    month = parts.month;
  }
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const monthIso = `${pad4(year)}-${pad2(month)}`;
  return {
    monthIso,
    startIso: `${monthIso}-01`,
    endIso: `${monthIso}-${pad2(daysInMonth)}`,
    daysInMonth
  };
}

/** Returns true strictly when two dates fall on the same India (Asia/Kolkata) calendar day. */
export function isSameIstDay(dateA: string | Date | number, dateB: string | Date | number = new Date()): boolean {
  return normalizeToIstDateIso(dateA) === normalizeToIstDateIso(dateB);
}
