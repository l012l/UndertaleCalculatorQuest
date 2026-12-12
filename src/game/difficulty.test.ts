import { describe, it, expect } from 'vitest';
import {
  computeDifficultyLevel,
  computeIndividualRewardPreview,
  buildDifficultyProfile,
  getDifficultyTier,
} from './difficulty';

describe('1000-level deterministic difficulty and reward system', () => {
  it('maps values deterministically across 1..1000 starting cleanly at LVL 1', () => {
    expect(computeDifficultyLevel(0)).toBe(1);
    expect(computeDifficultyLevel(1)).toBe(1);
    expect(computeDifficultyLevel(2)).toBe(2);
    expect(computeDifficultyLevel(125)).toBeGreaterThanOrEqual(11);
    expect(computeDifficultyLevel(3000)).toBeGreaterThanOrEqual(51);
    expect(computeDifficultyLevel(100_000)).toBeGreaterThanOrEqual(101);
    expect(computeDifficultyLevel(30_000_000)).toBeGreaterThanOrEqual(251);
    expect(computeDifficultyLevel(1e12)).toBeGreaterThanOrEqual(501);
    expect(computeDifficultyLevel(1e15)).toBe(1000);

    // Symmetric handling of negative values
    expect(computeDifficultyLevel(-3000)).toBe(computeDifficultyLevel(3000));
    expect(computeDifficultyLevel(-1e15)).toBe(1000);
  });

  it('keeps operation difficulty constant across win streaks so unlocked levels stay repeatable', () => {
    expect(computeDifficultyLevel(1, 0, 0)).toBe(1);
    expect(computeDifficultyLevel(1, 12, 40)).toBe(1);
    expect(computeDifficultyLevel(125, 0, 0)).toBe(computeDifficultyLevel(125, 10, 50));
  });

  it('handles NaN, Infinity, and -Infinity safely without overflow or invalid numbers', () => {
    expect(computeDifficultyLevel(Number.NaN)).toBe(1);
    expect(computeDifficultyLevel(Number.POSITIVE_INFINITY)).toBe(1000);
    expect(computeDifficultyLevel(Number.NEGATIVE_INFINITY)).toBe(1000);

    const nanProfile = buildDifficultyProfile(Number.NaN, '+', -5, -10);
    expect(nanProfile.level).toBe(1);
    expect(nanProfile.tierName).toBe('PRINCIPIANTE');
    expect(Number.isFinite(nanProfile.projectileSpeed)).toBe(true);
  });

  it('covers all 8 named difficulty tiers up to Level 1000', () => {
    expect(getDifficultyTier(1).name).toBe('PRINCIPIANTE');
    expect(getDifficultyTier(15).name).toBe('APRENDIZ');
    expect(getDifficultyTier(40).name).toBe('INTERMEDIO');
    expect(getDifficultyTier(75).name).toBe('AVANZADO');
    expect(getDifficultyTier(180).name).toBe('EXPERTO');
    expect(getDifficultyTier(350).name).toBe('MAESTRO');
    expect(getDifficultyTier(750).name).toBe('PESADILLA');
    expect(getDifficultyTier(1000).name).toBe('DESAFÍO FINAL');
  });

  it('scales speed, cadence, phases, and modular combos fairly even at Level 1000', () => {
    const low = buildDifficultyProfile(2, '+', 0, 0);
    const mid = buildDifficultyProfile(3000, '*', 2, 5);
    const max = buildDifficultyProfile(1e15, '/', 12, 100);

    expect(max.level).toBe(1000);
    expect(max.rankTitle).toBe('NV.1000 · DESAFÍO FINAL');
    expect(max.unlockedAttacks).toHaveLength(9);
    expect(max.phaseCount).toBe(3);
    expect(max.comboChance).toBeGreaterThan(0.5);

    // Smooth monotonic escalation
    expect(mid.projectileSpeed).toBeGreaterThan(low.projectileSpeed);
    expect(max.projectileSpeed).toBeGreaterThan(mid.projectileSpeed);

    // Playability / fairness guardrails at peak Level 1000
    expect(max.projectileSpeed).toBeLessThanOrEqual(268);
    expect(max.attackIntervalMs).toBeGreaterThanOrEqual(980);
    expect(max.telegraphLeadMs).toBeGreaterThanOrEqual(320);
  });

  it('computes proportional individual rewards based on survival progress and outcome', () => {
    const earlyLoss = computeIndividualRewardPreview({
      difficultyLevel: 8,
      durationMs: 16000,
      survivalMs: 2000,
      alive: false,
      teamWon: false,
      hpRemaining: 0,
      attacksDodged: 1,
    });
    const lateLoss = computeIndividualRewardPreview({
      difficultyLevel: 8,
      durationMs: 16000,
      survivalMs: 13000,
      alive: false,
      teamWon: false,
      hpRemaining: 0,
      attacksDodged: 6,
    });
    const carriedWin = computeIndividualRewardPreview({
      difficultyLevel: 8,
      durationMs: 16000,
      survivalMs: 2500,
      alive: false,
      teamWon: true,
      hpRemaining: 0,
      attacksDodged: 1,
    });
    const fullWin = computeIndividualRewardPreview({
      difficultyLevel: 8,
      durationMs: 16000,
      survivalMs: 16000,
      alive: true,
      teamWon: true,
      allSurvived: false,
      hpRemaining: 16,
      attacksDodged: 8,
    });
    const allAliveBonus = computeIndividualRewardPreview({
      difficultyLevel: 8,
      durationMs: 16000,
      survivalMs: 16000,
      alive: true,
      teamWon: true,
      allSurvived: true,
      hpRemaining: 16,
      attacksDodged: 8,
    });

    expect(lateLoss.rewardPoints).toBeGreaterThan(earlyLoss.rewardPoints);
    expect(fullWin.rewardPoints).toBeGreaterThan(carriedWin.rewardPoints);
    expect(allAliveBonus.rewardPoints).toBeGreaterThan(fullWin.rewardPoints);
    expect(allAliveBonus.bonusPoints).toBeGreaterThan(0);
  });
});
