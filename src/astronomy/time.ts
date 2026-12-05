/**
 * Pure TypeScript astronomical time utilities:
 * Julian Date (JD), Julian centuries since J2000.0, GMST, and Local Sidereal Time (LST).
 */

export const J2000_JD = 2451545.0;
export const MS_PER_DAY = 86400000;

/** Convert a JavaScript Date (UTC) to Julian Date. */
export function dateToJD(date: Date): number {
  return date.getTime() / MS_PER_DAY + 2440587.5;
}

/** Convert a Julian Date back to a JavaScript Date (UTC). */
export function jdToDate(jd: number): Date {
  return new Date((jd - 2440587.5) * MS_PER_DAY);
}

/** Julian centuries elapsed since J2000.0 (2000 Jan 1.5 TT/UTC). */
export function jdToCenturiesJ2000(jd: number): number {
  return (jd - J2000_JD) / 36525.0;
}

/** Normalize an angle or hour value into [0, range). */
export function normalizeMod(value: number, range: number): number {
  const r = value % range;
  return r < 0 ? r + range : r;
}

/**
 * Greenwich Mean Sidereal Time (GMST) in hours [0, 24)
 * using the IAU 1982 / Meeus high-precision polynomial.
 */
export function getGMSTHours(jd: number): number {
  const T = jdToCenturiesJ2000(jd);
  const gmstDeg =
    280.46061837 +
    360.98564736629 * (jd - J2000_JD) +
    0.000387933 * T * T -
    (T * T * T) / 38710000.0;
  return normalizeMod(gmstDeg, 360) / 15.0;
}

/**
 * Local Sidereal Time (LST) in hours [0, 24) for observer longitude in degrees (East positive).
 */
export function getLSTHours(jd: number, lngDeg: number): number {
  return normalizeMod(getGMSTHours(jd) + lngDeg / 15.0, 24.0);
}

/** Format hours [0, 24) as HH:MM:SS. */
export function formatHoursHMS(hours: number): string {
  const hNorm = normalizeMod(hours, 24);
  const h = Math.floor(hNorm);
  const remM = (hNorm - h) * 60;
  const m = Math.floor(remM);
  const s = Math.floor((remM - m) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/** Format a Date in UTC YYYY-MM-DD HH:MM:SS. */
export function formatUTCDateTime(date: Date): { dateStr: string; timeStr: string } {
  const y = date.getUTCFullYear();
  const mo = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  const h = String(date.getUTCHours()).padStart(2, '0');
  const m = String(date.getUTCMinutes()).padStart(2, '0');
  const s = String(date.getUTCSeconds()).padStart(2, '0');
  return { dateStr: `${y}-${mo}-${d}`, timeStr: `${h}:${m}:${s} UTC` };
}

/** Format a Date in the observer's approximate local solar/zone offset or browser local time. */
export function formatObserverLocalTime(date: Date, tz?: string): {
  dateStr: string;
  timeStr: string;
  shortTz: string;
} {
  try {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz || undefined,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
      timeZoneName: 'short',
    });
    const parts = formatter.formatToParts(date);
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
    const hourVal = get('hour') === '24' ? '00' : get('hour');
    return {
      dateStr: `${get('year')}-${get('month')}-${get('day')}`,
      timeStr: `${hourVal}:${get('minute')}:${get('second')}`,
      shortTz: get('timeZoneName'),
    };
  } catch {
    const utc = formatUTCDateTime(date);
    return { dateStr: utc.dateStr, timeStr: utc.timeStr.replace(' UTC', ''), shortTz: 'UTC' };
  }
}
