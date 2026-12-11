import { describe, it, expect } from 'vitest';
import {
  computeDifficultyLevel,
  buildDifficultyProfile,
  getDifficultyTier,
} from './difficulty';

describe('1000-level logarithmic difficulty system', () => {
  it('maps small, medium, huge, and negative values logarithmically across 1..1000', () => {
    expect(computeDifficultyLevel(0)).toBe(1);
    expect(computeDifficultyLevel(2)).toBeLessThanOrEqual(10); // Principiante
    expect(computeDifficultyLevel(125)).toBeGreaterThanOrEqual(26);
    expect(computeDifficultyLevel(125)).toBeLessThanOrEqual(50); // Intermedio
    expect(computeDifficultyLevel(3000)).toBeGreaterThanOrEqual(51);
    expect(computeDifficultyLevel(3000)).toBeLessThanOrEqual(100); // Avanzado
    expect(computeDifficultyLevel(100_000)).toBeGreaterThanOrEqual(101); // Experto
    expect(computeDifficultyLevel(10_000_000)).toBeGreaterThanOrEqual(251); // Maestro
    expect(computeDifficultyLevel(1e12)).toBeGreaterThanOrEqual(501); // Pesadilla
    expect(computeDifficultyLevel(1e15)).toBe(1000); // Desafío Final

    // Symmetric handling of negative values
    expect(computeDifficultyLevel(-3000)).toBe(computeDifficultyLevel(3000));
    expect(computeDifficultyLevel(-1e15)).toBe(1000);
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

  it('incorporates active streak and historical victories into progression', () => {
    const fresh = computeDifficultyLevel(125, 0, 0);
    const veteran = computeDifficultyLevel(125, 9, 25);
    expect(veteran).toBeGreaterThan(fresh);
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
});
