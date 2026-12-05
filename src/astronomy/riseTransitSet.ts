/**
 * Observer-specific Rise, Transit, and Set times for any celestial object (RA/Dec).
 */
import { DEG2RAD, RAD2DEG } from './coordinates';
import { dateToJD, getLSTHours, normalizeMod } from './time';

export interface RiseTransitSetResult {
  riseTime: string;
  transitTime: string;
  setTime: string;
  maxAltDeg: number;
  minAltDeg: number;
  status: 'normal' | 'circumpolar' | 'never_rises';
}

function formatClockTime(date: Date, tz?: string): string {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: tz || undefined,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(date);
  } catch {
    const h = String(date.getUTCHours()).padStart(2, '0');
    const m = String(date.getUTCMinutes()).padStart(2, '0');
    return `${h}:${m} UTC`;
  }
}

/**
 * Compute Rise, Upper Transit, and Set times relative to the observer's current date.
 * @param h0Deg Standard altitude threshold (-0.5667° for stars/planets, -0.8333° for Sun, +0.125° for Moon).
 */
export function computeRiseTransitSet(
  raHours: number,
  decDeg: number,
  date: Date,
  latDeg: number,
  lngDeg: number,
  h0Deg = -0.5667,
  tz?: string
): RiseTransitSetResult {
  const latRad = latDeg * DEG2RAD;
  const decRad = decDeg * DEG2RAD;
  const h0Rad = h0Deg * DEG2RAD;

  const maxAltDeg = 90 - Math.abs(latDeg - decDeg);
  const minAltDeg = Math.abs(latDeg + decDeg) - 90;

  // Current LST -> hours until next upper transit (nearest within +/- 12h)
  const jd = dateToJD(date);
  const lst = getLSTHours(jd, lngDeg);
  let deltaHaSidereal = normalizeMod(raHours - lst + 12, 24) - 12; // [-12, +12] sidereal hours
  const solarFactor = 0.9972695663; // sidereal hour to solar hour
  const transitMs = date.getTime() + deltaHaSidereal * solarFactor * 3600_000;
  const transitTime = formatClockTime(new Date(transitMs), tz);

  const cosH =
    (Math.sin(h0Rad) - Math.sin(latRad) * Math.sin(decRad)) /
    Math.max(1e-9, Math.cos(latRad) * Math.cos(decRad));

  if (cosH < -1) {
    return {
      riseTime: 'Circumpolar',
      transitTime,
      setTime: 'Circumpolar',
      maxAltDeg,
      minAltDeg,
      status: 'circumpolar',
    };
  }
  if (cosH > 1) {
    return {
      riseTime: 'Never rises',
      transitTime,
      setTime: 'Never rises',
      maxAltDeg,
      minAltDeg,
      status: 'never_rises',
    };
  }

  const semiDiurnalHours = (Math.acos(cosH) * RAD2DEG) / 15.0;
  const halfSpanMs = semiDiurnalHours * solarFactor * 3600_000;
  const riseTime = formatClockTime(new Date(transitMs - halfSpanMs), tz);
  const setTime = formatClockTime(new Date(transitMs + halfSpanMs), tz);

  return {
    riseTime,
    transitTime,
    setTime,
    maxAltDeg,
    minAltDeg,
    status: 'normal',
  };
}
