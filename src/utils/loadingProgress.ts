export interface RealLoadingSignals {
  /** Browser document & initial bundle finished loading */
  domReady: boolean;
  /** Web fonts (Cinzel / Plus Jakarta Sans) resolved */
  fontsReady: boolean;
  /** Loading screen map backdrop decoded */
  backdropReady: boolean;
  /** RollPortal brand emblem decoded */
  logoReady: boolean;
  /** Firebase Auth initial session state resolved */
  authReady: boolean;
  /** Initial room/campaign hydration resolved (or guest mode ready) */
  dataReady: boolean;
}

export const REAL_LOADING_WEIGHTS: Record<keyof RealLoadingSignals, number> = {
  domReady: 0.15,
  fontsReady: 0.15,
  backdropReady: 0.25,
  logoReady: 0.10,
  authReady: 0.20,
  dataReady: 0.15,
};

/**
 * Computes real loading completion in [0, 1] strictly from observed application readiness signals.
 * Never invents fake percentages or synthetic time-based progress.
 */
export function computeRealLoadingProgress(signals: RealLoadingSignals): number {
  let total = 0;
  for (const key of Object.keys(REAL_LOADING_WEIGHTS) as Array<keyof RealLoadingSignals>) {
    if (signals[key]) {
      total += REAL_LOADING_WEIGHTS[key];
    }
  }
  return Math.max(0, Math.min(1, Math.round(total * 1000) / 1000));
}

/**
 * Returns true only when every real readiness signal has completed.
 */
export function isAppReadyToReveal(signals: RealLoadingSignals): boolean {
  return (
    signals.domReady &&
    signals.fontsReady &&
    signals.backdropReady &&
    signals.logoReady &&
    signals.authReady &&
    signals.dataReady
  );
}

/**
 * Ensures the rendered progress bar advances monotonically and stays within [0, 1].
 */
export function advanceMonotonicProgress(previous: number, next: number): number {
  const clampedPrev = Math.max(0, Math.min(1, Number.isFinite(previous) ? previous : 0));
  const clampedNext = Math.max(0, Math.min(1, Number.isFinite(next) ? next : 0));
  return Math.max(clampedPrev, clampedNext);
}

/**
 * Paces visual bar progression smoothly across `minDisplayMs` while strictly capping
 * at real application loading progress so the bar never outruns actual readiness.
 */
export function computePacedLoadingProgress(
  realProgress: number,
  elapsedMs: number,
  minDisplayMs: number
): number {
  const clampedReal = Math.max(0, Math.min(1, Number.isFinite(realProgress) ? realProgress : 0));
  if (minDisplayMs <= 0) return clampedReal;
  const rawTimeRatio = Math.max(0, Math.min(1, elapsedMs / minDisplayMs));
  // Subtle smooth easing curve for natural golden bar progression
  const easedTimeRatio = 1 - Math.pow(1 - rawTimeRatio, 1.35);
  return Math.min(clampedReal, easedTimeRatio);
}
