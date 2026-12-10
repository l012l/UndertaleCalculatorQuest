import { describe, it, expect } from 'vitest';
import { computeDifficultyLevel, buildDifficultyProfile } from './difficulty';

describe('difficulty system', () => {
  it('computes logarithmic difficulty clamped between 0 and 8', () => {
    expect(computeDifficultyLevel(0)).toBe(0);
    expect(computeDifficultyLevel(3)).toBe(1);
    expect(computeDifficultyLevel(125)).toBe(4);
    expect(computeDifficultyLevel(3000)).toBe(6);
    expect(computeDifficultyLevel(999999999)).toBe(8);
    expect(computeDifficultyLevel(-50000)).toBe(8);
  });

  it('unlocks progressively more attacks and caps speed safely', () => {
    const low = buildDifficultyProfile(2, '+', 0);
    const high = buildDifficultyProfile(100000, '*', 6);

    expect(high.level).toBeGreaterThan(low.level);
    expect(high.unlockedAttacks.length).toBeGreaterThan(low.unlockedAttacks.length);
    expect(high.projectileSpeed).toBeLessThanOrEqual(245);
    expect(high.attackIntervalMs).toBeGreaterThanOrEqual(1050);
  });
});
