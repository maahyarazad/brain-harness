// What the drives of the sound versions share. Pure.

/** The length of one step, in seconds. */
export const STEP_S = 1 / 60;

/**
 * A level (0 to 3) as the part of the way to a limit: 0.7 of it for a full sound at the normal strength, more at a higher
 * one, and never past it.
 */
export const reach = (level) => 1 - 0.3 ** level;

/** Goes from `min` to `max` and back in `period` seconds, without a jump; `phase` 0 starts at `min`. */
export const wave = (time, period, min, max, phase = 0) => min + ((max - min) * (1 - Math.cos(2 * Math.PI * (time / period + phase)))) / 2;

/** Follows a value with a delay of `seconds`. */
export const follow = (from, to, seconds) => from + (to - from) * (1 - Math.exp(-STEP_S / seconds));

/** A whole number from 0 to n - 1. */
export const pick = (rng, n) => Math.min(n - 1, Math.floor(rng() * n));
