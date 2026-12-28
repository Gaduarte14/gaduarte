import test from 'node:test';
import assert from 'node:assert/strict';
import {
  REAL_LOADING_WEIGHTS,
  advanceMonotonicProgress,
  computePacedLoadingProgress,
  computeRealLoadingProgress,
  isAppReadyToReveal,
  type RealLoadingSignals,
} from './loadingProgress.ts';

test('REAL_LOADING_WEIGHTS sum exactly to 1.0', () => {
  const sum = Object.values(REAL_LOADING_WEIGHTS).reduce((acc, w) => acc + w, 0);
  assert.equal(Math.round(sum * 1000) / 1000, 1);
});

test('computeRealLoadingProgress reflects real completed milestones accurately', () => {
  const empty: RealLoadingSignals = {
    domReady: false,
    fontsReady: false,
    backdropReady: false,
    logoReady: false,
    authReady: false,
    dataReady: false,
  };
  assert.equal(computeRealLoadingProgress(empty), 0);
  assert.equal(isAppReadyToReveal(empty), false);

  const partial: RealLoadingSignals = {
    ...empty,
    domReady: true,
    backdropReady: true,
    logoReady: true,
  };
  assert.equal(computeRealLoadingProgress(partial), 0.5);
  assert.equal(isAppReadyToReveal(partial), false);

  const full: RealLoadingSignals = {
    domReady: true,
    fontsReady: true,
    backdropReady: true,
    logoReady: true,
    authReady: true,
    dataReady: true,
  };
  assert.equal(computeRealLoadingProgress(full), 1);
  assert.equal(isAppReadyToReveal(full), true);
});

test('advanceMonotonicProgress never moves backwards and clamps to [0, 1]', () => {
  assert.equal(advanceMonotonicProgress(0.4, 0.2), 0.4);
  assert.equal(advanceMonotonicProgress(0.4, 0.75), 0.75);
  assert.equal(advanceMonotonicProgress(-0.2, 1.4), 1);
  assert.equal(advanceMonotonicProgress(0.3, Number.NaN), 0.3);
});

test('computePacedLoadingProgress paces smoothly across 7s while never exceeding real readiness', () => {
  assert.equal(computePacedLoadingProgress(1, 0, 6600), 0);
  const mid = computePacedLoadingProgress(1, 3300, 6600);
  assert.ok(mid > 0.45 && mid < 0.7, `expected mid progress near 0.6, got ${mid}`);
  // Even at 6600ms, never exceeds realProgress of 0.5
  assert.equal(computePacedLoadingProgress(0.5, 6600, 6600), 0.5);
  assert.equal(computePacedLoadingProgress(1, 6600, 6600), 1);
});
