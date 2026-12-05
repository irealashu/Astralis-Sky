/** Shared low-level helpers to avoid circular imports inside src/astronomy. */
export { DEG2RAD, RAD2DEG, eqToHor } from './coordinates';
export { normalizeMod as normalizeModSafe } from './time';
