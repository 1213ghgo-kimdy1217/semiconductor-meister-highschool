import { describe, expect, it } from 'vitest';
import { DEFAULT_THRESHOLDS, oddAreaFraction } from '../src/core/vision/analyze';
import { circleMask, normalize } from '../src/core/vision/mask';

// Isolate the block comparator from alignment. These are synthetic normalized
// textures, not camera samples or a claim about physical defect detection.
const mk = circleMask(96, 0.9);
const rawRef = Float32Array.from(mk.idx, (i) => {
  const u = i % mk.m;
  const v = Math.floor(i / mk.m);
  return ((u % 4 < 2) === (v % 4 < 2)) ? 1 : -1;
});
const reference = normalize(rawRef, mk, false).z;

function changedPatch(gain: number, offset: number, mix = 0, pattern = rawRef): Float32Array {
  const raw = pattern.slice();
  for (let k = 0; k < mk.count; k++) {
    const u = mk.idx[k] % mk.m;
    const v = Math.floor(mk.idx[k] / mk.m);
    if (u >= 36 && u < 60 && v >= 36 && v < 60) {
      // A second independent texture lets the correlation guard distinguish
      // damaged patterns from the same pattern under a brightness offset.
      const other = ((u % 8 < 4) === (v % 8 < 4)) ? 1 : -1;
      raw[k] = gain * raw[k] + offset + mix * other;
    }
  }
  return normalize(raw, mk, false).z;
}

function odd(frame: Float32Array): number {
  return oddAreaFraction(frame, [reference], mk, DEFAULT_THRESHOLDS.blockErr);
}

describe('local lighting correction safeguards', () => {
  it('keeps an intact textured patch under modest extra light', () => {
    expect(odd(changedPatch(1, 0.8))).toBeLessThan(DEFAULT_THRESHOLDS.maxOcclusion);
  });

  it('does not erase a much larger brightness change in the same intact pattern', () => {
    const pattern = Float32Array.from(rawRef, (value, k) => {
      const u = mk.idx[k] % mk.m;
      const v = Math.floor(mk.idx[k] / mk.m);
      return value * (u >= 36 && u < 60 && v >= 36 && v < 60 ? 2 : 0.5);
    });
    const localReference = normalize(pattern, mk, false).z;
    const fraction = oddAreaFraction(changedPatch(1, 1.8, 0, pattern), [localReference], mk, DEFAULT_THRESHOLDS.blockErr);
    expect(fraction).toBeGreaterThan(DEFAULT_THRESHOLDS.maxOcclusion);
  });

  it('does not compensate a bright patch whose pattern contrast has faded', () => {
    expect(odd(changedPatch(0.6, 1))).toBeGreaterThan(DEFAULT_THRESHOLDS.maxOcclusion);
  });

  it('does not compensate a bright patch with exaggerated contrast', () => {
    expect(odd(changedPatch(1.6, 0.9))).toBeGreaterThan(DEFAULT_THRESHOLDS.maxOcclusion);
  });

  it('does not turn mixed or damaged texture into a lighting correction', () => {
    expect(odd(changedPatch(0.8, 0.8, 0.5))).toBeGreaterThan(DEFAULT_THRESHOLDS.maxOcclusion);
  });

  it('preserves an already matching block when mean centering would increase absolute error', () => {
    // The sparse residual has mean 0.4 but MAE 0.4. Removing its mean would
    // increase MAE to 0.64 even though the reference texture is still clear.
    const strongRaw = Float32Array.from(mk.idx, (i) => {
      const u = i % mk.m;
      const v = Math.floor(i / mk.m);
      const amp = u >= 30 && u < 66 && v >= 30 && v < 66 ? 2 : 0.5;
      return i % 2 ? amp : -amp;
    });
    const frameRaw = Float32Array.from(strongRaw, (value, k) => {
      const u = mk.idx[k] % mk.m;
      const v = Math.floor(mk.idx[k] / mk.m);
      return value + (u >= 30 && u < 66 && v >= 30 && v < 66 && k % 5 === 0 ? 2 : 0);
    });
    const strong = normalize(strongRaw, mk, false).z;
    const frame = normalize(frameRaw, mk, false).z;
    const fraction = oddAreaFraction(frame, [strong], mk, DEFAULT_THRESHOLDS.blockErr);
    expect(fraction).toBe(0);
  });
});
