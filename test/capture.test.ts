import { describe, expect, it } from 'vitest';
import { ANIM_MAX_DIM, RECORD_MAX_DIM, frameDelays } from '../src/capture/encode';

describe('capture encode', () => {
  it('frame delays add up to whole milliseconds per second', () => {
    const delays = frameDelays(30, 30);
    expect(delays.reduce((a, b) => a + b, 0)).toBe(1000);
    expect(new Set(delays).size).toBeLessThanOrEqual(2);
  });

  it('animated WebP shares the record cap', () => {
    expect(ANIM_MAX_DIM['webp-anim']).toBe(RECORD_MAX_DIM);
  });
});
